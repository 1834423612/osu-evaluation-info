/** Only interpret provider line endings in display prose. Keep quoted code and paths literal. */
export function translationDisplayText(value: string) {
  const text = value.replace(/\r\n?/g, "\n");
  if (!text.includes("\\n")) return text;

  if (/^\s*(?:\{|\[)/u.test(text)) {
    try {
      JSON.parse(text);
      return text;
    } catch {
      // A prose paragraph can also start with a bracket.
    }
  }
  return text.replace(
    /(`+)[\s\S]*?\1|(?:\b[A-Za-z]:\\|\\\\[\w.-]+\\)[^\s`]*|\\\\|\\r\\n|\\n/gu,
    (token) => (token === "\\n" || token === "\\r\\n" ? "\n" : token),
  );
}
