/**
 * Interactive Piston execution via WebSocket — supports stdin prompts (Java Scanner, etc.).
 */

import { formatStdoutForDisplay } from "./formatStdout.js";

let activeSession = null;

function looksLikeInputPrompt(text) {
  const line = String(text || "").trim();
  if (!line) return false;
  return (
    /[:?]\s*$/.test(line) ||
    /\b(enter|input|type|provide|please enter)\b/i.test(line)
  );
}

function extractPrompt(stdout) {
  const lines = stdout.split("\n");
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (line && looksLikeInputPrompt(line)) {
      return line;
    }
  }
  return "";
}

function formatResult({ displayLog, stdout, stderr, compileOutput, exitCode, exitStatus, runTime, memory }) {
  const compileFailed =
    !!compileOutput &&
    (compileOutput.toLowerCase().includes("error") ||
      compileOutput.toLowerCase().includes("cannot find symbol"));
  const runFailed = exitCode !== 0 || exitStatus === "RE" || exitStatus === "TO" || exitStatus === "SG";
  const success = !compileFailed && !runFailed;

  let description = "Accepted";
  if (exitStatus === "TO") description = "Time limit exceeded";
  else if (exitStatus === "RE" || stderr?.includes("Exception")) description = "Runtime error";
  else if (exitStatus === "SG") description = "Process terminated";
  else if (compileFailed) description = "Compilation error";
  else if (exitCode !== 0) description = "Exited with errors";

  return {
    stdout: formatStdoutForDisplay(displayLog || stdout),
    stderr,
    compileOutput,
    success,
    runtime: "piston",
    status: { id: exitCode, description: `${description} (Piston)` },
    time: runTime != null ? Number(runTime).toFixed(2) : null,
    memory,
  };
}

export function cancelPistonSession() {
  activeSession?.cancel();
  activeSession = null;
}

export function submitPistonInput(value) {
  activeSession?.submit(value);
}

/**
 * Run code on Piston with interactive stdin over WebSocket.
 */
export function runPistonInteractive(code, job, callbacks = {}) {
  cancelPistonSession();

  return new Promise((resolve, reject) => {
    const { onInputRequest, onStdout, onStderr } = callbacks;
    let stdout = "";
    let displayLog = "";
    let stderr = "";
    let compileOutput = "";
    let exitCode = 0;
    let exitStatus = null;
    let runTime = null;
    let memory = null;
    let waitingForInput = false;
    let finished = false;
    let promptTimer = null;

    const ws = new WebSocket(job.wsUrl);

    const finish = (err, result) => {
      if (finished) return;
      finished = true;
      clearTimeout(promptTimer);
      activeSession = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (err) reject(err);
      else resolve(result);
    };

    const schedulePromptCheck = () => {
      clearTimeout(promptTimer);
      promptTimer = setTimeout(() => {
        if (finished || waitingForInput) return;
        const prompt = extractPrompt(stdout);
        if (prompt) {
          waitingForInput = true;
          onInputRequest?.(prompt);
        }
      }, 80);
    };

    activeSession = {
      submit(value) {
        if (finished || ws.readyState !== WebSocket.OPEN) return;
        waitingForInput = false;
        const echo = `${value ?? ""}\n`;
        displayLog += echo;
        onStdout?.(echo);
        ws.send(
          JSON.stringify({
            type: "data",
            stream: "stdin",
            data: `${value ?? ""}\n`,
          })
        );
      },
      cancel() {
        finish(new Error("Execution cancelled"));
      },
    };

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: "init",
          language: job.language,
          version: job.version,
          files: [{ name: job.filename, content: code }],
          compile_timeout: job.compile_timeout,
          run_timeout: job.run_timeout,
        })
      );
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      switch (msg.type) {
        case "data":
          if (msg.stream === "stdout") {
            stdout += msg.data;
            displayLog += msg.data;
            onStdout?.(msg.data);
            schedulePromptCheck();
          } else if (msg.stream === "stderr") {
            stderr += msg.data;
            onStderr?.(msg.data);
          }
          break;
        case "stage":
          if (msg.stage === "compile" && msg.stdout) {
            compileOutput += msg.stdout;
          }
          break;
        case "exit":
          if (msg.stage === "run") {
            exitCode = msg.code ?? exitCode;
            exitStatus = msg.status ?? exitStatus;
            if (msg.wall_time != null) runTime = msg.wall_time / 1000;
            if (msg.memory != null) memory = msg.memory;
          }
          break;
        case "error":
          finish(new Error(msg.message || "Piston execution failed"));
          break;
        default:
          break;
      }
    };

    ws.onerror = () => {
      finish(new Error("Could not connect to Piston. Is the Docker container running on port 2000?"));
    };

    ws.onclose = () => {
      if (finished) return;
      finish(
        null,
        formatResult({
          displayLog,
          stdout,
          stderr,
          compileOutput,
          exitCode,
          exitStatus,
          runTime,
          memory,
        })
      );
    };
  });
}
