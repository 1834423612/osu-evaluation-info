import { academicRows, disputedAttempts } from "./academic-evidence.ts";
import { degreeCreditKey } from "./degree-overlap.ts";
import { localDay } from "./entry-applicability.ts";
import { effectiveGrade, meetsMinimum } from "./final-grades.ts";
import { hasOfficialProgram } from "./program-stage.ts";
import type { RefTree } from "./reference-model.ts";
import type { StudyInput } from "./reference-profile.ts";
import { semesterCatalogCode } from "./simulation.ts";

// https://nursing.osu.edu/degrees-programs/second-year-enrollment
// The dates belong exclusively to this cohort. Later autumn starts are
// estimates, never a recurrence of an application or transcript deadline.
const cycle = { start: "2026-10-01", end: "2027-02-01", term: "1278" };
export function nursingWindow(asOf?: string) {
  const day = localDay(asOf);
  if (!day) return "unknown";
  if (day < cycle.start) return "upcoming";
  return day <= cycle.end ? "open" : "closed";
}

/** A calendar floor, not a prediction of a future application deadline.
 * Use the board's September rollover in Eastern time to retire a stale year. */
export function nursingAutumnBound(asOf?: string) {
  const day = localDay(asOf);
  if (!day) return null;
  const year = Math.max(
    Number(cycle.term.slice(0, 3)) + Number(day > cycle.end),
    Number(day.slice(0, 4)) - 1900 + Number(day.slice(5, 7) >= "09"),
  );
  return year >= 100 && year <= 199 ? year + "8" : null;
}

const names = [
  "biology",
  "chemistry",
  "anatomy",
  "physiology",
  "english",
  "psychology",
  "sociology",
] as const;
type Subject = (typeof names)[number];
// The College also accepts CHEM 2520, absent from the AU26 audit, and
// explicitly lists EEOB 2511 instead of discontinued EEOB 2510.
const college: Record<Subject, string[]> = {
  biology: [
    "BIOLOGY 1101",
    "BIOLOGY 1102",
    "BIOLOGY 1110",
    "BIOLOGY 1113",
    "BIOLOGY 1114",
  ],
  chemistry: [
    "CHEM 1110",
    "CHEM 1210",
    "CHEM 1220",
    "CHEM 1610",
    "CHEM 1620",
    "CHEM 1910H",
    "CHEM 1920H",
    "CHEM 2510",
    "CHEM 2520",
    "CHEM 2610",
    "CHEM 2620",
    "CHEM 2910H",
    "BIOCHEM 2210",
  ],
  anatomy: ["ANATOMY 2300", "ANATOMY 3300", "EEOB 2511"],
  physiology: [
    "EEOB 2520",
    "PHR 3100",
    "PHYSIO 3101",
    "PHYSIO 3102",
    "PHYSIO 3200",
  ],
  // Both public BDP versions split the college's ENGLISH 1110 into these
  // three catalog numbers. A partial tree need not carry all three leaves.
  english: [
    "ENGLISH 1110",
    "ENGLISH 1110.01",
    "ENGLISH 1110.02",
    "ENGLISH 1110.03",
  ],
  psychology: ["PSYCH 1100"],
  sociology: ["RURLSOC 1500", "SOCIOL 1101", "SOCIOL 1102"],
};
const pair = ["CHEM 1206", "CHEM 1208"];
/** Every group is required. Pick one path in each and complete all courses
 * in that path. Read options only from the respective prerequisite branch. */
export function nursingPrerequisites(tree: RefTree): string[][][] {
  if (!["NUR-PRE", "NURSING-BS"].includes(tree.program.code)) return [];
  const root = tree.nodes.find((n) => n.title === "Nursing Prerequisites");
  return names.map((name) => {
    const group =
      root &&
      tree.nodes.find(
        (n) =>
          n.parent === root.path &&
          n.title.toLowerCase() === name + " prerequisite",
      );
    const leaves = group
      ? tree.nodes
          .filter((n) => n.parent === group.path)
          .flatMap((n) => n.options)
      : [];
    const paths = [...new Set([...leaves, ...college[name]])]
      .filter((c) => !pair.includes(c) && c !== "EEOB 2510")
      .map((c) => [c]);
    if (name === "chemistry") paths.push([...pair]);
    return paths;
  });
}

type Pick = { code: string; term: string; hours: number };
const states = [
  "completed",
  "in-progress",
  "planned",
  "low-grade",
  "review",
  "missing",
] as const;
type State = (typeof states)[number];
type Mark = { state: State; term: string | null };
const quality = (a: Mark, b: Mark) =>
  states.indexOf(a.state) - states.indexOf(b.state) ||
  (a.term ?? "").localeCompare(b.term ?? "");
