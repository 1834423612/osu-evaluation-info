import vocabulary from "../../../data/planning/subjects.json" with { type: "json" };
import type { RefTree } from "./reference-model.ts";
import { subjectLabels } from "./subject-labels.ts";

const aliases: Record<string, string[]> = {
  ACCTMIS: ["会计", "会计学", "信息系统", "MIS", "Information Systems"],
  BUSOBA: ["商分", "商业分析", "Business Analytics", "Operations"],
  BUSADM: ["商科", "Business"],
  BUSFIN: ["金融", "Finance"],
  BUSML: ["营销", "Marketing", "Logistics"],
  CSE: ["计算机", "编程", "CS", "Computer Science", "Programming"],
  COMM: ["传媒", "传播"],
  STAT: ["统计"],
  PSYCH: ["心理"],
  ECON: ["经济"],
  ENGLISH: ["英文", "写作"],
  HISTORY: ["历史"],
  PHYSICS: ["物理"],
  BIOLOGY: ["生物"],
  KNSFHP: ["体育", "健身"],
  GENED: ["通识", "GE"],
};

const fold = (s: string) =>
  s.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
const subjects = vocabulary.subjects.map(({ code, title }) => ({
  code,
  title,
  terms: [code, title, subjectLabels[code], ...(aliases[code] ?? [])]
    .filter(Boolean)
    .map(fold),
}));
const byCode = new Map(subjects.map((s) => [s.code, s]));
const byName = new Map(
  subjects.flatMap(({ code, terms }) => terms.map((t) => [t, code] as const)),
);
export function subjectName(code: string, locale: "en" | "zh") {
  const entry = byCode.get(code);
  return entry && locale === "zh"
    ? (subjectLabels[code] ?? entry.title)
    : (entry?.title ?? code);
}

const course = /^([A-Z][A-Z&]{1,11}) (\d{4}(?:\.\d{1,2})?[A-Z]?)$/;
export function studyCourses(tree?: Pick<RefTree, "nodes">) {
  return [
    ...new Set(
      tree?.nodes.flatMap((n) => n.options.filter((code) => course.test(code))),
    ),
  ];
}

export function suggestedSubjects(courses: string[], interests: boolean) {
  const count = new Map<string, number>();
  for (const code of courses) {
    const subject = code.split(" ")[0];
    if (byCode.has(subject)) count.set(subject, (count.get(subject) ?? 0) + 1);
  }
  const major = [...count]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([code]) => code);
  const common = interests
    ? ["PSYCH", "COMM", "ART", "ECON", "MUSIC", "HISTORY"]
    : ["MATH", "STAT", "CHEM", "ENGLISH", "PHYSICS", "HISTORY"];
  return [
    ...new Set([...common.slice(0, 2), ...major, ...common.slice(2)]),
  ].slice(0, 6);
}

// Search stays on-device. Only exact names and codes may be committed automatically.
export function preferenceOptions(
  raw: string,
  courses: string[],
  subjectsOnly: boolean,
) {
  const query = fold(raw);
  if (query.length > 128) return [];
  // A degree tree can reference codes outside the current catalog snapshot.
  // Include those codes without inventing a title or an offering.
  const extra = new Set<string>();
  for (const value of courses) {
    const code = course.exec(value)?.[1];
    if (code && !byCode.has(code)) extra.add(code);
  }
  if (!query) return [...byCode.keys(), ...extra].sort();
  const number = query.match(/\d[\d.]*[A-Z]?$/)?.[0] ?? "";
  if (number && subjectsOnly) return [];
  const department = query.slice(0, query.length - number.length).trim();
  const candidates = [
    ...subjects,
    ...[...extra].map((code) => ({ code, terms: [code] })),
  ];
  const matches = candidates
    .map(({ code, terms }) => {
      const rank =
        code === department
          ? 0
          : terms.includes(department)
            ? 1
            : terms.some((t) => t.startsWith(department))
              ? 2
              : terms.some((t) => t.includes(department))
                ? 3
                : 4;
      return { code, rank };
    })
    .filter((s) => s.rank < 4)
    .sort((a, b) => a.rank - b.rank || a.code.localeCompare(b.code))
    .map((s) => s.code);
  if (subjectsOnly) return matches;
  if (number) {
    const relevant = new Set(matches);
    return courses.filter((code) => {
      const [subject, id] = code.split(" ");
      return (!department || relevant.has(subject)) && id?.startsWith(number);
    });
  }
  // Keep broad name searches focused on subjects. An exact department or
  // a course number also surfaces the major's complete matching course list.
  const exact =
    byCode.has(department) || extra.has(department)
      ? department
      : byName.get(department);
  if (exact && matches[0] === exact) {
    const direct = courses.filter((code) => code.startsWith(exact + " "));
    return [exact, ...direct, ...matches.slice(1)];
  }
  return matches;
}

// Some catalog titles contain commas. Keep an exact title together before
// treating commas as separators in a pasted list.
const compoundNames = [...byName]
  .filter(([name]) => /[,、]/.test(name))
  .map(([name, code]) => ({ words: name.split(/[,、]/).map(fold), code }))
  .sort((a, b) => b.words.length - a.words.length);
export function paceParts(value: string) {
  const parts = value
    .normalize("NFKC")
    .split(/[,、;\r\n]+/)
    .map(fold);
  if (parts.length < 2) return parts;
  const tokens: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const name = compoundNames.find(({ words }) =>
      words.every((word, index) => parts[i + index] === word),
    );
    tokens.push(name?.code ?? parts[i]);
    if (name) i += name.words.length - 1;
  }
  return tokens;
}

export function paceCodes(value: string, subjectsOnly: boolean) {
  if (typeof value !== "string" || value.length > 2048) return "long";
  const result = new Set<string>();
  for (const token of paceParts(value)) {
    if (!token) continue;
    const match = /^([^\d]+?)(?:\s*(\d{4}(?:\.\d{1,2})?[A-Z]?))?$/.exec(token);
    if (!match || (subjectsOnly && match[2])) return "invalid";
    // Retain manually entered historical codes absent from this catalog snapshot.
    const name = match[1].trim();
    const subject = byCode.has(name) ? name : (byName.get(name) ?? name);
    if (!/^[A-Z][A-Z&]{1,11}$/.test(subject)) return "invalid";
    result.add(match[2] ? subject + " " + match[2] : subject);
    if (result.size > 40) return "many";
  }
  return [...result];
}
