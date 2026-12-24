/** Only call at an identified academic title boundary, never on profile or notes. */
export function academicTitle(value: string): string | undefined {
  const title = value
    .normalize("NFKC")
    .replace(/[\uE000-\uF8FF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (
    !title ||
    title.length > 400 ||
    /@|https?:|(?:[a-z0-9-]+\.)+(?:edu|com|org)\/|\b\d{7,}\b|student\s*(?:id|name|username|number)|\b(?:phone|email|address|notes?|activities|birthdate|dob|name)\s*[:=]|\b(?:\d{3}[-. ]){2}\d{4}\b|score\s*[-:=]\s*\d|transferred from|[A-Za-z]{2,}\.\d{1,6}\b|advisor|prepared\s+(?:by|for)|printed\s+by/i.test(
      title,
    )
  )
    return undefined;
  return title;
}