const valid = (n: number | undefined, max = 999): n is number =>
  typeof n === "number" && n >= 0 && n <= max;
function check(n: number | undefined, min: number, max = 999) {
  if (!valid(n, max)) return "unknown";
  return n >= min ? "met" : "unmet";
}
type Origin = "institutional" | "exam" | "transfer" | "unknown";
function courseEvidence(
  input: StudyInput,
  picks: readonly Pick[],
  preNursing: boolean,
) {
  const { plan } = input;
  const grades = new Map<string, Mark>();
  const credits = new Map<string, Mark & { hours: number; origin: Origin }>();
  const posted = new Map<string, string>();
  function observe(
    code: string,
    state: State,
    term: string | null,
    hours: number | null,
    earned = false,
    origin: Origin = "unknown",
  ) {
    if (term && !["planned", "in-progress"].includes(state)) {
      const last = posted.get(code);
      if (!last || term > last) posted.set(code, term);
    }
    if (state === "planned" && term && term <= (posted.get(code) ?? "")) return;
    const mark = { state, term };
    const prior = grades.get(code);
    if (!prior || quality(mark, prior) < 0) grades.set(code, mark);
    // A low mark can still earn hours. Count a repeated course only once.
    if (!hours || !valid(hours, 99)) return;
    if (!earned && (!term || !["planned", "in-progress"].includes(state)))
      return;
    // Clinical and upper-division courses contingent on admission cannot
    // contribute to a forecast of the hours needed for that admission.
    if (
      !earned &&
      /^(NURSING|NRSADVN) /.test(code) &&
      !(preNursing && code === "NURSING 1100")
    )
      return;
    const next = {
      state: earned ? ("completed" as const) : state,
      term,
      hours,
      origin,
    };
    const key = degreeCreditKey(code);
    const seen = credits.get(key);
    if (!seen || quality(next, seen) < 0) credits.set(key, next);
  }
  // The admissions office considers the highest repeat grade. Retain all
  // dated attempts even where the board would normally show only one.
  const distinct = {
    ...plan,
    semesters: plan.semesters.map((s) => ({
      ...s,
      courses: s.courses.map((c) => ({ ...c, repeated: true })),
    })),
  };
  const disputed = disputedAttempts(distinct);
  for (const { course: c, semester: s, term, source } of academicRows(
    distinct,
    disputed,
    "workload",
  )) {
    if (!c.subject || !c.number) continue;
    const code = c.subject + " " + c.number;
    const date = /^(?:Spring|Summer|Autumn)20\d\d$/.test(term)
      ? semesterCatalogCode(term)
      : null;
    if (disputed.has(code + "|" + term)) {
      observe(code, "review", date, null);
      continue;
    }
    if (c.status === "completed") {
      const accepted = meetsMinimum(effectiveGrade(c), "C+");
      const origin = source?.transferTranscript ? "transfer" : s.creditOrigin;
      const external =
        term === "credit" || origin === "unknown" || origin === "transfer";
      const privateGrade = !!c.personalResult && !c.bdpGrade;
      observe(
        code,
        external || accepted === undefined || !date || privateGrade
          ? "review"
          : accepted
            ? "completed"
            : "low-grade",
        date,
        c.credits,
        true,
        privateGrade ? "unknown" : origin,
      );
    } else if (c.status === "failed") {
      observe(code, "low-grade", date, null);
    } else if (
      date &&
      c.status === "in-progress" &&
      !source?.transferTranscript
    ) {
      observe(code, c.status, date, c.credits);
    } else if (
      date &&
      c.status === "unknown" &&
      c.evidenceRole === "observation" &&
      !c.userStatus
    ) {
      // Contradictory posted marks are projected as unknown. Another copy
      // of this attempt cannot turn it back into a possible future grade.
      observe(code, "review", date, null);
    }
  }
  // Only explicit candidates for this projection can forecast a new
  // attempt. Saved reminders and private registration labels never can.
  for (const p of picks)
    if (
      /^1\d\d[248]$/.test(p.term) &&
      p.term >= input.options.start &&
      /^[A-Z][A-Z& ]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/.test(p.code)
    )
      observe(p.code, "planned", p.term, p.hours);
  return { grades, credits: [...credits.values()] };
}
function pathMark(paths: string[][], grades: Map<string, Mark>) {
  const options = paths.map((codes) => {
    const parts = codes.map(
      (code) => grades.get(code) ?? { state: "missing" as const, term: null },
    );
    const last = parts.sort(quality).at(-1)!;
    const term = parts.some((c) => !c.term)
      ? null
      : parts
          .map((c) => c.term!)
          .sort()
          .at(-1)!;
    return {
      codes,
      state: last.state,
      term,
      known: parts.filter((c) => c.state !== "missing").length,
    };
  });
  const { codes, state, term } = options.sort(
    (a, b) => quality(a, b) || b.known - a.known,
  )[0];
  return { codes, state, term };
}

