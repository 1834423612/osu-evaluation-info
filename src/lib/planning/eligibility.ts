import type { Plan } from "./model.ts";
import {
  prerequisiteText,
  prerequisiteReferences,
  matchesPrerequisite,
} from "./course-catalog.ts";
import { termOrder } from "./schedule.ts";
import { academicRows } from "./academic-evidence.ts";
import { effectiveGrade, meetsMinimum } from "./final-grades.ts";

export type Eligibility = "eligible" | "conditional" | "blocked" | "unknown";
const creditThreshold =
  /\b(?:at least|minimum(?: of)?|completion of|completed|earned|with|having)\s+\d+(?:\.\d+)?\+?\s*(?:semester\s+|quarter\s+)?(?:credits?|hours?|hrs?)\b|\b\d+(?:\.\d+)?\+?\s+(?:credits?|credit hours?|semester hours?|quarter hours?|hrs?)\s+(?:earned|completed|required|minimum)\b/i;
const enrollmentRestriction =
  /\b(?:open only to|only open to|restricted to|enrollment (?:is )?(?:limited|restricted) to|(?:sophomore|junior|senior|graduate) standing)\b/i;
const concurrent = /\b(?:co[ -]?req(?:uisite)?s?|concur(?:rent(?:ly)?)?)\b/i;

// Registration restrictions also appear outside the formal prerequisite block.
// Keep descriptive words such as "programming" and "concurrency" out of this test.
export function hasRegistrationRestriction(description: string) {
  return (
    /\b(?:not open|permission|consent|approval required|pre[ -]?req(?:uisite)?s?|placement (?:level|test|exam))\b/i.test(
      description,
    ) ||
    enrollmentRestriction.test(description) ||
    creditThreshold.test(description) ||
    concurrent.test(description)
  );
}

