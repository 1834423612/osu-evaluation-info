import type { Locale } from "../i18n.ts";

export type CommentLanguage = Locale | "other";

// Course identifiers, URLs and grading shorthand are not language evidence.
function prose(value: string) {
  return value
    .normalize("NFKC")
    .replace(
      /(?:https?:\/\/|www\.)[^\s，。！？]+|[\w.+%-]+@[\w.-]+\.\w+/giu,
      " ",
    )
    .replace(/\b[a-z]{2,10}\s*[- ]?\d{3,5}(?:\.\d+)?[a-z]?\b/giu, " ")
    .replace(
      /\b(?:OSU|RMP|SEI|SSLE|GPA|TA|TAs|GE|GEs|CSE|ACCTMIS|STEM|AI|CS|HW|PPT|PDF|[A-F][+-]?)\b/giu,
      " ",
    )
    .trim();
}

/** Prefer the dominant prose, counting an English word roughly like two Han characters. */
export function commentLanguage(value: string): CommentLanguage | null {
  const content = prose(value);
  const han = content.match(/\p{Script=Han}/gu)?.length ?? 0;
  const latin = content.match(/\p{Script=Latin}+/gu) ?? [];
  const other =
    content.replace(/[\p{Script=Han}\p{Script=Latin}]/gu, "").match(/\p{L}/gu)
      ?.length ?? 0;
  if (
    other &&
    (other >= latin.length * 2 ||
      /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(content))
  )
    return "other";
  if (han && han >= latin.length * 2) return "zh";
  if (!latin.length) return han ? "zh" : null;
  if (
    /^(?:muy|bueno|buena|excelente|gracias|merci|bien|superbe|danke|gut|ottimo|ótimo)$/iu.test(
      content.replace(/\p{P}/gu, ""),
    ) ||
    /\b(?:muy|profesor|clase|curso|explica|très|cours|professeur|sehr|lehrer|molto|aula|professore)\b/iu.test(
      content,
    )
  )
    return "other";
  return "en";
}

type Detector = {
  detect(
    input: string,
  ): Promise<{ detectedLanguage: string; confidence: number }[]>;
};
type DetectorFactory = {
  availability(): Promise<string>;
  create(): Promise<Detector>;
};
let ready: Promise<Detector | null> | undefined;

/** Only use a detector already installed locally. Never request a model download. */
export async function refineCommentLanguage(
  value: string,
): Promise<CommentLanguage | null> {
  const factory = (globalThis as { LanguageDetector?: DetectorFactory })
    .LanguageDetector;
  const content = prose(value);
  if (
    !factory ||
    content.length < 10 ||
    !/\p{Script=Latin}/u.test(content) ||
    /\p{Script=Han}/u.test(content)
  )
    return null;
  try {
    ready ??= factory
      .availability()
      .then((state) => (state === "available" ? factory.create() : null));
    const detector = await ready;
    const prediction = (await detector?.detect(content))?.[0];
    if (
      !prediction ||
      prediction.confidence < 0.8 ||
      prediction.detectedLanguage === "und"
    )
      return null;
    const code = prediction.detectedLanguage.split("-")[0];
    return code === "en" || code === "zh" ? code : "other";
  } catch {
    return null;
  }
}
