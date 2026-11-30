import React from "react";
import { act, render } from "@testing-library/react";
import { InterviewRoom } from "./InterviewRoom";
import { Recognition, speak } from "./shared";

jest.mock("../../../api/recruitment.api", () => ({
  saveAIInterviewDraft: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("./shared", () => ({
  ...jest.requireActual("./shared"),
  Recognition: jest.fn(),
  speak: jest.fn(),
}));

const question = { id: 1, questionNumber: 1, question: "Describe your project." };
const sessionInfo = { quickResponseTimeoutSeconds: 10, totalQuestions: 8 };

beforeEach(() => {
  jest.useFakeTimers();
  Recognition.mockClear();
  speak.mockClear();
  Recognition.mockImplementation(function () {
    this.start = () => this.onstart();
    this.abort = jest.fn();
  });
});

afterEach(() => jest.useRealTimers());

test("starts listening after narration and skips once after ten seconds without a response", () => {
  const onAnswer = jest.fn();
  const { rerender } = render(<InterviewRoom question={question} sessionInfo={sessionInfo} remaining={120} onAnswer={onAnswer} aiSpeaking />);
  act(() => jest.advanceTimersByTime(11000));
  expect(Recognition).not.toHaveBeenCalled();
  expect(onAnswer).not.toHaveBeenCalled();
  rerender(<InterviewRoom question={question} sessionInfo={sessionInfo} remaining={120} onAnswer={onAnswer} aiSpeaking={false} />);
  act(() => jest.advanceTimersByTime(9999));
  expect(onAnswer).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1));
  expect(onAnswer).toHaveBeenCalledTimes(1);
  expect(onAnswer).toHaveBeenCalledWith("(auto-skipped — no response)", "1");
});

test("keeps interim speech and advances after five seconds of silence", async () => {
  const onAnswer = jest.fn();
  render(<InterviewRoom question={question} sessionInfo={sessionInfo} remaining={120} onAnswer={onAnswer} aiSpeaking={false} />);
  const recognition = Recognition.mock.instances[0];
  act(() => {
    recognition.onspeechstart();
    recognition.onresult({ resultIndex: 0, results: [{ 0: { transcript: "I designed the service." }, isFinal: false }] });
  });
  await act(async () => jest.advanceTimersByTime(11000));
  expect(onAnswer).not.toHaveBeenCalled();
  act(() => recognition.onspeechend());
  act(() => jest.advanceTimersByTime(4999));
  expect(onAnswer).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1));
  expect(onAnswer).toHaveBeenCalledWith("I designed the service.", "1");
});

test("warns aloud and saves a spoken answer when the question reaches its time limit", async () => {
  const onAnswer = jest.fn();
  render(<InterviewRoom question={{ ...question, timeLimit: 15 }} sessionInfo={sessionInfo} remaining={120} onAnswer={onAnswer} aiSpeaking={false} />);
  const recognition = Recognition.mock.instances[0];
  act(() => {
    recognition.onspeechstart();
    recognition.onresult({ resultIndex: 0, results: [{ 0: { transcript: "I led the migration." }, isFinal: true }] });
  });
  await act(async () => jest.advanceTimersByTime(10000));
  expect(speak).toHaveBeenCalledWith("Time is almost up. I will save your answer and move on.");
  expect(onAnswer).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(5000));
  expect(onAnswer).toHaveBeenCalledWith("I led the migration.", "1");
});
