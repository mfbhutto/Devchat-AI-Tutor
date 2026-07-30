/**
 * Format raw program stdout for display — Java/C often use print() without \n,
 * so prompts and results get glued together on one line.
 */
export function formatStdoutForDisplay(raw, stdin = "") {
  if (!raw) return raw;

  let s = mergeStdinIntoStdout(raw, stdin);

  // Break only when prompts are directly adjacent (no user input between)
  s = s.replace(/(Enter[^:\n]+:)(?=Enter\s)/gi, "$1\n");

  // Break before result lines only when nothing was typed on the prompt line
  s = s.replace(
    /(Enter[^:\n]+:)(\s*)(?=The\s|Sum\s|Result|Output:|Answer:|Total\s)/gi,
    (match, prompt, space) => (space && /\S/.test(space) ? match : `${prompt}\n`)
  );

  // Break when a prompt line has no user input before a result sentence
  s = s.replace(/(:)(\s+)(?=The\s+\w)/g, (match, colon, space) =>
    /\S/.test(space) ? match : `${colon}\n`
  );

  return s.trimEnd();
}

/** Insert prefilled stdin values next to their prompts for batch runs */
export function mergeStdinIntoStdout(stdout, stdin) {
  if (!stdin?.trim()) return stdout;

  const inputs = stdin.split("\n");
  let inputIdx = 0;

  return stdout.replace(/(Enter[^:\n]+:)(\s*)/gi, (match, prompt, space) => {
    if (inputIdx >= inputs.length) {
      return space && /\S/.test(space) ? match : `${prompt}\n`;
    }
    const value = inputs[inputIdx++];
    if (!value && value !== "0") {
      return space && /\S/.test(space) ? match : `${prompt}\n`;
    }
    return `${prompt} ${value}\n`;
  });
}
