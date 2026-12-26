import { referenceCareers } from "../planning/reference-model.ts";

// Course history includes professional schools outside the planner's
// supported career filters. Unknown labels cannot verify a recovery.
const catalogCareers = {
  ...referenceCareers,
  DENT: "Dentistry",
  MED: "Medicine",
  OPT: "Optometry",
  PHP: "Pharmacy, Professional",
  VMED: "Veterinary Medicine",
};
const knownLevels = new Set<string>(Object.values(catalogCareers));

type Anchor = {
  term: string;
  course_id: string | null;
  offering: string | null;
  career: string | null;
  course_career?: string | null;
};

type Classification = {
  reason:
    "multiple_careers" | "multiple_offerings" | "identity_mismatch" | undefined;
  terms: string[];
  scope: "course_code" | undefined;
};

/** Classify one campus and printed code. A course-code view is descriptive
 * only. It cannot identify an individual offering or establish eligibility. */
export function classifyHistory(rows: readonly Anchor[]): Classification {
  const careers = new Set<string>();
  const ids = new Set<string | null>();
  const offerings = new Map<string, string>();
  const first = new Map<string, Anchor>();
  const differentIds = new Set<string>();
  const differentOfferings = new Set<string>();
  let complete = true;
  for (const row of rows) {
    const { term, course_id, offering, career } = row;
    if (career) careers.add(career);
    ids.add(course_id);
    if (
      !course_id?.trim() ||
      !offering?.trim() ||
      !career ||
      !Object.hasOwn(catalogCareers, career)
    ) {
      complete = false;
    } else {
      if (offerings.has(offering) && offerings.get(offering) !== career)
        complete = false;
      offerings.set(offering, career);
    }
    const other = first.get(term);
    if (!other) first.set(term, row);
    else if (course_id !== other.course_id) differentIds.add(term);
    else if (offering !== other.offering) differentOfferings.add(term);
  }
  let scope: Classification["scope"] =
    complete && ids.size === 1 && offerings.size > 1
      ? "course_code"
      : undefined;
  // A section label can disagree with another section of the same
  // offering. A complete, unique course-level match for every term may
  // recover the campus view only. Never replace the original planner keys.
  if (
    !scope &&
    careers.size > 1 &&
    ids.size === 1 &&
    offerings.size > 1 &&
    rows.every(
      (row) =>
        row.course_id?.trim() &&
        row.career &&
        Object.hasOwn(catalogCareers, row.career) &&
        row.course_career &&
        knownLevels.has(row.course_career),
    )
  ) {
    const levels = new Map<string, string>();
    if (
      rows.every(({ offering, course_career: level }) => {
        if (!offering?.trim() || !level) return false;
        if (levels.has(offering)) return levels.get(offering) === level;
        levels.set(offering, level);
        return true;
      })
    )
      scope = "course_code";
  }
  if (careers.size > 1)
    return {
      reason: "multiple_careers",
      terms: [...first.keys()].sort().reverse(),
      scope,
    };
  if (differentIds.size)
    return {
      reason: "identity_mismatch",
      terms: [...differentIds].sort().reverse(),
      scope,
    };
  if (differentOfferings.size)
    return {
      reason: "multiple_offerings",
      terms: [...differentOfferings].sort().reverse(),
      scope,
    };
  return { reason: undefined, terms: [], scope };
}
