import type { PlanCourse } from "./model.ts";

// Ohio State Faculty Rules 3335-8-21 and 3335-8-25, Registrar Transcript Key.
// Keep provisional marks and credit by transfer/examination out of the final picker.
export const letterGrades = [
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "C-",
  "D+",
  "D",
  "E",
  "EN",
] as const;
export const finalGrades = [
  ...letterGrades,
  "PA",
  "NP",
  "S",
  "U",
  "PE",
  "NEN",
  "UEN",
] as const;
export const reportedGrades = [
  ...finalGrades,
  "I",
  "IX",
  "P",
  "IP",
  "NG",
  "W",
  "R",
  "EM",
  "K",
  "KA",
  "KB",
  "KC",
  "KD",
  "KM",
] as const;
export type FinalGrade = (typeof finalGrades)[number];
export type ReportedGrade = (typeof reportedGrades)[number];
const marks = new Set<string>(reportedGrades);

export function normalizeReportedGrade(
  value: string,
): ReportedGrade | undefined {
  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/[−–‐‑]/g, "-");
  return marks.has(normalized) ? (normalized as ReportedGrade) : undefined;
}

export function gradeOutcome(grade: ReportedGrade) {
  switch (grade) {
    case "E":
    case "EN":
    case "NP":
    case "NEN":
    case "U":
    case "UEN":
      return "failed";
    case "W":
      return "withdrawn";
    case "R":
      return "audit";
    case "P":
    case "IP":
    case "I":
    case "IX":
    case "NG":
      return "pending";
    default:
      return "earned";
  }
}

export function effectiveGrade(course: PlanCourse): ReportedGrade | undefined {
  if (course.bdpGrade) return course.bdpGrade;
  if (course.status !== "completed" && course.status !== "failed")
    return undefined;
  if (
    course.term &&
    course.term.replaceAll(" ", "") !== course.personalResult?.term
  )
    return undefined;
  const grade = course.personalResult?.grade;
  // An ungraded final observation still takes precedence over a contradictory note.
  if (
    !grade ||
    (course.status === "failed" && gradeOutcome(grade) !== "failed") ||
    (course.status === "completed" && gradeOutcome(grade) !== "earned")
  )
    return undefined;
  return grade;
}

const order: readonly string[] = letterGrades;
export function meetsMinimum(
  grade: ReportedGrade | undefined,
  minimum: string | null | undefined,
): boolean | undefined {
  if (!grade || !minimum) return undefined;
  const threshold = normalizeReportedGrade(minimum);
  if (!threshold || !order.includes(threshold)) return undefined;
  if (gradeOutcome(grade) === "failed") return false;
  if (!order.includes(grade)) return undefined;
  return order.indexOf(grade) <= order.indexOf(threshold);
}
