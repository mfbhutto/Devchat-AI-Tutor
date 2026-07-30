import { useState, useRef, useEffect } from "react";
import { useCodeExecution, isRunnableLanguage } from "../hooks/useCodeExecution.js";
import { submitProgramInput } from "../utils/inBrowserRunner.js";
import { formatStdoutForDisplay } from "../utils/formatStdout.js";
import { getRunnerLabel, usesBrowserRunner } from "../utils/runLanguages.js";

/**
 * CodeRunner — Python/JS in browser (Pyodide), other languages via Piston (Docker).
 */
export default function CodeRunner({ code, language }) {
  const {
    runCode,
    running,
    loadingRuntime,
    result,
    error,
    liveStdout,
    inputPrompt,
    waitingForInput,
  } = useCodeExecution();

  const [showIo, setShowIo] = useState(true);
  const [inputValue, setInputValue] = useState("");
  const [batchStdin, setBatchStdin] = useState("");
  const inputRef = useRef(null);

  const isBrowser = usesBrowserRunner(language);
  const runnerLabel = getRunnerLabel(language);

  useEffect(() => {
    if (waitingForInput && inputRef.current) {
      inputRef.current.focus();
    }
  }, [waitingForInput, inputPrompt]);

  if (!isRunnableLanguage(language)) return null;

  const displayStdout = formatStdoutForDisplay(liveStdout || result?.stdout || "");

  const handleRun = async () => {
    setShowIo(true);
    setInputValue("");
    try {
      await runCode(code, language, { stdin: batchStdin });
    } catch {
      // error handled in hook
    }
  };

  const handleSubmitInput = (e) => {
    e?.preventDefault();
    submitProgramInput(inputValue);
    setInputValue("");
  };

  const statusColor = result?.success
    ? "text-green-400 bg-green-900/30 border-green-800"
    : result
      ? "text-amber-400 bg-amber-900/30 border-amber-800"
      : error
        ? "text-red-400 bg-red-900/30 border-red-800"
        : "";

  const runLabel = loadingRuntime
    ? "Loading Python…"
    : running && !waitingForInput
      ? "Running…"
      : waitingForInput
        ? "Waiting for input…"
        : "Run code";

  return (
    <div className="border-t border-surface-border">
      <div className="flex items-center gap-2 px-4 py-2 bg-[#1a1a1a] flex-wrap">
        <button
          onClick={handleRun}
          disabled={running || loadingRuntime || waitingForInput}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand/15 text-brand hover:bg-brand/25 disabled:opacity-50 text-xs font-medium transition-colors"
        >
          <PlayIcon />
          {runLabel}
        </button>
        <button
          onClick={() => setShowIo((v) => !v)}
          className="text-text-muted hover:text-text-secondary text-xs transition-colors"
        >
          {showIo ? "Hide I/O" : "Input / Output"}
        </button>
        {runnerLabel && (
          <span className="text-[10px] text-text-muted ml-auto">
            {isBrowser ? "Free · " : ""}{runnerLabel}
          </span>
        )}
      </div>

      {showIo && (
        <div className="px-4 pb-3 bg-[#141414] space-y-2">
          {/* Piston: batch stdin before run */}
          {!isBrowser && (
            <div>
              <label className="text-text-muted text-[10px] uppercase tracking-wide">
                Prefill input (optional)
              </label>
              <textarea
                value={batchStdin}
                onChange={(e) => setBatchStdin(e.target.value)}
                placeholder="Or leave empty and type each answer when prompted below"
                rows={2}
                className="mt-1 w-full rounded-md border border-surface-border bg-[#1a1a1a] text-text-primary text-xs font-mono p-2 resize-none focus:outline-none focus:border-brand/50"
              />
            </div>
          )}

          {(displayStdout || running) && (
            <OutputBlock label="Output" content={displayStdout || (running ? "…" : "")} variant="success" />
          )}

          {waitingForInput && (
            <form onSubmit={handleSubmitInput} className="space-y-1.5">
              {inputPrompt && (
                <p className="text-text-secondary text-xs font-mono">{inputPrompt}</p>
              )}
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="Type your answer and press Enter"
                  className="flex-1 rounded-md border border-brand/40 bg-[#1a1a1a] text-text-primary text-xs font-mono px-3 py-2 focus:outline-none focus:border-brand"
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-md bg-brand hover:bg-brand-hover text-white text-xs font-medium transition-colors"
                >
                  Enter ↵
                </button>
              </div>
            </form>
          )}

          {!waitingForInput && !running && (
            <p className="text-text-muted text-[10px]">
              Click <strong className="text-text-secondary">Run code</strong>
              {isBrowser
                ? " — if the program asks for input, type here and press Enter."
                : " — when the program asks for input, type each value and press Enter."}
            </p>
          )}

          {(result || error) && !running && (
            <div className="space-y-2">
              {(result?.status || error) && (
                <div className={`inline-flex items-center gap-2 px-2 py-1 rounded-md border text-xs ${statusColor}`}>
                  {error ? "Error" : result.status.description}
                  {result?.time != null && (
                    <span className="text-text-muted">· {result.time}s</span>
                  )}
                </div>
              )}

              {error && <OutputBlock label="Error" content={error} variant="error" />}

              {result?.compileOutput && (
                <OutputBlock label="Compile output" content={result.compileOutput} variant="error" />
              )}

              {result?.stderr && (
                <OutputBlock label="stderr" content={result.stderr} variant="warn" />
              )}

              {result?.success && !displayStdout && (
                <p className="text-text-muted text-xs italic">Program finished with no output.</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function OutputBlock({ label, content, variant }) {
  const border =
    variant === "error"
      ? "border-red-800/50"
      : variant === "warn"
        ? "border-amber-800/50"
        : "border-surface-border";

  return (
    <div>
      <p className="text-text-muted text-[10px] uppercase tracking-wide mb-1">{label}</p>
      <pre
        className={`text-xs font-mono p-2 rounded-md border ${border} bg-[#0d0d0d] text-text-primary whitespace-pre-wrap overflow-x-auto max-h-48 overflow-y-auto`}
      >
        {content}
      </pre>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}
