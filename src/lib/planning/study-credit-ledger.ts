import { academicRows, academicStatus } from "./academic-evidence.ts";
import { degreeCreditKey } from "./degree-overlap.ts";
import { recordedHours } from "./reference-profile.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { scale } from "./reference-optimizer.ts";
import { studyTerms, type StudyDocument } from "./study-export.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";

export function creditUnits(value: number) {
  const n = Math.round(value * scale);
  if (value < 0 || !Number.isSafeInteger(n) || n / scale !== value)
    throw Error("invalid_credit");
  return n;
}

// Term workload includes every attempt. Only an independently identified,
// previously uncounted course can add to the conditional credit projection.
export function buildCreditLedger(
  input: StudyInput,
  preview: StudyPlan,
  rows: StudyDocument["terms"] = studyTerms(input, preview, "en"),
) {
  const earned = recordedHours(input.plan, input.options.start);
  const prior = input.options.priorCredits ?? earned;
  const seen = new Set<string>();
  const matches = new Set(
    [...preview.matched, ...preview.matches].map((m) => m.code),
  );
  const linked = new Set(preview.degree?.flatMap((r) => r.codes));
  const picks = new Map(preview.picks.map((p) => [p.code, p]));
  const occurrences: {
    term: string;
    code: string;
    campus: string;
    position: number;
    hours: number | null;
    requirements: string[];
  }[] = [];
  let missing = 0;
  for (const { course, semester, term } of academicRows(input.plan)) {
    if (academicStatus(course, semester) !== "completed") continue;
    if (course.credits !== null) creditUnits(course.credits);
    // Completed work inside the window is counted by the same term rows
    // as the preview. Do not flag an unknown attempt twice.
    if (
      !term ||
      term === "credit" ||
      term === "unassigned" ||
      semesterCatalogCode(term) < input.options.start
    ) {
      if (course.credits === null) missing++;
      seen.add(degreeCreditKey(course.subject + " " + course.number));
    }
  }
  let fresh = 0,
    unmatched = 0,
    optional = 0,
    required = 0;
  const terms = rows.map((row) => {
    let known = 0,
      estimated = 0,
      unknown = 0;
    const reserved = creditUnits(row.reservedHours);
    for (const [position, c] of row.courses.entries()) {
      if (c.source === "practicum") continue;
      const hours = c.credits ?? c.estimatedHours;
      const pick = picks.get(c.code);
      const requirements = [
        ...new Set(
          [...preview.matched, ...preview.matches, ...(pick ? [pick] : [])]
            .filter((m) => m.code === c.code)
            .map((m) => m.path),
        ),
      ];
      occurrences.push({
        term: row.term,
        code: c.code,
        campus: c.campus,
        position,
        hours,
        requirements,
      });
      if (hours == null) {
        unknown++;
        continue;
      }
      const n = creditUnits(hours);
      if (c.credits === null) estimated += n;
      else known += n;
      const key = degreeCreditKey(c.code);
      if (seen.has(key)) continue;
      seen.add(key);
      fresh += n;
      if (pick?.path.startsWith("degree/elective/")) optional += n;
      else if (!pick && !linked.has(c.code) && !matches.has(c.code))
        unmatched += n;
      else required += n;
    }
    if (row.blocked && !unknown) unknown++;
    return {
      term: row.term,
      known: known / scale,
      estimated: estimated / scale,
      reserved: reserved / scale,
      unknown,
    };
  });
  const sum = (field: "known" | "estimated" | "reserved") =>
    terms.reduce((s, r) => s + creditUnits(r[field]), 0) / scale;
  const unknown = terms.reduce((s, r) => s + r.unknown, missing);
  const carry = preview.budget?.carry ?? 0;
  // Never turn an incomplete ledger into a verified total. The same
  // deduplicated arithmetic can still explain the part we could price.
  const subtotal = (creditUnits(prior) + creditUnits(carry) + fresh) / scale;
  const projected = unknown ? null : subtotal;
  return {
    earned,
    carry,
    known: sum("known"),
    estimated: sum("estimated"),
    reserved: sum("reserved"),
    terms,
    unknown,
    unverifiedPrior:
      Math.max(0, creditUnits(prior) - creditUnits(earned)) / scale,
    subtotal,
    projected,
    optional: optional / scale,
    required: required / scale,
    unmatched: unmatched / scale,
    occurrences,
  };
}
export type CreditLedger = ReturnType<typeof buildCreditLedger>;
