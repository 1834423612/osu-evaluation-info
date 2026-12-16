import type { RefProgram, TermOffering } from "./reference-model.ts";
import type { Predicate } from "./reference-optimizer.ts";

/** A review path in the catalog is not a permission. When several approved
 * electives fit, prefer one which does not depend on outside enrollment. */
export function restrictedToAnotherProgram(row: TermOffering, p: RefProgram) {
  const title = p.title.split(" - ")[0].toLowerCase().trim();
  const college = (p.college ?? "").toLowerCase();
  const code = p.code.split("-")[0].toLowerCase();
  const discipline =
    code === "chemeng"
      ? "cbe"
      : code === "cseng"
        ? "cse"
        : code === "cptrinf"
          ? "cis"
          : code === "eceng"
            ? "ece"
            : code;
  return row.rules.some((r) => {
    if (!/^prerequisite|^concurrent/.test(r.kind)) return false;
    const text = r.text.toLowerCase();
    const only =
      text.match(
        /\b(?:enroll(?:ed|ment) in|admission to|majoring in|open only to)\s+(?:the )?([^;:()]{1,145}?)(?:\s+(?:majors?|programs?|students?)\b|[.;(]|$)/,
      )?.[1] ??
      text.match(/\b([a-z]+-bs)\s+student/)?.[1] ??
      text.match(/\b(chemistry or biochemistry) major, or permission/)?.[1];
    if (
      !only ||
      /^(?:a |an |any |the |one of )?(?:major|college|undergrad|degree)/.test(
        only,
      )
    )
      return false;
    if (
      [title, discipline].some((s) => s && only.includes(s)) ||
      (title === "biochemistry" && only === "chemistry or biochemistry")
    )
      return false;
    if (
      college &&
      only
        .split(/, | or /)
        .some((s) => s.trim() === college || s === college + " college")
    )
      return false;
    return true;
  });
}

/** A consent-only activity is a poor first choice for a broad elective.
 * Keep it as an explicit option when the student actually needs it. */
export function individualConsent(row: TermOffering) {
  return row.rules.some(
    (r) =>
      r.kind === "prerequisite" &&
      (r.expression?.op === "permission" ||
        /^Prereq: (?:Permission|Consent) of (?:the )?(?:instructor|department)\.?$/i.test(
          r.text,
        )),
  );
}

export function specialExperience(row: TermOffering) {
  return (
    /\b(?:thesis|research distinction|student teaching|field placement|education abroad|study abroad|overseas|independent stud(?:y|ies)|internship|individual studies|practicum|capstone|honors|study tour|co-?op|dissertation|special topics|undergraduate research)\b/i.test(
      row.title,
    ) || / [2345](?:797|191|193|998|999)\b/.test(row.code)
  );
}

/** Compare the best viable alternative of an OR, never add up the cost of
 * every named alternative. This affects suggestions, not admission. */
export function missingSupport(
  pred: Predicate,
  used: ReadonlySet<string>,
): number {
  if (pred.op === "course") return used.has(pred.code) ? 0 : 1;
  if (pred.op === "review")
    return pred.reason === "permission" || pred.reason === "standing" ? 2 : 0;
  if (pred.op === "false") return 10;
  const values = pred.args.map((x) => missingSupport(x, used));
  return pred.op === "any"
    ? Math.min(10, ...values)
    : values.reduce((a, b) => a + b, 0);
}
