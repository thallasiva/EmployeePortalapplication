import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, ArrowRight, Code2, ListChecks, MessageCircle, Mic, MicOff, Phone, Eye, EyeOff, WifiOff, Save, SkipForward } from "lucide-react";
import { saveAIInterviewDraft } from "../../../api/recruitment.api";
/* ─── Theme ──────────────────────────────────────────────────────────────── */
import { C, Recognition, formatTime, speak, STAGE_LABELS, TYPE_TIME } from "./shared";
import { AiAvatar } from "./AiAvatar";
import { QuestionTimerBar } from "./QuestionTimerBar";
import { SkipRing } from "./SkipRing";
import { CandidateVideo } from "./CandidateVideo";
import { TabWarningModal } from "./TabWarningModal";
import { ProgressBar } from "./ProgressBar";
import { MCQOptions } from "./MCQOptions";
import { CodeEditor } from "./CodeEditor";
/* ─── Interview Room ─────────────────────────────────────────────────────── */
function InterviewRoom({
  token,
  question,
  sessionInfo,
  remaining,
  stream,
  onAnswer,
  onFinish,
  aiSpeaking,
  violations,
  maxViolations,
  tabWarning,
  onDismissWarning,
  offline
}) {
  const [textAnswer, setTextAnswer] = useState("");
  const [mcqAnswer, setMcqAnswer] = useState("");
  const [codeAnswer, setCodeAnswer] = useState("// Write your code here\n");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [voiceError, setVoiceError] = useState(Recognition ? "" : "Voice transcription is unavailable in this browser. Type your answer.");
  const [faceStatus, setFaceStatus] = useState({});
  const [draftSaved, setDraftSaved] = useState(false);
  const [qSecs, setQSecs] = useState(0);
  const [quickSkipSecs, setQuickSkipSecs] = useState(0);
  const [wrappingUp, setWrappingUp] = useState(false);
  const recognitionRef = useRef(null);
  const answerRef = useRef("");
  const interimRef = useRef("");
  const speechActive = useRef(false);
  const lastSpeechAt = useRef(0);
  const heardSpeech = useRef(false);
  const listeningSince = useRef(0);
  const voiceFailed = useRef(!Recognition);
  const autoListen = useRef(true);
  const draftTimer = useRef(null);
  const draftFeedbackTimer = useRef(null);
  const recognitionRestart = useRef(null);
  const submitted = useRef(false);
  const answerHandler = useRef(onAnswer);
  answerHandler.current = onAnswer;
  const qType = question?.type?.toUpperCase() || "TEXT";
  const isMCQ = qType === "MCQ" || (Array.isArray(question?.options) && question.options.length > 0);
  const isCode = qType === "CODING" || qType === "CODE";
  const isVoiceQuestion = !isCode && !isMCQ;
  const qNum = question?.questionNumber || 1;
  const qTotal = sessionInfo?.totalQuestions || null;
  const qId = String(question?.id || question?.questionNumber || qNum);
  const quickSkipTotal = Number(sessionInfo?.quickResponseTimeoutSeconds ?? 10);
  const qTimeTotal = Number(question?.timeLimit) || (
    isCode ? (question?.problemSize === "large" ? 1200 : TYPE_TIME.CODING)
      : qType === "SCENARIO" || question?.stage === "scenario" ? TYPE_TIME.SCENARIO
      : qType === "SYSTEM_DESIGN" || question?.stage === "system_design" ? TYPE_TIME.SYSTEM_DESIGN
      : isMCQ ? TYPE_TIME.MCQ : TYPE_TIME.TEXT
  );

  function currentAnswer() {
    const answer = [answerRef.current, interimRef.current].filter(Boolean).join(" ").trim();
    return isCode && answer === "// Write your code here" ? "" : answer;
  }

  function scheduleDraft(value) {
    clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(async () => {
      await saveAIInterviewDraft(token, qId, value);
      if (submitted.current) return;
      setDraftSaved(true);
      clearTimeout(draftFeedbackTimer.current);
      draftFeedbackTimer.current = setTimeout(() => setDraftSaved(false), 2000);
    }, 1000);
  }

  function stopListening() {
    autoListen.current = false;
    clearTimeout(recognitionRestart.current);
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    speechActive.current = false;
    recognition?.abort();
    setListening(false);
  }

  function submit(answer) {
    if (submitted.current) return;
    submitted.current = true;
    clearTimeout(draftTimer.current);
    stopListening();
    answerHandler.current(answer, qId);
  }

  function startListening() {
    if (!Recognition || recognitionRef.current || submitted.current) return;
    autoListen.current = true;
    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = () => {
      if (recognitionRef.current !== recognition) return;
      listeningSince.current ||= Date.now();
      voiceFailed.current = false;
      setVoiceError("");
      setListening(true);
    };
    recognition.onspeechstart = () => {
      if (recognitionRef.current !== recognition) return;
      speechActive.current = true;
      heardSpeech.current = true;
      lastSpeechAt.current = Date.now();
    };
    recognition.onspeechend = () => {
      if (recognitionRef.current !== recognition) return;
      speechActive.current = false;
      lastSpeechAt.current = Date.now();
    };
    recognition.onresult = event => {
      if (recognitionRef.current !== recognition) return;
      const finalParts = [];
      const interimParts = [];
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        (result.isFinal ? finalParts : interimParts).push(result[0].transcript.trim());
      }
      if (finalParts.length || interimParts.length) heardSpeech.current = true;
      lastSpeechAt.current = Date.now();
      answerRef.current = [answerRef.current, ...finalParts].filter(Boolean).join(" ");
      interimRef.current = interimParts.join(" ").trim();
      setTextAnswer(answerRef.current);
      setInterim(interimRef.current);
      if (currentAnswer()) scheduleDraft(currentAnswer());
    };
    function showVoiceError() {
      autoListen.current = false;
      voiceFailed.current = true;
      setVoiceError("Voice transcription stopped. Try the microphone again or type your answer.");
    }
    recognition.onerror = event => {
      if (recognitionRef.current !== recognition || event.error === "no-speech") return;
      showVoiceError();
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      speechActive.current = false;
      setListening(false);
      if (interimRef.current) {
        answerRef.current = currentAnswer();
        interimRef.current = "";
        setTextAnswer(answerRef.current);
        setInterim("");
      }
      if (autoListen.current) recognitionRestart.current = setTimeout(startListening, 250);
    };
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      showVoiceError();
    }
  }

  useEffect(() => {
    const draft = question?.draft || "";
    answerRef.current = draft;
    setTextAnswer(isVoiceQuestion ? draft : "");
    setMcqAnswer(isMCQ ? draft : "");
    setCodeAnswer(isCode && draft ? draft : "// Write your code here\n");
  }, [question?.draft, isVoiceQuestion, isMCQ, isCode]);

  useEffect(() => {
    setQSecs(qTimeTotal);
    if (aiSpeaking) return;
    const startedAt = Date.now();
    if (isVoiceQuestion) startListening();
    let prompted = false;
    const timer = setInterval(() => {
      if (submitted.current) return;
      const now = Date.now();
      const seconds = Math.max(0, Math.ceil((startedAt + qTimeTotal * 1000 - now) / 1000));
      setQSecs(seconds);
      const answer = currentAnswer();
      const noResponseStart = isVoiceQuestion ? listeningSince.current : startedAt;
      const noResponseRemaining = quickSkipTotal > 0 && !answer && !heardSpeech.current
        && (!isVoiceQuestion || !voiceFailed.current) && noResponseStart
        ? Math.max(0, Math.ceil((noResponseStart + quickSkipTotal * 1000 - now) / 1000))
        : null;
      setQuickSkipSecs(noResponseRemaining ?? 0);
      if (seconds === 0) {
        submit(answer || "(skipped — question time expired)");
      } else if (noResponseRemaining === 0) {
        submit("(auto-skipped — no response)");
      } else if (isVoiceQuestion && answer && heardSpeech.current && !speechActive.current
        && !prompted && now - lastSpeechAt.current >= 5000) {
        submit(answer);
      } else if (isVoiceQuestion && heardSpeech.current && seconds <= 5 && !prompted) {
        prompted = true;
        stopListening();
        setWrappingUp(true);
        speak("Time is almost up. I will save your answer and move on.");
      }
    }, 200);
    return () => {
      clearInterval(timer);
      clearTimeout(draftTimer.current);
      clearTimeout(draftFeedbackTimer.current);
      clearTimeout(recognitionRestart.current);
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      recognition?.abort();
    };
  }, [aiSpeaking, isVoiceQuestion, qTimeTotal, quickSkipTotal, qId]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleSubmit() {
    const answer = currentAnswer();
    if (answer) submit(answer);
  }

  function handleManualSkip() {
    submit("(skipped by candidate)");
  }

  useEffect(() => {
    if (remaining <= 0) submit(currentAnswer() || "(skipped — interview time expired)");
  }, [remaining]); // eslint-disable-line react-hooks/exhaustive-deps

  const canSubmit = () => Boolean(currentAnswer());
  const timeColor = remaining < 60 ? C.danger : remaining < 180 ? C.warn : C.muted;
  return <>
      {tabWarning && <TabWarningModal count={violations} maxWarnings={maxViolations} onDismiss={onDismissWarning} />}
      <div style={{
      height: "100vh",
      display: "flex",
      flexDirection: "column",
      background: C.bg,
      fontFamily: "'Inter',sans-serif",
      color: C.text,
      overflow: "hidden"
    }}>
        {/* ── Top banner ── */}
        <div className="slide-down" style={{
        background: C.card,
        borderBottom: `1px solid ${C.border}`,
        padding: "14px 24px",
        display: "flex",
        alignItems: "flex-start",
        gap: 12,
        minHeight: 64
      }}>
          <div style={{
          background: `${C.accent}22`,
          border: `1px solid ${C.accent}44`,
          borderRadius: 8,
          padding: "4px 10px",
          fontSize: 12,
          fontWeight: 800,
          color: C.accent,
          flexShrink: 0,
          marginTop: 2
        }}>
            {isCode ? <><Code2 size={13} aria-hidden="true" /> CODE</> : isMCQ ? <><ListChecks size={13} aria-hidden="true" /> MCQ</> : <><MessageCircle size={13} aria-hidden="true" /> Q</>}{qNum}
          </div>
          <div style={{
          flex: 1,
          minWidth: 0
        }}>
            <div style={{
            fontSize: 11,
            color: C.accent,
            fontWeight: 700,
            letterSpacing: .5,
            marginBottom: 4
          }}>
              {STAGE_LABELS[question?.stage] || "Interview question"}
            </div>
            <p style={{
            margin: 0,
            fontSize: 15,
            lineHeight: 1.55,
            color: aiSpeaking ? C.muted : C.text,
            fontStyle: aiSpeaking ? "italic" : "normal"
          }}>
              {aiSpeaking ? "Avya is speaking…" : question?.question}
            </p>
          </div>
          <div style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          alignItems: "flex-end",
          flexShrink: 0
        }}>
            <ProgressBar current={qNum} total={qTotal} />
            {offline && <div style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            fontSize: 10,
            color: C.danger,
            fontWeight: 700
          }}><WifiOff size={10} />Offline</div>}
          </div>
        </div>
        {/* ── Main split ── */}
        <div style={{
        flex: 1,
        display: "flex",
        overflow: "hidden"
      }}>
          {/* AI panel */}
          <div style={{
          flex: "0 0 42%",
          background: C.panel,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          borderRight: `1px solid ${C.border}`
        }}>
            <AiAvatar size={110} speaking={aiSpeaking} />
            {aiSpeaking && <p style={{
            color: C.muted,
            fontSize: 13,
            marginTop: 14
          }}>Speaking…</p>}
            <div style={{
            position: "absolute",
            bottom: 16,
            left: 16,
            background: "rgba(0,0,0,.55)",
            borderRadius: 6,
            padding: "4px 10px",
            fontSize: 13,
            fontWeight: 600
          }}>Avya · AI Interviewer</div>
            {violations > 0 && <div style={{
            position: "absolute",
            top: 12,
            right: 12,
            background: `${C.warn}22`,
            border: `1px solid ${C.warn}`,
            borderRadius: 8,
            padding: "4px 10px",
            fontSize: 11,
            fontWeight: 700,
            color: C.warn
          }}>
                <AlertTriangle size={12} aria-hidden="true" /> {violations}/{maxViolations} tab switch{violations > 1 ? "es" : ""}
              </div>}
            {(faceStatus.noFace || faceStatus.camBlocked) && !aiSpeaking && <div style={{
            position: "absolute",
            top: violations > 0 ? 50 : 12,
            right: 12,
            background: `${C.danger}22`,
            border: `1px solid ${C.danger}`,
            borderRadius: 8,
            padding: "4px 10px",
            fontSize: 11,
            fontWeight: 700,
            color: C.danger,
            display: "flex",
            gap: 4,
            alignItems: "center"
          }}>
                <EyeOff size={11} />{faceStatus.camBlocked ? "Cam blocked" : "Face not detected"}
              </div>}
          </div>
          {/* Candidate side */}
          <div style={{
          flex: "0 0 58%",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden"
        }}>
            {/* Webcam */}
            <div style={{
            flex: "0 0 42%",
            position: "relative"
          }}>
              <CandidateVideo stream={stream} name={sessionInfo?.candidateName} onFaceStatus={setFaceStatus} />
            </div>
            {/* Answer area */}
            <div style={{
            flex: 1,
            background: C.card,
            borderTop: `1px solid ${C.border}`,
            padding: "10px 14px",
            overflow: "auto"
          }}>
              {!isCode && <QuestionTimerBar seconds={qSecs} total={qTimeTotal} label="Maximum time for this question" />}
              {isCode ? <>
                  <QuestionTimerBar seconds={qSecs} total={qTimeTotal} label={question?.problemSize === "large" ? "Large coding time limit" : "Coding time limit"} />
                  <CodeEditor value={codeAnswer} onChange={v => {
                answerRef.current = v;
                setCodeAnswer(v);
                scheduleDraft(v);
              }} language={question?.language || "javascript"} />
                </> : isMCQ ? <>
                  <MCQOptions options={question.options} selected={mcqAnswer} onChange={v => {
                answerRef.current = v;
                setMcqAnswer(v);
                scheduleDraft(v);
              }} />
                </> : <div>
                  <textarea value={textAnswer + (interim ? ` ${interim}` : "")} onChange={e => {
                stopListening();
                interimRef.current = "";
                setInterim("");
                heardSpeech.current = false;
                answerRef.current = e.target.value;
                setTextAnswer(e.target.value);
                scheduleDraft(e.target.value);
              }} placeholder="Speak or type your answer…" rows={5} style={{
                width: "100%",
                background: C.panel,
                border: `1px solid ${C.border}`,
                borderRadius: 10,
                padding: "10px 14px",
                color: C.text,
                fontSize: 14,
                resize: "none",
                outline: "none",
                fontFamily: "inherit",
                lineHeight: 1.6
              }} />
                  <div style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                marginTop: 8
              }}>
                    <button type="button" aria-label={listening ? "Stop microphone" : "Start microphone"} disabled={!Recognition || aiSpeaking || wrappingUp} onClick={listening ? stopListening : startListening} style={{
                  background: listening ? C.danger : C.accent,
                  border: "none",
                  borderRadius: "50%",
                  width: 38,
                  height: 38,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0
                }}>
                      {listening ? <MicOff size={16} color="#fff" /> : <Mic size={16} color="#fff" />}
                    </button>
                    {listening && <span style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  color: C.accent,
                  fontSize: 12,
                  fontWeight: 600
                }}><Mic size={12} aria-hidden="true" />Listening…</span>}
                    {voiceError && <span role="status" style={{ color: C.warn, fontSize: 12 }}>{voiceError}</span>}
                    {wrappingUp && <span role="status" style={{ color: C.warn, fontSize: 12 }}>Time is almost up. Saving your answer.</span>}
                    {draftSaved && <span style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: C.success,
                  fontWeight: 600
                }}><Save size={10} />Saved</span>}
                  </div>
                </div>}
            </div>
          </div>
        </div>
        {/* ── Bottom bar ── */}
        <div style={{
        background: C.panel,
        borderTop: `1px solid ${C.border}`,
        padding: "12px 20px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap"
      }}>
          {/* Session timer */}
          <div style={{
          display: "flex",
          alignItems: "center",
          gap: 8
        }}>
            <Clock size={15} color={timeColor} />
            <span style={{
            fontWeight: 700,
            color: timeColor,
            fontVariantNumeric: "tabular-nums",
            fontSize: 16
          }}>{formatTime(remaining)}</span>
            <span style={{
            color: C.border
          }}>|</span>
            <span style={{
            color: C.muted,
            fontSize: 13
          }}>{sessionInfo?.jobTitle || "AI Interview"}</span>
          </div>
          {/* Skip ring (MCQ / text only) + Submit */}
          <div style={{
          display: "flex",
          alignItems: "center",
          gap: 12
        }}>
            {!aiSpeaking && !canSubmit() && quickSkipTotal > 0 && quickSkipSecs > 0 && <div style={{
            display: "flex",
            alignItems: "center",
            gap: 6
          }}>
                <SkipRing seconds={quickSkipSecs} total={quickSkipTotal} onSkip={handleManualSkip} />
                <div style={{
              fontSize: 11,
              color: quickSkipSecs <= 5 ? C.danger : C.muted
            }}>
                  {quickSkipSecs <= 5 ? `No answer detected. Auto-skip in ${quickSkipSecs}s.` : `Auto-skip if unanswered in ${quickSkipSecs}s.`}
                </div>
              </div>}
            {!aiSpeaking && voiceError && <button type="button" onClick={handleManualSkip}>Skip question</button>}
            <button onClick={handleSubmit} disabled={!canSubmit()} className="btn-primary" style={{
            padding: "10px 28px",
            fontSize: 14
          }}>
              {isCode ? "Submit Code" : "Save & Next"} <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
          {/* Right controls */}
          <div style={{
          display: "flex",
          gap: 8,
          alignItems: "center"
        }}>
            <button className="btn-ghost" style={{
            borderColor: faceStatus.noFace ? C.warn : "",
            color: faceStatus.noFace ? C.warn : ""
          }}>
              {faceStatus.noFace ? <EyeOff size={14} /> : <Eye size={14} />}
              {faceStatus.camBlocked ? "Cam blocked" : faceStatus.noFace ? "Face not found" : faceStatus.detected ? "Face detected" : faceStatus.detectionUnavailable ? "Face check unavailable" : "Checking camera"}
            </button>
            <button className="btn-ghost" onClick={handleManualSkip} title="Skip this question">
              <SkipForward size={14} />Skip
            </button>
            <button onClick={onFinish} style={{
            background: C.danger,
            border: "none",
            borderRadius: 8,
            padding: "8px 14px",
            color: "#fff",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            fontWeight: 600
          }}>
              <Phone size={14} style={{
              transform: "rotate(135deg)"
            }} />End
            </button>
          </div>
        </div>
      </div>
    </>;
}
/* ─── Join screen ────────────────────────────────────────────────────────── */
export { InterviewRoom };
