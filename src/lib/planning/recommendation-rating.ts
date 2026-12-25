import {
  nameDotNumberFromEmail,
  SCORING_POLICY,
  termDecimalYear,
} from "../evaluations/scoring.ts";
import type {
  CourseEvaluationSummary,
  EvaluationMetric,
} from "../evaluations/types.ts";
import type { simulateSchedule, SimulationChoice } from "./simulation.ts";

type Metric = {
  score: number;
  responses: number;
  instrument: "SEI" | "SSLE";
  lastTerm: number;
};
export type Rating = Metric & {
  course: string;
  campus: string;
  importedAt: string;
  instructors: Record<string, Metric>;
};
type Option = ReturnType<typeof simulateSchedule>["alternatives"][number];
export type EvaluationDecision = {
  code: string;
  section: string;
  metric: Metric;
  alternative: Metric;
  previous: string;
  delta: number;
  importedAt: string;
};
function termIndex(term: string) {
  const match = /^(Spring|Summer|Autumn)(20\d{2})$/.exec(term);
  return match
    ? Number(match[2]) * 10 +
        ["Spring", "Summer", "Autumn"].indexOf(match[1]) +
        1
    : NaN;
}
export function evaluationTerm(key: number) {
  return ["", "SP", "SU", "AU"][key % 10] + Math.floor(key / 10);
}

/** Public course aggregates are descriptive. Historical teachers are indexed
 * separately and must be joined locally to an actual catalog section. */
export function courseRating(
  summary: CourseEvaluationSummary | undefined,
  course: string,
  campus: string,
  target: string,
  now = Date.now(),
): Rating | undefined {
  const source = summary?.source;
  const date = source?.importedAt;
  if (
    summary?.status !== "available" ||
    summary.methodologyVersion !== SCORING_POLICY.version ||
    source?.mode !== "postgres" ||
    source.url !== "https://osu.bluera.com/osubpi/fbview.aspx" ||
    typeof date !== "string" ||
    !Number.isFinite(Date.parse(date)) ||
    Date.parse(date) > now ||
    !Number.isFinite(termIndex(target)) ||
    !Array.isArray(summary.instructors)
  )
    return;
  const imported = new Date(date);
  const year = imported.getUTCFullYear(),
    start = Date.UTC(year, 0, 1);
  const importedYear =
    year + (imported.getTime() - start) / (Date.UTC(year + 1, 0, 1) - start);
  function metric(m: EvaluationMetric | null): Metric | undefined {
    // response-decay-v1 exposes one 1–5 item per instrument. Never
    // silently accept another methodology, custom item or RMP record.
    if (
      !m ||
      !["SEI", "SSLE"].includes(m.instrument) ||
      "item" in m ||
      !(Number.isFinite(m.score) && m.score >= 1 && m.score <= 5) ||
      !(Number.isSafeInteger(m.responseCount) && m.responseCount > 0)
    )
      return;
    const key = m.lastTermSortKey;
    if (
      !Number.isSafeInteger(key) ||
      ![1, 2, 3].includes(key % 10) ||
      key >= termIndex(target) ||
      (m.instrument === "SSLE") !== key >= 20253 ||
      termDecimalYear(termIndex(target)) - termDecimalYear(key) >
        SCORING_POLICY.maximumAgeYears ||
      termDecimalYear(key) > importedYear
    )
      return;
    return {
      score: m.score,
      responses: m.responseCount,
      instrument: m.instrument,
      lastTerm: key,
    };
  }
  const primary = metric(summary.primary);
  if (!primary) return;
  const matched = new Map<string, Metric | undefined>();
  for (const row of summary.instructors) {
    if (!row || row.match !== "exact-email" || typeof row.email !== "string")
      continue;
    const id = nameDotNumberFromEmail(row.email);
    if (!id || row.nameDotNumber !== id) continue;
    const m = metric(row.primary);
    matched.set(
      id,
      matched.has(id) ||
        !m ||
        m.instrument !== primary.instrument ||
        m.lastTerm > primary.lastTerm
        ? undefined
        : m,
    );
  }
  const instructors: Record<string, Metric> = {};
  for (const [id, m] of matched) if (m) instructors[id] = m;
  return { ...primary, course, campus, importedAt: date, instructors };
}
export function ratingPoints(metric: Metric, priority?: boolean) {
  const mean =
    (metric.score * metric.responses + 3.6 * 20) / (metric.responses + 20);
  return ((mean - 1) / 4) * (priority === false ? 0 : priority ? 40 : 15);
}
function identity(choice: SimulationChoice) {
  const ids = choice.sections.flatMap((s) =>
    (s.instructors ?? []).map((i) =>
      typeof i.email === "string" ? nameDotNumberFromEmail(i.email) : null,
    ),
  );
  if (
    !ids.length ||
    !ids[0] ||
    !ids.every((i) => i === ids[0]) ||
    choice.sections.some((s) => !s.instructors?.length)
  )
    return;
  return ids[0];
}
function signature(choice: SimulationChoice) {
  return choice.sections
    .map((s) => s.classNumber)
    .sort()
    .join("/");
}

/** The caller supplies fully checked, open schedules tied on workload.
 * Compare a single section substitution within the SAME course, only
 * after the timetable's higher-priority criteria also tie. */
export function byEvaluation(
  baseline: Option,
  peers: Option[],
  ratings: Record<string, Rating> | undefined,
  priority: boolean | undefined,
  campus: string,
  eligible: boolean,
) {
  let option = baseline;
  let decision: EvaluationDecision | undefined;
  if (!eligible || priority === false || !ratings) return { option, decision };
  for (const other of peers) {
    if (
      other === baseline ||
      other.evidence.meeting !== "known" ||
      other.evidence.seat !== "open" ||
      other.choices.length !== baseline.choices.length ||
      other.score.some((v, i) => v !== baseline.score[i])
    )
      continue;
    const changes = other.choices.filter(
      (c) =>
        !baseline.choices.some(
          (o) => c.key === o.key && signature(c) === signature(o),
        ),
    );
    if (changes.length !== 1) continue;
    const next = changes[0],
      old = baseline.choices.find((o) => o.key === next.key);
    const source = ratings[next.key];
    if (
      !old ||
      !source ||
      source.course !== next.key ||
      source.campus !== campus
    )
      continue;
    const from = identity(old),
      to = identity(next);
    if (!from || !to || from === to) continue;
    const alternative = source.instructors[from],
      metric = source.instructors[to];
    if (!alternative || !metric || alternative.instrument !== metric.instrument)
      continue;
    const delta =
      ratingPoints(metric, priority) - ratingPoints(alternative, priority);
    if (delta <= (decision?.delta ?? 0)) continue;
    option = other;
    decision = {
      code: next.key,
      section: signature(next),
      previous: signature(old),
      metric,
      alternative,
      delta,
      importedAt: source.importedAt,
    };
  }
  return { option, decision };
}