/** Academic estimate only. No duration spent in pre-nursing is required.
 * Eligibility, priority, an application and an actual offer are independent. */
export function nursingEntry(input: StudyInput, picks: readonly Pick[] = []) {
  const paths = nursingPrerequisites(input.tree);
  if (!paths.length) return null;
  const admitted = hasOfficialProgram(input.plan, "NURSING-BS");
  const preNursing = hasOfficialProgram(input.plan, "NUR-PRE");
  const { grades, credits } = courseEvidence(input, picks, preNursing);
  const groups = paths.map((choices, i) => ({
    name: names[i],
    ...pathMark(choices, grades),
  }));
  const count = (s: State) => groups.filter((g) => g.state === s).length;
  const evidence = input.options.entryEvidence ?? {};
  const observed = credits.filter((c) => c.state === "completed");
  const sum = (rows: typeof credits) => rows.reduce((n, c) => n + c.hours, 0);
  const byOrigin = (origin: Origin) =>
    sum(observed.filter((c) => c.origin === origin));
  const osu = byOrigin("institutional"),
    outside = byOrigin("transfer");
  const courseHours = valid(evidence.courseHours) ? evidence.courseHours : 0;
  const osuHours = valid(evidence.osuHours) ? evidence.osuHours : 0;
  const exams = Math.max(
    byOrigin("exam"),
    valid(evidence.examHours) ? evidence.examHours : 0,
  );
  const inconsistent =
    (valid(evidence.osuHours) && osuHours < osu) ||
    (valid(evidence.courseHours) &&
      courseHours < Math.max(osu, osuHours) + outside);
  // courseHours includes transfer and OSU hours but excludes exams. Unknown
  // origins can overlap any of those buckets: take the larger lower bound.
  const earnedHours = inconsistent
    ? sum(observed)
    : Math.max(
        sum(observed),
        Math.max(courseHours, Math.max(osu, osuHours) + outside) + exams,
      );
  const projected = credits
    .filter((c) => c.state !== "completed")
    .sort((a, b) => a.term!.localeCompare(b.term!));
  const window = nursingWindow(input.options.entryAsOf);
  const bound = nursingAutumnBound(input.options.entryAsOf);
  // EXP describes 12 OSU hours, while the college describes 12 college
  // hours. A transfer-heavy record alone cannot verify the stricter rule.
  const preHours = inconsistent
    ? "unknown"
    : Math.max(osu, osuHours) >= 12
      ? "met"
      : Math.max(courseHours, Math.max(osu, osuHours) + outside) >= 12
        ? "unknown"
        : check(evidence.osuHours, 12);
  const combinedGpa = check(evidence.combinedGpa, 3.2, 4);
  let earliestAutumn: string | null = null;
  if (
    !admitted &&
    bound &&
    !inconsistent &&
    groups.every(
      (g) =>
        g.term && ["completed", "planned", "in-progress"].includes(g.state),
    )
  ) {
    let total = earnedHours;
    let ready = groups
      .map((g) => g.term!)
      .sort()
      .at(-1)!;
    for (const c of projected) {
      if (total >= 30) break;
      total += c.hours;
      if (c.term! > ready) ready = c.term!;
    }
    if (total >= 30) {
      const year = Math.max(
        Number(ready.slice(0, 3)) + Number(!ready.endsWith("2")),
        Number(input.options.start.slice(0, 3)),
        Number(bound.slice(0, 3)),
      );
      if (year <= 199) earliestAutumn = year + "8";
    }
  }
  return {
    groups,
    completed: count("completed"),
    inProgress: count("in-progress"),
    planned: count("planned"),
    earnedHours,
    inProgressHours: sum(projected.filter((c) => c.state === "in-progress")),
    // Within the planning horizon the term cap already includes existing
    // enrollment. Only earlier, dated work increases the starting balance.
    priorInProgressHours: sum(
      projected.filter(
        (c) => c.state === "in-progress" && c.term! < input.options.start,
      ),
    ),
    plannedHours: sum(projected.filter((c) => c.state === "planned")),
    preGpa: check(evidence.osuGpa, 3.2, 4),
    preHours,
    combinedGpa,
    window,
    publishedIntake: cycle.term,
    deadline: cycle.end,
    earliestAutumn,
    admitted,
    preNursing,
  };
}
