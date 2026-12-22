import { projectResults } from "../planning/course-results.ts";
import {
  creditAuditCopies,
  creditMark,
  creditOrigin,
} from "../planning/credit-origin.ts";
import {
  effectiveGrade,
  gradeOutcome,
  type letterGrades,
  type ReportedGrade,
} from "../planning/final-grades.ts";
import type { Plan } from "../planning/model.ts";
import { termOrder } from "../planning/schedule.ts";

// Ohio State Faculty Rules 3335-8-25 and 3335-8-26, undergraduate scale.
// Zero-point marks contribute attempted hours. All other marks have no GPA weight.
const scale: Record<(typeof letterGrades)[number], number> = {
  A: 4,
  "A-": 3.7,
  "B+": 3.3,
  B: 3,
  "B-": 2.7,
  "C+": 2.3,
  C: 2,
  "C-": 1.7,
  "D+": 1.3,
  D: 1,
  E: 0,
  EN: 0,
};

export function gradePoints(grade?: ReportedGrade) {
  return grade && Object.hasOwn(scale, grade)
    ? scale[grade as keyof typeof scale]
    : null;
}

type Totals = { units: number; points: number; earned: number };
export type GpaSummary = Totals & { gpa: number | null };
export type GpaRow = {
  code: string;
  title?: string;
  hours: number | null;
  grade?: ReportedGrade;
  source: "transfer" | "exam" | "reported" | "manual";
  issue?: "conflict" | "hours" | "grade" | "term";
  earned: boolean;
  repeated: boolean;
};
export type GpaTerm = {
  term: string;
  rows: GpaRow[];
  summary: GpaSummary;
  cumulative: GpaSummary;
};
const initial = (): Totals => ({ units: 0, points: 0, earned: 0 });
function add(
  total: Totals,
  hours: number,
  points: number | null,
  earned: boolean,
) {
  if (points !== null) {
    total.units += hours;
    total.points += points * hours;
  }
  if (earned) total.earned += hours;
}
function summarize(total: Totals): GpaSummary {
  return { ...total, gpa: total.units ? total.points / total.units : null };
}

