import { isBrowserRunnable } from "./inBrowserRunner.js";

/** Languages routed to Piston (Docker) — aliases from markdown fences */
const PISTON_ALIASES = new Set([
  "python", "py", "python3",
  "javascript", "js", "node",
  "typescript", "ts",
  "java", "c", "cpp", "c++",
  "csharp", "cs",
  "go", "golang",
  "ruby", "rb",
  "rust", "rs",
  "php", "kotlin", "swift",
  "bash", "sh", "shell",
  "r", "scala", "lua", "perl", "dart", "zig",
]);

export function isPistonRunnable(language) {
  if (!language) return false;
  return PISTON_ALIASES.has(String(language).toLowerCase().trim());
}

export function isRunnableLanguage(language) {
  return isBrowserRunnable(language) || isPistonRunnable(language);
}

/** Python/JS use in-browser Pyodide; everything else uses Piston */
export function usesBrowserRunner(language) {
  return isBrowserRunnable(language);
}

export function getRunnerLabel(language) {
  if (isBrowserRunnable(language)) {
    const lang = String(language).toLowerCase();
    return lang === "py" || lang === "python" || lang === "python3"
      ? "Python · browser"
      : "JavaScript · browser";
  }
  if (isPistonRunnable(language)) {
    return "Piston · Docker";
  }
  return null;
}
