/** Only interpret provider line endings in display prose. Keep quoted code and paths literal. */
export function translationDisplayText(value: string, source?: string) {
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
  const copiedPaths = source
    ?.match(/\b[A-Za-z]:\\[^\s`"'<>|]+/gu)
    ?.map((path) => path.replace(/[.,!?;:，。！？；：)）”]+$/u, ""))
    .sort((a, b) => b.length - a.length);
  const lineBreak = (token: string) =>
    token === "\\n" || token === "\\r\\n" ? "\n" : token;
  return text.replace(
    /(`+)[\s\S]*?\1|(\b[A-Za-z]:\\[^\s`]*)|\\\\[\w.-]+\\[^\s`]*|\\\\|\\r\\n|\\n/gu,
    (token, _code, drivePath: string | undefined, offset: number) => {
      if (!drivePath || !/^[A-Za-z]:\\(?:r\\n|n)/u.test(drivePath))
        return lineBreak(token);

      // "Option A:\\nDetails" and a drive path can have identical spelling.
      // Translations retain source paths even when adjacent punctuation changes.
      const copied = copiedPaths?.find((path) => drivePath.startsWith(path));
      if (copied)
        return (
          copied +
          drivePath.slice(copied.length).replace(/\\\\|\\r\\n|\\n/gu, lineBreak)
        );

      // Standalone values without source context can still be ordinary file paths.
      const next = drivePath.slice(2).replace(/^\\(?:r\\n|n)/u, "");
      if (source === undefined && (offset === 0 || /\\|\.\w+$/u.test(next)))
        return drivePath;
      return drivePath.replace(/\\\\|\\r\\n|\\n/gu, lineBreak);
    },
  );
}
