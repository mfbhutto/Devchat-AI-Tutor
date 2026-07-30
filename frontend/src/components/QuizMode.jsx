import { useState, useEffect, useCallback } from "react";
import { apiFetch } from "../utils/api.js";
import { prepareConversationsForQuiz } from "../utils/quizContext.js";
import { loadQuizHistory, saveQuizResult } from "../utils/quizHistory.js";

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function gradeShortAnswer(userAnswer, question) {
  const user = normalizeText(userAnswer);
  if (!user) return false;

  const candidates = [
    question.correctAnswer,
    ...(question.acceptableAnswers || []),
  ]
    .map(normalizeText)
    .filter(Boolean);

  return candidates.some(
    (c) => user === c || user.includes(c) || c.includes(user)
  );
}

function gradeAnswer(question, userAnswer, selectedIndex) {
  if (question.type === "multiple_choice") {
    return selectedIndex === question.correctIndex;
  }
  return gradeShortAnswer(userAnswer, question);
}

export default function QuizMode({ conversations, onClose }) {
  const [phase, setPhase] = useState("loading");
  const [error, setError] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [meta, setMeta] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [shortAnswer, setShortAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [wasCorrect, setWasCorrect] = useState(false);
  const [results, setResults] = useState([]);
  const [history, setHistory] = useState(() => loadQuizHistory());

  const loadQuiz = useCallback(async () => {
    setPhase("loading");
    setError(null);

    const payload = prepareConversationsForQuiz(conversations);
    if (payload.length === 0) {
      setError(
        "Not enough chat history yet. Have a few conversations about topics you want to learn, then try again."
      );
      setPhase("error");
      return;
    }

    try {
      const data = await apiFetch("/api/quiz/generate", {
        method: "POST",
        body: JSON.stringify({ conversations: payload }),
      });

      if (!data.questions?.length) {
        throw new Error("No questions were generated");
      }

      setQuestions(data.questions);
      setMeta(data.meta);
      setCurrentIndex(0);
      setResults([]);
      setPhase("quiz");
    } catch (err) {
      setError(err.message || "Failed to generate quiz");
      setPhase("error");
    }
  }, [conversations]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  const currentQuestion = questions[currentIndex];
  const progress = questions.length ? ((currentIndex + (revealed ? 1 : 0)) / questions.length) * 100 : 0;

  const resetQuestionState = () => {
    setSelectedIndex(null);
    setShortAnswer("");
    setRevealed(false);
    setWasCorrect(false);
  };

  const handleSubmit = () => {
    if (!currentQuestion || revealed) return;

    const correct =
      currentQuestion.type === "multiple_choice"
        ? selectedIndex !== null &&
          gradeAnswer(currentQuestion, "", selectedIndex)
        : gradeShortAnswer(shortAnswer, currentQuestion);

    setWasCorrect(correct);
    setRevealed(true);

    setResults((prev) => [
      ...prev,
      {
        questionId: currentQuestion.id,
        topic: currentQuestion.topic,
        question: currentQuestion.question,
        correct,
        userAnswer:
          currentQuestion.type === "multiple_choice"
            ? currentQuestion.options[selectedIndex]
            : shortAnswer.trim(),
        correctAnswer: currentQuestion.correctAnswer,
        explanation: currentQuestion.explanation,
      },
    ]);
  };

  const handleNext = () => {
    if (currentIndex + 1 >= questions.length) {
      const finalScore = results.filter((r) => r.correct).length;
      const missedTopics = [
        ...new Set(results.filter((r) => !r.correct).map((r) => r.topic)),
      ];

      saveQuizResult({
        score: finalScore,
        total: questions.length,
        missedTopics,
        answers: results,
      });
      setHistory(loadQuizHistory());
      setPhase("summary");
      return;
    }

    setCurrentIndex((i) => i + 1);
    resetQuestionState();
  };

  const canSubmit =
    currentQuestion &&
    !revealed &&
    (currentQuestion.type === "multiple_choice"
      ? selectedIndex !== null
      : shortAnswer.trim().length > 0);

  const summaryScore = results.filter((r) => r.correct).length;
  const missedTopics = [...new Set(results.filter((r) => !r.correct).map((r) => r.topic))];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-surface-border flex-shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Quiz mode</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Questions from your recent conversations
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
          aria-label="Close quiz"
        >
          <CloseIcon />
        </button>
      </header>

      {/* Progress bar */}
      {phase === "quiz" && questions.length > 0 && (
        <div className="h-1 bg-surface-border flex-shrink-0">
          <div
            className="h-full bg-brand transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      <main className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-6 py-8 w-full">

          {phase === "loading" && (
            <div className="flex flex-col items-center justify-center py-20 gap-4">
              <Spinner />
              <p className="text-text-secondary text-sm">Generating quiz from your chats…</p>
            </div>
          )}

          {phase === "error" && (
            <div className="text-center py-16 space-y-4">
              <p className="text-red-400 text-sm">{error}</p>
              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={loadQuiz}
                  className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm transition-colors"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-surface-border text-text-secondary hover:text-text-primary text-sm transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {phase === "quiz" && currentQuestion && (
            <div className="space-y-6">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span className="px-2 py-0.5 rounded-full bg-brand/15 text-brand">
                  {currentQuestion.topic}
                </span>
                <span>
                  Question {currentIndex + 1} of {questions.length}
                </span>
              </div>

              <h2 className="text-xl font-medium text-text-primary leading-snug">
                {currentQuestion.question}
              </h2>

              {currentQuestion.sourceHint && (
                <p className="text-xs text-text-muted italic">{currentQuestion.sourceHint}</p>
              )}

              {currentQuestion.type === "multiple_choice" ? (
                <div className="space-y-2">
                  {currentQuestion.options.map((option, idx) => {
                    let style =
                      "w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors ";
                    if (!revealed) {
                      style +=
                        selectedIndex === idx
                          ? "border-brand bg-brand/10 text-text-primary"
                          : "border-surface-border text-text-secondary hover:border-brand/40 hover:bg-surface-hover";
                    } else if (idx === currentQuestion.correctIndex) {
                      style += "border-green-500/60 bg-green-500/10 text-green-200";
                    } else if (idx === selectedIndex && !wasCorrect) {
                      style += "border-red-500/60 bg-red-500/10 text-red-200";
                    } else {
                      style += "border-surface-border text-text-muted opacity-60";
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={revealed}
                        onClick={() => setSelectedIndex(idx)}
                        className={style}
                      >
                        <span className="font-mono text-xs text-text-muted mr-2">
                          {String.fromCharCode(65 + idx)}.
                        </span>
                        {option}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div>
                  <input
                    type="text"
                    value={shortAnswer}
                    onChange={(e) => setShortAnswer(e.target.value)}
                    disabled={revealed}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && canSubmit) handleSubmit();
                    }}
                    placeholder="Type your answer…"
                    className="w-full rounded-xl border border-surface-border bg-surface-input text-text-primary px-4 py-3 text-sm focus:outline-none focus:border-brand/50 disabled:opacity-60"
                  />
                </div>
              )}

              {revealed && (
                <div
                  className={`rounded-xl border px-4 py-3 ${
                    wasCorrect
                      ? "border-green-500/40 bg-green-500/10"
                      : "border-red-500/40 bg-red-500/10"
                  }`}
                >
                  <p
                    className={`text-sm font-medium mb-1 ${
                      wasCorrect ? "text-green-300" : "text-red-300"
                    }`}
                  >
                    {wasCorrect ? "Correct!" : "Incorrect"}
                  </p>
                  {!wasCorrect && (
                    <p className="text-sm text-text-secondary mb-2">
                      Correct answer:{" "}
                      <span className="text-text-primary font-medium">
                        {currentQuestion.correctAnswer}
                      </span>
                    </p>
                  )}
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {currentQuestion.explanation}
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                {!revealed ? (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className="px-5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm disabled:opacity-40 transition-colors"
                  >
                    Check answer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm transition-colors"
                  >
                    {currentIndex + 1 >= questions.length ? "See results" : "Next question"}
                  </button>
                )}
              </div>
            </div>
          )}

          {phase === "summary" && (
            <div className="space-y-8">
              <div className="text-center py-6">
                <p className="text-5xl font-bold text-brand tabular-nums">
                  {summaryScore}/{questions.length}
                </p>
                <p className="text-text-secondary text-sm mt-2">
                  {summaryScore === questions.length
                    ? "Perfect score — great retention!"
                    : summaryScore >= questions.length * 0.6
                      ? "Solid work — review the topics below."
                      : "Keep studying — revisit these topics in chat."}
                </p>
                {meta && (
                  <p className="text-text-muted text-xs mt-2">
                    Based on {meta.conversationCount} conversation
                    {meta.conversationCount !== 1 ? "s" : ""} ({meta.messageCount} messages)
                  </p>
                )}
              </div>

              {missedTopics.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-4">
                  <h3 className="text-sm font-medium text-amber-200 mb-2">
                    Topics to revisit
                  </h3>
                  <ul className="space-y-1">
                    {missedTopics.map((topic) => (
                      <li key={topic} className="text-sm text-amber-100/90 flex items-center gap-2">
                        <span className="text-amber-400">•</span>
                        {topic}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                <h3 className="text-sm font-medium text-text-primary">Review</h3>
                {results.map((r, i) => (
                  <div
                    key={r.questionId || i}
                    className={`rounded-lg border px-4 py-3 text-sm ${
                      r.correct
                        ? "border-surface-border bg-surface-message/50"
                        : "border-red-500/20 bg-red-500/5"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <span className={r.correct ? "text-green-400" : "text-red-400"}>
                        {r.correct ? "✓" : "✗"}
                      </span>
                      <div className="min-w-0">
                        <p className="text-text-muted text-xs mb-0.5">{r.topic}</p>
                        <p className="text-text-primary">{r.question}</p>
                        {!r.correct && (
                          <p className="text-text-muted text-xs mt-1">
                            Your answer: {r.userAnswer || "—"} · Correct: {r.correctAnswer}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentIndex(0);
                    setResults([]);
                    resetQuestionState();
                    loadQuiz();
                  }}
                  className="px-5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm transition-colors"
                >
                  New quiz
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-lg border border-surface-border text-text-secondary hover:text-text-primary text-sm transition-colors"
                >
                  Back to chat
                </button>
              </div>
            </div>
          )}

          {/* Quiz history */}
          {history.length > 0 && phase !== "loading" && (
            <div className="mt-12 pt-8 border-t border-surface-border">
              <h3 className="text-xs font-medium text-text-muted uppercase tracking-wide mb-3">
                Past quizzes
              </h3>
              <div className="space-y-2">
                {history.slice(0, 8).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-surface-message/40"
                  >
                    <span className="text-text-secondary">
                      {new Date(entry.completedAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <span className="text-brand font-medium tabular-nums">
                      {entry.score}/{entry.total}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function Spinner() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="text-brand animate-spin"
    >
      <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}