// A course code is evidence of attendance only. Grade thresholds may omit
// the word "grade", and the "or" in "C- or better" is not a course choice.
function requiresOtherEvidence(text: string) {
  return (
    enrollmentRestriction.test(text) ||
    /\b\d+(?:\.\d+)?\+?\s*(?:(?:semester|quarter)\s+)?(?:credits?|hrs?|hours?)\b/i.test(
      text,
    ) ||
    /\b(?:grades?|permission|consent|approval|standing|GPA|majors?|concur(?:rent)?|corequisites?|enroll(?:ed|ment)|admission|admitted|acceptance|accepted|programs?)\b/i.test(
      text,
    ) ||
    /\b[A-DF][+−–-]?\s+or\s+(?:better|higher|above)\b/i.test(text) ||
    /\b(?:minimum of|with)\s+(?:an?\s+)?[A-DF][+−–-]?(?=[.,;)]|$)/i.test(text)
  );
}
/** Only evidence before the target term can satisfy a prerequisite. */
export function courseEligibility(
  plan: Plan,
  target: string,
  description: string | undefined,
  subject: string,
  subjects: { code: string; title: string }[],
  observations = academicRows(plan),
): Eligibility {
  if (!description?.trim()) return "unknown";
  const excluded = description.match(
    /Not open to students with credit for ([^.]+(?:\.\d+[^.]*)?)/i,
  )?.[1];
  if (
    excluded &&
    prerequisiteReferences(excluded, subject, subjects).some((reference) =>
      observations.some(
        ({ course }) =>
          course.subject === reference.subject &&
          course.number === reference.number &&
          ["completed", "in-progress"].includes(course.status) &&
          course.evidenceRole !== "option",
      ),
    )
  )
    return "blocked";
  const text = prerequisiteText(description);
  if (!text)
    return hasRegistrationRestriction(description) ? "unknown" : "eligible";
  // A concurrent course may be taken in the target term. Never treat it as
  // required prior attendance or assume that its registration is confirmed.
  const [prior, corequisite] = text.split(
    /\b(?:co[ -]?req(?:uisite)?s?\s*[:.]|concurrent enrollment in\b)/i,
    2,
  );
  const clause = prior.split(/\b(?:not open|repeatability)\b/i)[0];
  const outside =
    corequisite !== undefined ||
    hasRegistrationRestriction(description.slice(0, description.indexOf(text)));
  const extra = outside || requiresOtherEvidence(clause);
  const references = prerequisiteReferences(clause, subject, subjects);
  if (!references.length)
    return !extra && /\b(?:none|no prerequisites)\b/i.test(clause)
      ? "eligible"
      : "unknown";
  // Only bind a grade when it belongs unambiguously to this one course.
  // Mixed alternatives, consent, placement, etc. retain the review path.
  if (!outside && references.length === 1) {
    const reference = references[0];
    const normalized = clause.replace(/[−–‐‑]/g, "-").trim();
    const after =
      /^prereq(?:uisite)?s?\s*[:.]\s*(?:([a-z&]+)\s+)?\d{4}(?:\.\d{1,2})?[a-z]?\s+with\s+(?:a\s+)?(?:minimum\s+)?(?:grade\s+of\s+)?([a-d][+-]?)\s*(?:or\s+(?:better|higher|above))?\.?$/i.exec(
        normalized,
      );
    const before =
      /^prereq(?:uisite)?s?\s*[:.]\s*(?:a\s+)?(?:minimum\s+)?grade\s+of\s+([a-d][+-]?)(?:\s+or\s+(?:better|higher|above))?\s+in\s+(?:([a-z&]+)\s+)?\d{4}(?:\.\d{1,2})?[a-z]?\.?$/i.exec(
        normalized,
      );
    const floor = after?.[2] ?? before?.[1];
    if (floor) {
      // Navigation tolerates unknown prefixes by defaulting to the host
      // subject. That fallback cannot establish an academic requirement.
      const prefix = after?.[1] ?? before?.[2];
      if (prefix && prefix.toUpperCase() !== reference.subject)
        return "unknown";
      const grades = observations
        .filter(
          ({ course, term }) =>
            course.status === "completed" &&
            course.subject === reference.subject &&
            course.number === reference.number &&
            term !== "credit" &&
            term !== "unassigned" &&
            termOrder(term, target) < 0,
        )
        .map(({ course }) => meetsMinimum(effectiveGrade(course), floor));
      if (grades.length && grades.every((met) => met === true))
        return "eligible";
      if (grades.length && grades.every((met) => met === false))
        return "blocked";
      if (grades.length) return "unknown";
    }
  }
  const states = references.map((reference) => {
    const evidence = observations.filter(({ course }) =>
      matchesPrerequisite(reference, course, clause),
    );
    if (
      evidence.some(
        ({ course, term }) =>
          course.status === "completed" &&
          (term === "credit" ||
            term === "unassigned" ||
            termOrder(term, target) < 0),
      )
    )
      return "eligible";
    if (
      evidence.some(
        ({ course, term }) =>
          course.status === "in-progress" &&
          term !== "unassigned" &&
          term !== "credit" &&
          termOrder(term, target) < 0,
      )
    )
      return "conditional";
    return "blocked";
  });
  // Mixed Boolean rules, grades, placement and permission require evidence beyond attendance.
  const logical = clause.replace(/\bor (?:above|higher)\b/gi, "");
  if (/\band\b/i.test(logical) && /\bor\b/i.test(logical)) return "unknown";
  const alternative = /\bor\b/i.test(logical);
  const passed = alternative
    ? states.some((state) => state !== "blocked")
    : states.every((state) => state !== "blocked");
  if (!passed) {
    // An exam, placement or equivalent route cannot be disproved from a
    // missing course. An explicit "or above" range alone is not such a route.
    if (
      alternative &&
      (extra ||
        /\b(?:placement|equivalent|equivalency|exam(?:ination)?)\b/i.test(
          clause,
        ))
    )
      return "unknown";
    return "blocked";
  }
  if (extra) return "unknown";
  // An OR between two courses does not waive a separate placement test.
  if (
    /\bplacement\b/i.test(clause) &&
    !/\b(?:or\b[^.;]*\bplacement|placement\b[^.;]*\bor)\b/i.test(logical)
  )
    return "unknown";
  return alternative && states.includes("eligible")
    ? "eligible"
    : states.includes("conditional")
      ? "conditional"
      : "eligible";
}
