import { useState, useCallback } from "react";
import { apiFetch } from "../utils/api.js";
import { isBrowserRunnable, runInBrowser } from "../utils/inBrowserRunner.js";
import { runPistonInteractive, cancelPistonSession } from "../utils/pistonRunner.js";
import { formatStdoutForDisplay } from "../utils/formatStdout.js";
import { isPistonRunnable, isRunnableLanguage } from "../utils/runLanguages.js";

export { isRunnableLanguage } from "../utils/runLanguages.js";

export function useCodeExecution() {
  const [running, setRunning] = useState(false);
  const [loadingRuntime, setLoadingRuntime] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [liveStdout, setLiveStdout] = useState("");
  const [inputPrompt, setInputPrompt] = useState("");
  const [waitingForInput, setWaitingForInput] = useState(false);

  const runCode = useCallback(async (code, language, options = {}) => {
    cancelPistonSession();
    setRunning(true);
    setError(null);
    setResult(null);
    setLiveStdout("");
    setInputPrompt("");
    setWaitingForInput(false);

    if (!isRunnableLanguage(language)) {
      const msg = `Language "${language || "unknown"}" is not supported for execution.`;
      setError(msg);
      setRunning(false);
      throw new Error(msg);
    }

    try {
      if (isBrowserRunnable(language)) {
        const ioCallbacks = {
          onInputRequest: (prompt) => {
            setInputPrompt(prompt);
            setWaitingForInput(true);
            options.onInputRequest?.(prompt);
          },
          onStdout: (chunk) => {
            setLiveStdout((prev) => prev + chunk);
            options.onStdout?.(chunk);
          },
        };

        const lang = String(language).toLowerCase().trim();
        if (lang === "python" || lang === "py" || lang === "python3") {
          setLoadingRuntime(true);
        }

        const data = await runInBrowser(code, language, ioCallbacks);
        setResult(data);
        setWaitingForInput(false);
        return data;
      }

      if (isPistonRunnable(language)) {
        const ioCallbacks = {
          onInputRequest: (prompt) => {
            setInputPrompt(prompt);
            setWaitingForInput(true);
            options.onInputRequest?.(prompt);
          },
          onStdout: (chunk) => {
            setLiveStdout((prev) => prev + chunk);
            options.onStdout?.(chunk);
          },
        };

        if (options.stdin?.trim()) {
          const data = await apiFetch("/api/execute", {
            method: "POST",
            body: JSON.stringify({
              code,
              language,
              stdin: options.stdin,
            }),
          });
          setResult(data);
          if (data.stdout) {
            setLiveStdout(formatStdoutForDisplay(data.stdout, options.stdin));
          }
          return data;
        }

        const job = await apiFetch("/api/execute/prepare", {
          method: "POST",
          body: JSON.stringify({ code, language }),
        });

        const data = await runPistonInteractive(code, job, ioCallbacks);
        setResult(data);
        if (data.stdout) setLiveStdout(data.stdout);
        setWaitingForInput(false);
        return data;
      }

      throw new Error(`Unsupported language: ${language}`);
    } catch (err) {
      setError(err.message);
      setWaitingForInput(false);
      throw err;
    } finally {
      setRunning(false);
      setLoadingRuntime(false);
    }
  }, []);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
    setLiveStdout("");
    setInputPrompt("");
    setWaitingForInput(false);
  }, []);

  return {
    runCode,
    running,
    loadingRuntime,
    result,
    error,
    liveStdout,
    inputPrompt,
    waitingForInput,
    setWaitingForInput,
    reset,
  };
}
