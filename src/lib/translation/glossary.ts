import type { TranslationTarget } from "./service.ts";

export type AcademicTerm = { en: string; zh: string; note?: string };
export type AcademicGlossary = {
  revision: number;
  version: string;
  entries: AcademicTerm[];
};
export const MAX_GLOSSARY_BYTES = 32 * 1024;
export const GLOSSARY_FORMAT = "academic-v1";
export const DEFAULT_ACADEMIC_GLOSSARY: AcademicGlossary = {
  revision: 0,
  version: `${GLOSSARY_FORMAT}:0`,
  entries: [
    {
      en: "extra credit",
      zh: "额外加分",
      note: "Optional bonus toward a course grade; not additional degree credits.",
    },
    {
      en: "credit hours",
      zh: "学分",
      note: "Academic credit for a course, not bonus points.",
    },
    {
      en: "office hours",
      zh: "答疑时间",
      note: "Scheduled time when an instructor or teaching assistant meets students.",
    },
    { en: "recitation", zh: "习题讨论课" },
    { en: "prerequisite", zh: "先修要求" },
    { en: "prerequisites", zh: "先修要求" },
    { en: "corequisite", zh: "同修要求" },
    { en: "waitlist", zh: "候补名单" },
    { en: "grading curve", zh: "成绩分布调整" },
    { en: "curved grading", zh: "按成绩分布调整评分" },
    { en: "open book", zh: "开卷" },
    { en: "take-home exam", zh: "课外完成的考试" },
    { en: "drop deadline", zh: "退课截止日期" },
    {
      en: "withdrawal",
      zh: "退课",
      note: "In course registration context; retain a different meaning when the source requires it.",
    },
    { en: "pass/fail", zh: "通过／不通过" },
    { en: "teaching assistant", zh: "助教" },
    { en: "general education", zh: "通识教育" },
    { en: "syllabus", zh: "课程大纲" },
    { en: "syllabi", zh: "课程大纲" },
    { en: "midterm", zh: "期中考试" },
    { en: "final exam", zh: "期末考试" },
    { en: "attendance", zh: "出勤" },
    { en: "participation", zh: "课堂参与" },
    { en: "rubric", zh: "评分标准" },
    { en: "assignment", zh: "作业" },
    { en: "lecture", zh: "讲授课" },
    { en: "lab", zh: "实验课" },
  ],
};

/** Operator input is data: bounded single-line terms and notes cannot close prompt sections. */
export function validateGlossaryEntries(value: unknown): AcademicTerm[] {
  if (!Array.isArray(value) || !value.length || value.length > 128)
    throw Error("Invalid academic glossary: provide 1–128 terms.");
  const seen = new Set<string>();
  const entries = value.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      throw Error("Invalid academic glossary entry.");
    const { en, zh, note } = entry;
    if (
      typeof en !== "string" ||
      typeof zh !== "string" ||
      !en.trim() ||
      !zh.trim() ||
      en.length > 80 ||
      zh.length > 80 ||
      (note !== undefined && (typeof note !== "string" || note.length > 240)) ||
      [en, zh, note ?? ""].some((text) =>
        /[<>\u0000-\u001f\u007f]/u.test(text),
      ) ||
      Object.keys(entry).some((key) => !["en", "zh", "note"].includes(key))
    )
      throw Error("Invalid academic glossary term or note.");
    const key = en.trim().toLocaleLowerCase("en");
    if (seen.has(key))
      throw Error("Invalid academic glossary: duplicate English term.");
    seen.add(key);
    return {
      en: en.trim(),
      zh: zh.trim(),
      ...(note?.trim() ? { note: note.trim() } : {}),
    };
  });
  if (
    new TextEncoder().encode(JSON.stringify(entries)).length >
    MAX_GLOSSARY_BYTES
  )
    throw Error("Invalid academic glossary: content exceeds the byte budget.");
  return entries;
}

/** Public snapshots carry the same monotonic revision used by inference and caches. */
export function parseAcademicGlossary(value: unknown): AcademicGlossary | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { revision, version, entries } = value as AcademicGlossary;
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    version !== `${GLOSSARY_FORMAT}:${revision}`
  )
    return null;
  try {
    return { revision, version, entries: validateGlossaryEntries(entries) };
  } catch {
    return null;
  }
}

/** Match source terms, rather than sending the complete terminology dictionary to a model. */
export function glossaryTermsForText(
  text: string,
  target: TranslationTarget,
  glossary: AcademicGlossary = DEFAULT_ACADEMIC_GLOSSARY,
) {
  const sources = new Set<string>();
  return glossary.entries
    .filter((entry) => {
      const source = target === "zh-CN" ? entry.en : entry.zh;
      if (target === "en") return text.includes(source);
      const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(
        `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
        "iu",
      ).test(text);
    })
    .sort((a, b) =>
      target === "zh-CN"
        ? b.en.length - a.en.length
        : b.zh.length - a.zh.length,
    )
    .filter((entry) => {
      const source =
        target === "zh-CN" ? entry.en.toLocaleLowerCase("en") : entry.zh;
      if (sources.has(source)) return false;
      sources.add(source);
      return true;
    })
    .slice(0, 16)
    .map((entry) => ({
      source: target === "zh-CN" ? entry.en : entry.zh,
      target: target === "zh-CN" ? entry.zh : entry.en,
      ...(entry.note ? { note: entry.note } : {}),
    }));
}

/** Escape markup delimiters even inside quoted JSON; user text remains an inert source value. */
export function promptData(value: unknown) {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e");
}
