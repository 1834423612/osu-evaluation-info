import { gradeOutcome, normalizeReportedGrade } from "./final-grades.ts";
import type { PlanCourse } from "./model.ts";

export function termLabel(subject: string) {
  return /^(?:AU|SP|SU|AUTUMN|SPRING|SUMMER|FALL)$/.test(subject);
}

export function reportCourses(text: string) {
  return [
    ...text.matchAll(/\b([A-Z][A-Z&]{1,11})\s+(\d{4}(?:\.\d{1,2})?[A-Z]?)\b/g),
  ].filter((match) => !termLabel(match[1]));
}

export function gradeRequirement(text: string) {
  return /\b(?:minimum|min\.?|required|passing|at least|must earn|must have|with a)\s+(?:final\s+)?grade\b|\bgrade\b.*\b(?:required|minimum|or better|or higher|or above)\b/i.test(
    text,
  );
}

const termEnd =
  /\b(?:spring|summer|autumn|fall)(?:\s+Session\s*[12])?\s*['\u2019]?(?:\d{2}|20\d{2})\s*$/i;
const hoursEnd = /\b\d{1,2}(?:\.\d+)?\s*(?:h(?:ours?)?|credits?)\b\s*$/i;
const gradeEnd =
  /(?:\s|:)([A-Z]{1,3}(?:\s*[-+\u2212\u2013\u2010\u2011])?)(?:\s+\(?\d{1,2}(?:\.\d+)?(?:\s*(?:h(?:ours?)?|credits?))?)?\s*\)*$/i;

// Previous imports could have interpreted the entire transcript row as a
// requirement heading. Filtering the course objects alone cannot hide that text.
export function privateReportLabel(text = "") {
  if (
    /\b(?:grade|gpa|taken in|currently taking|transferred|registered for|planned for|withdrawn|dropped|failed)\b/i.test(
      text,
    )
  )
    return true;
  if (normalizeReportedGrade(text) || text === "F") return true;
  if (!reportCourses(text).length) return false;
  if (
    /\b(?:completed|in progress|registered|(?:spring|summer|autumn|fall)(?:\s+Session\s*[12])?\s*['\u2019]?(?:\d{2}|20\d{2}))\b/i.test(
      text,
    )
  )
    return true;
  const suffix = gradeEnd.exec(text);
  return !!(
    suffix &&
    (normalizeReportedGrade(suffix[1].replace(/\s/g, "")) ||
      suffix[1] === "F") &&
    (hoursEnd.test(text.slice(0, suffix.index)) ||
      /\s\d{1,2}(?:\.\d+)?$/.test(text.slice(0, suffix.index)) ||
      /[-+\u2212\u2013\u2010\u2011]/.test(suffix[1]))
  );
}

/** Only a dated observation, grade column or explicit result can supply a mark.
 * Numeric ranges, title suffixes, and minimums are not transcript evidence. */
export function reportGrade(
  text: string,
  status: PlanCourse["status"],
  column: string | undefined,
  dated: boolean,
  award: boolean,
) {
  if (
    status === "planned" ||
    status === "dropped" ||
    gradeRequirement(text) ||
    /\b(?:placeholder|unverified|denied|rejected|not (?:yet )?(?:completed?|taken|transferred|earned|awarded|approved|registered|passed)|no credit)\b/i.test(
      text,
    )
  )
    return;
  const suffix = gradeEnd.exec(text);
  const value = (column ?? suffix?.[1] ?? "").replace(/\s/g, "");
  const mark = value === "F" ? "F" : normalizeReportedGrade(value);
  if (!mark) return;
  const before = text.slice(0, suffix?.index);
  const labelled =
    /\bgrade\s*:?$/i.test(before) &&
    (dated || hoursEnd.test(before.replace(/\b(?:final\s+)?grade\s*:?$/i, "")));
  const datedResult =
    dated &&
    (hoursEnd.test(before) ||
      /\([A-Z0-9]{4}\)\s+\d{1,2}(?:\.\d+)?$/.test(before));
  const awardCode = /^(?:K[ABCDM]?|EM)$/.test(mark);
  const explicit =
    /\b(?:completed|withdrawn|failed)\s*:?$/i.test(before) ||
    termEnd.test(before);
  if (
    !(column && dated) &&
    !(suffix && (explicit || labelled || datedResult || (award && awardCode)))
  )
    return;
  // A sending institution's letter grade is not an OSU credit award.
  if (award && !awardCode) return;
  const outcome = mark === "F" ? "failed" : gradeOutcome(mark);
  if (
    (status === "in-progress" || /\b(?:pending|incomplete)\b/i.test(text)) &&
    outcome !== "pending"
  )
    return;
  if ((status === "withdrawn" || status === "failed") && outcome !== status)
    return;
  return mark;
}
