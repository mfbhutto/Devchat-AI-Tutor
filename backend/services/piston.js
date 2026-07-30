/**
 * Piston code execution — self-hosted Docker instance.
 * https://github.com/engineer-man/piston
 *
 * Default: http://localhost:2000
 * Start: docker run -d --name piston --privileged -p 2000:2000 ghcr.io/engineer-man/piston
 */

const PISTON_URL = (process.env.PISTON_URL || "http://localhost:2000").replace(/\/$/, "");

/** Markdown fence language → Piston language name */
export const LANGUAGE_ALIASES = {
  python: "python",
  py: "python",
  python3: "python",
  javascript: "javascript",
  js: "javascript",
  node: "javascript",
  typescript: "typescript",
  ts: "typescript",
  java: "java",
  c: "c",
  cpp: "c++",
  "c++": "c++",
  csharp: "csharp",
  cs: "csharp",
  go: "go",
  golang: "go",
  ruby: "ruby",
  rb: "ruby",
  rust: "rust",
  rs: "rust",
  php: "php",
  kotlin: "kotlin",
  swift: "swift",
  bash: "bash",
  sh: "bash",
  shell: "bash",
  r: "rscript",
  scala: "scala",
  lua: "lua",
  perl: "perl",
  dart: "dart",
  zig: "zig",
};

const PISTON_COMPILE_TIMEOUT_MS = Number(process.env.PISTON_COMPILE_TIMEOUT_MS) || 10000;
const PISTON_RUN_TIMEOUT_MS = Number(process.env.PISTON_RUN_TIMEOUT_MS) || 15000;
let runtimesCache = null;
let runtimesCacheAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

export function resolvePistonLanguage(language) {
  if (!language) return null;
  return LANGUAGE_ALIASES[String(language).toLowerCase().trim()] || null;
}

export function getKnownLanguages() {
  return [...new Set(Object.values(LANGUAGE_ALIASES))].sort();
}

async function pistonFetch(path, options = {}) {
  const res = await fetch(`${PISTON_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const message = data?.message || `Piston request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return data;
}

export async function fetchRuntimes(force = false) {
  const now = Date.now();
  if (!force && runtimesCache && now - runtimesCacheAt < CACHE_TTL_MS) {
    return runtimesCache;
  }

  const runtimes = await pistonFetch("/api/v2/runtimes");
  runtimesCache = runtimes;
  runtimesCacheAt = now;
  return runtimes;
}

export async function isPistonAvailable() {
  try {
    await fetchRuntimes();
    return true;
  } catch {
    return false;
  }
}

function findRuntime(runtimes, pistonLang) {
  return runtimes.find(
    (r) =>
      r.language === pistonLang ||
      r.aliases?.includes(pistonLang)
  );
}

function filenameForLanguage(pistonLang, sourceCode = "") {
  if (pistonLang === "java") {
    const match =
      sourceCode.match(/public\s+class\s+(\w+)/) ||
      sourceCode.match(/\bclass\s+(\w+)/);
    return match ? `${match[1]}.java` : "Main.java";
  }

  if (pistonLang === "csharp") {
    const match = sourceCode.match(/\bclass\s+(\w+)/);
    return match ? `${match[1]}.cs` : "Main.cs";
  }

  const ext = {
    python: "main.py",
    javascript: "main.js",
    typescript: "main.ts",
    java: "Main.java",
    c: "main.c",
    "c++": "main.cpp",
    csharp: "Main.cs",
    go: "main.go",
    ruby: "main.rb",
    rust: "main.rs",
    php: "main.php",
    kotlin: "Main.kt",
    swift: "main.swift",
    bash: "main.sh",
  };
  return ext[pistonLang] || "main.txt";
}

function getPistonWsUrl() {
  if (PISTON_URL.startsWith("https://")) {
    return `${PISTON_URL.replace(/^https/, "wss")}/api/v2/connect`;
  }
  return `${PISTON_URL.replace(/^http/, "ws")}/api/v2/connect`;
}

export async function prepareExecuteJob(language, sourceCode = "") {
  const pistonLang = resolvePistonLanguage(language);
  if (!pistonLang) {
    const err = new Error(`Unsupported language: ${language}`);
    err.status = 400;
    throw err;
  }

  const runtimes = await fetchRuntimes();
  const runtime = findRuntime(runtimes, pistonLang);

  if (!runtime) {
    const err = new Error(
      `Piston does not have "${pistonLang}" installed. From the project: cd .piston-cli/cli && node index.js -u http://127.0.0.1:2000 ppman install ${pistonLang}`
    );
    err.status = 400;
    throw err;
  }

  return {
    language: runtime.language,
    version: runtime.version,
    wsUrl: getPistonWsUrl(),
    compile_timeout: PISTON_COMPILE_TIMEOUT_MS,
    run_timeout: PISTON_RUN_TIMEOUT_MS,
    filename: filenameForLanguage(runtime.language, sourceCode),
  };
}

function formatStage(stage) {
  if (!stage) return "";
  const parts = [];
  if (stage.stdout) parts.push(stage.stdout);
  if (stage.stderr) parts.push(stage.stderr);
  if (stage.message) parts.push(stage.message);
  return parts.join("\n").trim();
}

/**
 * Execute code via local Piston instance.
 */
export async function executeCode({ sourceCode, language, stdin = "" }) {
  const job = await prepareExecuteJob(language, sourceCode);

  const payload = {
    language: job.language,
    version: job.version,
    files: [{ name: job.filename, content: sourceCode }],
    stdin: stdin || "",
    compile_timeout: job.compile_timeout,
    run_timeout: job.run_timeout,
  };

  const result = await pistonFetch("/api/v2/execute", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const compileOut = formatStage(result.compile);
  const stdout = result.run?.stdout || "";
  const stderr = result.run?.stderr || "";
  const runCode = result.run?.code;
  const runStatus = result.run?.status;

  const compileFailed = result.compile && result.compile.code !== 0;
  const runFailed = runCode !== 0 || !!runStatus;
  const success = !compileFailed && !runFailed;

  let description = "Accepted";
  if (runStatus === "TO") description = "Time limit exceeded";
  else if (runStatus === "RE") description = "Runtime error";
  else if (runStatus === "SG") description = "Process terminated";
  else if (compileOut && runCode !== 0) description = "Compilation error";
  else if (runCode !== 0) description = "Exited with errors";

  return {
    stdout,
    stderr,
    compileOutput: compileOut,
    success,
    runtime: "piston",
    status: { id: runCode, description: `${description} (Piston)` },
    time: result.run?.wall_time != null ? (result.run.wall_time / 1000).toFixed(2) : null,
    memory: result.run?.memory,
  };
}
