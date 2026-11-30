import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { answerAIInterview, completeAIInterview, getAIInterviewSession, requestAIInterviewIdentityReview, sendAIInterviewOtp, startAIInterview, logAIInterviewProctoring, updateAIInterviewOnlineIdentity } from "../../../api/recruitment.api";
/* ─── Theme ──────────────────────────────────────────────────────────────── */
import { C, speak, STYLE } from "./shared";
import { InterviewRoom } from "./InterviewRoom";
import { JoinScreen } from "./JoinScreen";
import { OtpScreen } from "./OtpScreen";
import { AiSpeakingIntro } from "./AiSpeakingIntro";
function TakeInterview() {
  const {
    token
  } = useParams();
  const [screen, setScreen] = useState("loading");
  const [session, setSession] = useState(null);
  const [question, setQuestion] = useState(null);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState("");
  const [devCode, setDevCode] = useState("");
  const [stream, setStream] = useState(null);
  const [cameraStatus, setCameraStatus] = useState({});
  const [cameraBusy, setCameraBusy] = useState(false);
  const [identityBusy, setIdentityBusy] = useState(false);
  const [identityReviewChecked, setIdentityReviewChecked] = useState(false);
  const [onlineConsent, setOnlineConsent] = useState(false);
  const [onlineStatus, setOnlineStatus] = useState("");
  const streamRef = useRef(null);
  const cameraRequestRef = useRef(0);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [tabWarning, setTabWarning] = useState(false);
  const [violations, setViolations] = useState(0);
  const [offline, setOffline] = useState(!navigator.onLine);
  const MAX_VIOLATIONS = 3;
  const handleFinishRef = useRef(null);
  useEffect(() => () => {
    cameraRequestRef.current += 1;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }, [token]);
  useEffect(() => {
    const el = document.createElement("style");
    el.textContent = STYLE;
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  useEffect(() => {
    const up = () => setOffline(false),
      down = () => setOffline(true);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  useEffect(() => {
    let active = true;
    setScreen("loading");
    setDevCode("");
    setOnlineConsent(false);
    setOnlineStatus("");
    setIdentityReviewChecked(false);
    getAIInterviewSession(token).then(async data => {
      if (!active) return;
      setSession(data);
      setRemaining(data.remainingSeconds || data.durationSeconds || 0);
      const otpRes = await sendAIInterviewOtp(token);
      if (!active) return;
      if (otpRes?.devMode && otpRes?.devCode) setDevCode(otpRes.devCode);
      setScreen("otp");
    }).catch(err => {
      if (!active) return;
      setError(err?.response?.data?.message || "This interview link is invalid or expired.");
      setScreen("error");
    });
    return () => { active = false; };
  }, [token]);
  // Tab-switch proctoring
  useEffect(() => {
    if (screen !== "interview") return;
    const handler = () => {
      if (!document.hidden) return;
      setViolations(v => {
        const next = v + 1;
        setTabWarning(true);
        logAIInterviewProctoring(token, {
          event: "TAB_SWITCH",
          count: next,
          timestamp: new Date().toISOString()
        }).then(r => {
          if (r?.data?.data?.autoSubmitted) {
            endStream();
            setScreen("done");
          }
        }).catch(() => {});
        if (next >= MAX_VIOLATIONS) setTimeout(() => handleFinishRef.current?.(), 2000);
        return next;
      });
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [screen, token]); // eslint-disable-line
  // Session countdown from expiresAt
  useEffect(() => {
    if (!session?.expiresAt || screen !== "interview") return;
    const tick = () => {
      const s = Math.max(0, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
      setRemaining(s);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [session?.expiresAt, screen, token]); // eslint-disable-line
  const endStream = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setStream(null);
    window.speechSynthesis?.cancel();
  }, []);
  useEffect(() => {
    if (screen === "error") endStream();
  }, [screen, endStream]);
  async function requestCamera() {
    const requestId = ++cameraRequestRef.current;
    setCameraStatus({});
    setError("");
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setStream(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera access is not supported in this browser.");
      setCameraStatus({ failures: 3, camBlocked: true });
      return;
    }
    setCameraBusy(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user"
        },
        audio: true
      });
      if (requestId !== cameraRequestRef.current) {
        s.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = s;
      setStream(s);
    } catch (err) {
      if (requestId !== cameraRequestRef.current) return;
      setError(err?.name === "NotAllowedError" ? "Camera or microphone permission was denied. Check your browser permissions and retry." : "Unable to access your camera. Check that it is connected and not being used by another app.");
      setCameraStatus({ failures: 3, camBlocked: true });
    } finally {
      if (requestId === cameraRequestRef.current) setCameraBusy(false);
    }
  }
  function setNextQuestion(data) {
    setQuestion({
      ...data.question,
      questionNumber: data.questionNumber,
      draft: data.savedDraft || ""
    });
    setRemaining(data.remainingSeconds);
    setSession(prev => ({
      ...prev,
      expiresAt: data.expiresAt
    }));
    setScreen("interview");
    setAiSpeaking(true);
    speak(data.question?.question, () => setAiSpeaking(false));
  }
  async function requestManualCameraReview() {
    setCameraBusy(true);
    setError("");
    try {
      const response = await logAIInterviewProctoring(token, { event: "CAMERA_MANUAL_REVIEW" });
      if (!response?.data?.data?.ok) throw new Error("Camera review was not saved");
      setScreen("intro");
    } catch {
      setError("Could not request camera review. Try again.");
    } finally {
      setCameraBusy(false);
    }
  }
  async function handleIdentityReview() {
    setIdentityBusy(true);
    setIdentityReviewChecked(false);
    setError("");
    try {
      if (!session.identityReviewRequested) await requestAIInterviewIdentityReview(token);
      const current = await getAIInterviewSession(token);
      setSession(current);
      if (current.identityVerificationRequired === false || current.identityVerified || current.started) setScreen("join");
      else if (session.identityReviewRequested) setIdentityReviewChecked(true);
    } catch (err) {
      setError(err?.response?.data?.message || "Unable to check identity review. Try again.");
    } finally {
      setIdentityBusy(false);
    }
  }
  async function handleOnlineIdentity() {
    setIdentityBusy(true);
    setError("");
    try {
      const action = session.onlineIdentityRequested ? "check" : "start";
      const { status } = await updateAIInterviewOnlineIdentity(token, action, onlineConsent);
      setOnlineStatus(status);
      setSession(previous => ({ ...previous, onlineIdentityRequested: true }));
      if (status === "verified") setScreen("join");
    } catch (err) {
      setError(err?.response?.data?.message || "Unable to check online verification. Try again.");
    } finally {
      setIdentityBusy(false);
    }
  }
  const handleIntroDone = useCallback(() => {
    setScreen("working");
    startAIInterview(token).then(data => {
      if (data.complete) {
        endStream();
        setScreen("done");
        return;
      }
      setNextQuestion(data);
    }).catch(err => {
      setError(err?.response?.data?.message || "Unable to start interview.");
      setScreen("error");
    });
  }, [token, endStream]);
  const handleFinish = useCallback(async () => {
    endStream();
    setScreen("working");
    try {
      await completeAIInterview(token);
    } catch (_) {}
    setScreen("done");
  }, [token, endStream]);
  useEffect(() => {
    handleFinishRef.current = handleFinish;
  }, [handleFinish]);
  async function handleAnswer(answer, questionId) {
    setScreen("working");
    try {
      const data = await answerAIInterview(token, answer, questionId);
      if (data.complete) {
        endStream();
        setScreen("done");
        return;
      }
      setNextQuestion(data);
    } catch (err) {
      if (err?.response?.status === 409) {
        try {
          const current = await startAIInterview(token);
          if (current.complete) {
            endStream();
            setScreen("done");
          } else setNextQuestion(current);
          return;
        } catch (recoveryError) {
          setError(recoveryError?.response?.data?.message || "Unable to restore the current interview question.");
          setScreen("error");
          return;
        }
      }
      if (!navigator.onLine) {
        setScreen("interview");
        return;
      }
      setError(err?.response?.data?.message || "Answer could not be saved.");
      setScreen("error");
    }
  }
  if (screen === "loading" || screen === "working") return <div style={{
    minHeight: "100vh",
    background: C.bg,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Inter',sans-serif",
    color: C.text
  }}>
      <Loader2 size={46} color={C.accent} style={{
      animation: "spin 1s linear infinite"
    }} />
      <p style={{
      marginTop: 20,
      color: C.muted,
      fontSize: 15
    }}>{screen === "working" ? "Avya is reviewing your answer…" : "Loading interview…"}</p>
    </div>;
  if (screen === "error") return <div style={{
    minHeight: "100vh",
    background: C.bg,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Inter',sans-serif",
    color: C.text,
    textAlign: "center",
    padding: 20
  }}>
      <AlertCircle size={60} color={C.danger} />
      <h2 style={{
      fontSize: 22,
      marginTop: 16
    }}>Interview unavailable</h2>
      <p style={{
      color: C.muted,
      maxWidth: 340
    }}>{error}</p>
    </div>;
  if (screen === "done") return <div style={{
    minHeight: "100vh",
    background: C.bg,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Inter',sans-serif",
    color: C.text,
    textAlign: "center",
    padding: 20
  }}>
      <CheckCircle2 size={80} color={C.success} />
      <h1 style={{
      fontSize: 30,
      marginTop: 20
    }}>Interview Complete!</h1>
      <p style={{
      color: C.muted,
      maxWidth: 400,
      fontSize: 15,
      lineHeight: 1.6
    }}>Thank you for your time. Your responses have been securely recorded and will be reviewed by the recruitment team.</p>
      {violations > 0 && <p style={{
      display: "flex",
      alignItems: "center",
      gap: 5,
      color: C.warn,
      fontSize: 13,
      marginTop: 8
    }}><AlertTriangle size={14} aria-hidden="true" />{violations} tab-switch violation{violations > 1 ? "s" : ""} were recorded.</p>}
      <p style={{
      color: C.muted,
      fontSize: 13,
      marginTop: 8
    }}>You may now close this window.</p>
    </div>;
  if (screen === "join") return <JoinScreen session={session} error={error} stream={stream}
    cameraStatus={cameraStatus} cameraBusy={cameraBusy} onFaceStatus={setCameraStatus}
    onCameraRetry={requestCamera} onManualReview={requestManualCameraReview} onJoin={() => setScreen("intro")} />;
  if (screen === "otp") return <OtpScreen email={session?.candidateEmail} token={token} devCode={devCode}
    onVerify={() => setScreen(session?.identityVerificationRequired === false || session?.identityVerified || session?.started ? "join" : "identity")} />;
  if (screen === "identity") return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: C.bg, color: C.text, padding: 24 }}>
      <section style={{ maxWidth: 440, background: C.card, border: `1px solid ${C.border}`, borderRadius: 22, padding: 32 }}>
        <h1>Verify your identity</h1>
        {session.onlineIdentityAvailable && (
          <div>
            {session.onlineIdentityRequested ? (
              <p role="status">{onlineStatus === "failed"
                ? "Online verification was unsuccessful. You can request recruiter verification below."
                : onlineStatus === "unavailable"
                  ? "The online request is unavailable. Try checking again or request recruiter verification."
                  : "Open the verification link Digio sends to your email, then return here to check the result."}</p>
            ) : (
              <label style={{ display: "block", marginBottom: 12 }}>
                <input type="checkbox" checked={onlineConsent} onChange={event => setOnlineConsent(event.target.checked)} />
                {" I agree to share my name and email with Digio for interview identity verification. Digio will ask for Aadhaar information and a live camera capture to check my identity, face match, and liveness. HRMS receives the verification result. I can choose recruiter verification instead."}
              </label>
            )}
            <button type="button" disabled={identityBusy || (!session.onlineIdentityRequested && !onlineConsent)} onClick={handleOnlineIdentity}>
              {session.onlineIdentityRequested ? "Check online verification" : "Send Digio verification link"}
            </button>
          </div>
        )}
        <p>{session.identityReviewRequested
          ? "Your review is pending. Contact your recruiter to arrange an identity check, then return here to check for approval."
          : "Ask your recruiter to verify your identity before you start. You can use an alternative form of identification to Aadhaar."}</p>
        {error && <p role="alert">{error}</p>}
        {identityReviewChecked && <p role="status">Still awaiting recruiter approval.</p>}
        <button type="button" disabled={identityBusy} onClick={handleIdentityReview}>
          {identityBusy ? "Please wait…" : session.identityReviewRequested ? "Check approval" : "Request recruiter verification"}
        </button>
      </section>
    </main>
  );
  if (screen === "intro") return <AiSpeakingIntro session={session} onSkip={handleIntroDone} onStart={handleIntroDone} />;
  return <InterviewRoom key={question?.id} token={token} question={question} sessionInfo={session} remaining={remaining} stream={stream} aiSpeaking={aiSpeaking} violations={violations} maxViolations={MAX_VIOLATIONS} tabWarning={tabWarning} onDismissWarning={() => setTabWarning(false)} offline={offline} onAnswer={handleAnswer} onFinish={handleFinish} />;
}
export { TakeInterview };