export function calculateGpa(plan: Plan) {
  const { view, info } = projectResults(plan);
  const echoes = creditAuditCopies(view);
  const records = new Map<string, Map<string, GpaRow>>();
  for (const sem of view.semesters) {
    for (const c of sem.courses) {
      // Older saved reports did not tag evidence roles. Only a final status
      // can identify an attempt there. Never promote an option or unknown role.
      const legacyFinal =
        c.evidenceRole === undefined &&
        (c.status === "completed" || c.status === "failed");
      if (
        echoes.has(c) ||
        c.kind !== "course" ||
        !c.subject ||
        !c.number ||
        (c.evidenceRole !== "observation" && !legacyFinal) ||
        c.studySuggestion ||
        c.userStatus === "dropped-no-w" ||
        c.userStatus === "withdrawn-w" ||
        c.status === "dropped" ||
        c.status === "withdrawn"
      )
        continue;
      const conflict = !!info.get(c)?.conflict;
      const award = creditOrigin(sem, c);
      // A posting date or a sending school's letter is not an OSU attempt.
      // Pending awards and stale manual annotations cannot confer credit.
      if (award && c.status !== "completed") continue;
      const grade = award
        ? creditMark(c.bdpGrade)
          ? c.bdpGrade
          : undefined
        : effectiveGrade(c);
      if (
        !conflict &&
        !grade &&
        c.status !== "completed" &&
        c.status !== "failed"
      )
        continue;
      const term = award
        ? "credit"
        : ((sem.term ?? c.term)?.replaceAll(" ", "") ?? "unassigned");
      const code = c.subject + " " + c.number;
      const hours = c.credits;
      const row: GpaRow = {
        code,
        title: c.title,
        hours,
        grade,
        source:
          award ?? (!c.bdpGrade && c.personalResult ? "manual" : "reported"),
        earned: grade
          ? gradeOutcome(grade) === "earned"
          : c.status === "completed",
        repeated: !!c.repeated,
        issue: conflict
          ? "conflict"
          : term === "unassigned"
            ? "term"
            : hours === null
              ? "hours"
              : !grade && term !== "credit"
                ? "grade"
                : undefined,
      };
      const group = records.get(term) ?? new Map<string, GpaRow>();

      records.set(term, group);
      // Reports can echo an attempt across documents and sections. Never resolve
      // contradictory evidence by upload order or silently count it twice.
      const prev = group.get(code);
      if (prev) {
        // A text-only transcript and a detailed audit can report the same
        // award. Use a verified amount when the other copy has none.
        if (
          award &&
          prev.source === award &&
          prev.issue !== "conflict" &&
          !conflict &&
          (prev.hours === null || hours === null || prev.hours === hours) &&
          (!grade || !prev.grade || grade === prev.grade)
        ) {
          const known = prev.hours === null ? row : prev;
          group.set(code, { ...known, grade: prev.grade ?? grade });
          continue;
        }
        if (
          prev.issue === "conflict" ||
          conflict ||
          (award && prev.source !== award) ||
          prev.grade !== grade ||
          prev.hours !== hours ||
          row.earned !== prev.earned
        ) {
          group.set(code, {
            ...prev,
            grade: undefined,
            hours: null,
            earned: false,
            issue: "conflict",
          });
        }
        continue;
      }
      group.set(code, row);
    }
  }

  const cumulative = initial();
  const earnedBySource = { institutional: 0, transfer: 0, exam: 0 };
  const passed = new Set<string>();
  const attempted = new Set<string>();
  let repeated = false,
    incomplete = false;
  const terms: GpaTerm[] = [];
  const other: GpaRow[] = [];
  // Undated transfer and exam credits belong only to the earned-credit total.
  for (const [term, group] of [...records.entries()].sort(([a], [b]) =>
    termOrder(a, b),
  )) {
    const current = initial();
    for (const row of group.values()) {
      if (row.issue) incomplete = true;
      const credit = term === "credit";
      if (credit || term === "unassigned") other.push(row);
      if (row.issue && row.issue !== "grade") continue;
      const points = credit ? null : gradePoints(row.grade);
      if (!credit && (row.earned || points !== null)) {
        row.repeated ||= attempted.has(row.code);
        attempted.add(row.code);
        if (row.repeated) repeated = true;
      }
      // Regular repeats keep both grades. A degree can generally use a
      // course's credit once. Forgiveness requires an explicit OSU decision.
      const earned = row.earned && !passed.has(row.code);
      if (earned && row.hours) {
        passed.add(row.code);
        earnedBySource[
          row.source === "transfer" || row.source === "exam"
            ? row.source
            : "institutional"
        ] += row.hours;
      }
      for (const total of [current, cumulative])
        add(total, row.hours ?? 0, points, earned);
    }
    if (term !== "credit" && term !== "unassigned")
      terms.push({
        term,
        rows: [...group.values()],
        summary: summarize(current),
        cumulative: summarize(cumulative),
      });
  }
  return {
    terms,
    other,
    total: summarize(cumulative),
    earnedBySource,
    repeated,
    incomplete,
  };
}

type Prior = { units: number; gpa: number };
export function simulateSemester(
  prior: Prior,
  rows: { grade: ReportedGrade; hours: number }[],
) {
  const total = initial();
  for (const { grade, hours } of rows) {
    if (creditMark(grade)) continue;
    add(total, hours, gradePoints(grade), gradeOutcome(grade) === "earned");
  }
  const units = prior.units + total.units;
  return {
    semester: summarize(total),
    cumulative: units ? (prior.gpa * prior.units + total.points) / units : null,
  };
}

export function projectGoal({
  units,
  gpa,
  target,
  load,
  terms,
}: Prior & { target: number; load: number; terms: number }) {
  const future = load * terms;
  const gap = (target - gpa) * units;
  const needed = Math.max(0, target + gap / future);
  const best = (units * gpa + 4 * future) / (units + future);
  // An exact 4.0 cannot erase a prior lower grade in finitely many terms.
  // Absorb only floating-point error at an exact term boundary.
  const minimum = !units
    ? 1
    : gap <= 0
      ? 0
      : target === 4
        ? null
        : Math.max(1, Math.ceil(gap / ((4 - target) * load) - 1e-10));
  return { needed, best, minimum };
}

export function displayGpa(value: number | null) {
  return value === null ? "—" : value.toFixed(3);
}
