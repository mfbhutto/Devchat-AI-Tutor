/**
 * Free in-browser code execution — no API keys.
 * Python via Pyodide (WASM) with interactive input() support.
 */

const PYODIDE_VERSION = "0.26.4";
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

let pyodidePromise = null;

export const BROWSER_LANGUAGES = new Set(["python", "py", "javascript", "js"]);

export function isBrowserRunnable(language) {
  if (!language) return false;
  return BROWSER_LANGUAGES.has(String(language).toLowerCase().trim());
}

function normalizeLang(language) {
  const lang = String(language).toLowerCase().trim();
  if (lang === "py") return "python";
  if (lang === "js") return "javascript";
  return lang;
}

async function loadPyodide() {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const { loadPyodide } = await import(
        /* @vite-ignore */ `${PYODIDE_CDN}pyodide.mjs`
      );
      return loadPyodide({
        indexURL: PYODIDE_CDN,
        enableRunUntilComplete: true,
      });
    })();
  }
  return pyodidePromise;
}

function okResult(stdout, stderr = "", description = "Accepted") {
  return {
    stdout,
    stderr,
    compileOutput: "",
    success: !stderr?.trim(),
    runtime: "browser",
    status: { id: 3, description: `${description} (in browser)` },
    time: null,
    memory: null,
  };
}

function errResult(message) {
  return {
    stdout: "",
    stderr: message,
    compileOutput: "",
    success: false,
    runtime: "browser",
    status: { id: 11, description: "Runtime Error (in browser)" },
    time: null,
    memory: null,
  };
}

function setupInputBridge({ onInputRequest, onStdout }) {
  let resolveInput = null;

  globalThis.__devchat_request_input = async (prompt) => {
    return new Promise((resolve) => {
      resolveInput = resolve;
      onInputRequest?.(String(prompt || ""));
    });
  };

  globalThis.__devchat_submit_input = (value) => {
    if (resolveInput) {
      const r = resolveInput;
      resolveInput = null;
      r(value ?? "");
    }
  };

  globalThis.__devchat_stdout = (text) => {
    if (text) onStdout?.(text);
  };

  return () => {
    delete globalThis.__devchat_request_input;
    delete globalThis.__devchat_submit_input;
    delete globalThis.__devchat_stdout;
    if (resolveInput) {
      resolveInput("");
      resolveInput = null;
    }
  };
}

import { submitPistonInput } from "./pistonRunner.js";

/** Call from UI when user presses Enter in the input bar */
export function submitProgramInput(value) {
  globalThis.__devchat_submit_input?.(value);
  submitPistonInput(value);
}

async function runPython(code, options = {}) {
  const { onInputRequest, onStdout } = options;
  const pyodide = await loadPyodide();
  const teardown = setupInputBridge({ onInputRequest, onStdout });

  const runner = `
import sys
from io import StringIO
import traceback
import builtins
from pyodide.ffi import run_sync
from js import __devchat_request_input

_stdout_buf = StringIO()

class _Out:
    def write(self, s):
        if not s:
            return
        _stdout_buf.write(s)
        try:
            from js import __devchat_stdout
            __devchat_stdout(s)
        except Exception:
            pass
    def flush(self):
        pass

_stderr_buf = StringIO()
_old_out, _old_err = sys.stdout, sys.stderr
sys.stdout, sys.stderr = _Out(), _stderr_buf
_orig_input = builtins.input

def _patched_input(prompt=""):
    if prompt:
        print(prompt, end="", flush=True)
    # run_sync awaits the Promise returned by calling the async JS function
    return run_sync(__devchat_request_input(str(prompt) if prompt else ""))

builtins.input = _patched_input
_code = ${JSON.stringify(code)}

try:
    exec(_code, {"__name__": "__main__"})
except Exception:
    traceback.print_exc(file=_stderr_buf)
finally:
    sys.stdout, sys.stderr = _old_out, _old_err
    builtins.input = _orig_input

import json
json.dumps({"stdout": _stdout_buf.getvalue(), "stderr": _stderr_buf.getvalue()})
`;

  try {
    const json = await pyodide.runPythonAsync(runner);
    const { stdout, stderr } = JSON.parse(json);

    if (stderr?.trim()) {
      return { ...okResult(stdout, stderr, "Finished with errors"), success: false };
    }
    return okResult(stdout, "", "Accepted");
  } finally {
    teardown();
  }
}

function runJavaScript(code, options = {}) {
  const { onInputRequest, onStdout } = options;
  const logs = [];
  const errors = [];
  let inputIdx = 0;
  const inputLines = [];

  const mockConsole = {
    log: (...args) => {
      const line = args.map((a) => String(a)).join(" ");
      logs.push(line);
      onStdout?.(line + "\n");
    },
    error: (...args) => errors.push(args.map((a) => String(a)).join(" ")),
    warn: (...args) => logs.push(args.map((a) => String(a)).join(" ")),
    info: (...args) => logs.push(args.map((a) => String(a)).join(" ")),
  };

  const readline = {
    question: (prompt, cb) => {
      onInputRequest?.(prompt || "");
      // JS sync readline not supported — use prompt via sync queue not possible
      const line = inputLines[inputIdx++] ?? "";
      if (typeof cb === "function") cb(line);
      return line;
    },
  };

  try {
    const wrapped = new Function("console", "readline", `"use strict";\n${code}`);
    wrapped(mockConsole, readline);
    const stdout = logs.join("\n");
    const stderr = errors.join("\n");
    return okResult(stdout, stderr);
  } catch (err) {
    return errResult(err.message || String(err));
  }
}

/**
 * @param {object} options
 * @param {(prompt: string) => void} options.onInputRequest - program is waiting for input
 * @param {(chunk: string) => void} options.onStdout - live stdout chunk
 */
export async function runInBrowser(code, language, options = {}) {
  const lang = normalizeLang(language);

  if (!code?.trim()) {
    throw new Error("Source code is empty");
  }

  if (lang === "python") {
    return runPython(code, options);
  }
  if (lang === "javascript") {
    return runJavaScript(code, options);
  }

  throw new Error(`Language "${language}" is not supported in-browser`);
}

export function getBrowserRuntimeLabel(language) {
  if (!isBrowserRunnable(language)) return null;
  const lang = normalizeLang(language);
  return lang === "python" ? "Python (Pyodide)" : "JavaScript (browser)";
}
