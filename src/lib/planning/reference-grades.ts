import {
  meetsMinimum,
  normalizeReportedGrade,
  letterGrades,
  type ReportedGrade,
} from "./final-grades.ts";

/** Course hours and applicability are distinct. A non-letter pass needs
 * separate authorization for a letter threshold. Imported awards (K, EM)
 * and ungraded attempts retain their existing audit/review handling. */
export function gradeIssue(
  grade: ReportedGrade | undefined,
  minimum: string | undefined | null,
) {
  if (!grade || !minimum) return;
  const met = meetsMinimum(grade, minimum);
  if (met === false) return "belowGrade";
  if (
    met === undefined &&
    (grade === "PA" || grade === "PE" || grade === "S") &&
    letterGrades.some((value) => value === normalizeReportedGrade(minimum))
  )
    return "unverifiedGrade";
}
