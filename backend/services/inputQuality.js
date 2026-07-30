/**
 * Heuristic check for nonsense / keyboard-mash input.
 * Used to skip web search and avoid repeating prior answers.
 */
export function isLikelyGibberish(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return true;

  const compact = t.replace(/\s+/g, "");
  if (compact.length < 4) return false;

  const uniqueChars = new Set(compact).size;

  // Long runs of the same few characters (e.g. "fdfdfdfd", "aaaaaa")
  if (compact.length >= 6 && uniqueChars <= 3) return true;

  // Short repeating pattern
  if (compact.length >= 6 && /^(.{1,4})\1+$/i.test(compact)) return true;

  // No vowels in a long token — unlikely to be English
  if (compact.length >= 6 && !/[aeiouy]/i.test(compact)) return true;

  // Long single token with no punctuation — not a real question/statement
  if (
    compact.length >= 8 &&
    !/\s/.test(t) &&
    !/[?.!,;:'"]/.test(t) &&
    !/\d/.test(t)
  ) {
    const hasDictionaryShape = /\b(the|what|how|why|is|are|can|do|please|help)\b/i.test(t);
    if (!hasDictionaryShape) return true;
  }

  return false;
}
