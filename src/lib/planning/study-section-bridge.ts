import { validateSimulation } from "./simulation-protocol.ts";
import type { CatalogCourse } from "../catalog/types.ts";
import { withoutCourseAvailability } from "../catalog/availability.ts";
import {
  matchesOffering,
  semesterCourseLookups,
  catalogKey,
  type CourseLookup,
} from "./course-catalog.ts";
import { periodLabel } from "./degree-policy.ts";
import { campusIndex, exactHours, homeFor } from "./study-campus.ts";
import {
  refCodeParts,
  referenceCareer,
  type Campus,
} from "./reference-model.ts";
import {
  studySnapshot,
  type StudyInput,
  type StudyPlan,
} from "./reference-solver.ts";
import {
  scenarioId,
  selectScenario,
  type StudyPortfolio,
} from "./study-portfolio.ts";
import { studyStamp } from "./study-session.ts";
import { studentPreferences } from "./study-preferences.ts";
import { classLabels } from "./next-term-knowledge.ts";
import type { Services } from "./next-term-sections.ts";
import { simulationSections } from "./section-links.ts";
import {
  defaultSimulationPreferences,
  type simulateSchedule,
} from "./simulation.ts";
import { refreshSimulationAvailability } from "./simulation-availability.ts";
import {
  dated,
  sectionIdentity,
  seatEvidence,
  pendingSeats,
  seatReadLimit,
  freshnessMs,
} from "./section-seats.ts";
import {
  compareWork,
  workEvidence,
  type WorkRequest,
  type WorkEvidence,
} from "./study-workdays.ts";

type Schedule = ReturnType<typeof simulateSchedule>;
type Attempt = {
  codes: string[];
  status: "confirmed" | "review" | "conflict";
  reason: "meeting" | "missing" | "lock" | "conflict" | "seat" | "ok" | "work";
  seat: ReturnType<typeof seatEvidence>["seat"];
};
type Finding = {
  scenarioId: string;
  status: "confirmed" | "review";
  work?: WorkEvidence;
  classes?: string[];
};
export type StudySectionCheck = Finding & {
  term: string;
  request: WorkRequest;
  attempts: Attempt[];
  alternatives: Finding[];
  exclusions: { codes: string[]; publication: string; version: string }[];
  limited: boolean;
  checkedAt?: string;
  seatAsOf?: string;
  sections: {
    code: string;
    campus: string;
    classNumber: string;
    component: string;
    session: string;
  }[];
  components: string[];
  evidence?: Schedule["report"]["evidence"];
  limits: { seatReads: number; checked: number; limit: number };
} & Partial<
    Pick<
      WorkEvidence,
      "freeDays" | "attendanceDaysByWeek" | "travelIssues" | "exceptions"
    >
  >;

const revision = new WeakMap<
  StudySectionCheck,
  { version: string; signature: string; timestamps: number[] }
>();
const limit = 24;
const keyOf = (q: CourseLookup) => q.subject + " " + q.number;
function scope(
  input: StudyInput,
  p: StudyPlan,
  term: string,
  request: WorkRequest,
) {
  if (
    !input.catalog.publication ||
    !input.catalog.terms.includes(term) ||
    !p.terms.some((t) => t.term === term)
  )
    throw Error("unpublished");
  if (
    p.key !== studySnapshot(input) ||
    p.publication !== input.catalog.publication
  )
    throw Error("changed_preview");
  return JSON.stringify([p.key, p.picks, term, request]);
}
function rank(
  schedule: Schedule,
  request: WorkRequest,
  campuses: Record<string, string>,
  heavy: string[],
  now: number,
) {
  return schedule.alternatives
    .filter(
      (a) =>
        a.choices.length === Object.keys(campuses).length &&
        a.choices.every((c) => Object.hasOwn(campuses, c.key)),
    )
    .map((a) => {
      const work = workEvidence(a.choices, request, { campuses, heavy });
      const time =
        a.evidence.meeting === "known" &&
        !a.metrics.daily.some((d) => d.estimated) &&
        !a.conflicts.length &&
        !a.unknown.length;
      return { a, work, time, ...seatEvidence(a.choices, now) };
    })
    .sort(
      (x, y) =>
        Number(y.time) - Number(x.time) ||
        Number(y.work.status === "meets") - Number(x.work.status === "meets") ||
        Number(y.seat === "open") - Number(x.seat === "open") ||
        compareWork(x.work, y.work),
    );
}

/** One explicit user request owns all cached reads, exclusions, and the seat budget.
 * Other terms and student records never enter a catalog query. */
export async function checkStudySections(
  input: StudyInput,
  preview: StudyPlan,
  term: string,
  policy: WorkRequest,
  services: Services,
  portfolio?: StudyPortfolio,
): Promise<StudySectionCheck> {
  const { signal, reader, simulate, availability, now = Date.now } = services;
  signal.throwIfAborted();
  const request = {
    ...policy,
    heavyLimit: Math.min(
      policy.heavyLimit ?? input.options.heavyLimit,
      input.options.heavyLimit,
    ),
  };
  const version = scope(input, preview, term, request);
  workEvidence([], request);
  const publication = preview.publication,
    semester = periodLabel(term),
    career = referenceCareer(input.tree.program);
  const index = campusIndex(input),
    student = studentPreferences(input.options);
  const existing = semesterCourseLookups(input.plan, semester);
  const preferences =
    input.plan.schedule.simulationPreferences?.[semester] ??
    defaultSimulationPreferences;
  const loaded = new Map<string, CatalogCourse | null>();
  const limits = { seatReads: 0, checked: 0, limit };
  const id = scenarioId(preview);
  const alternatives =
    portfolio?.options.filter((o) => o.scenarioId !== id) ?? [];
  const plans = [
    preview,
    ...alternatives
      .slice(0, limit - 1)
      .map((o) => selectScenario(portfolio!, o.scenarioId, input).preview),
  ];
  const result: StudySectionCheck = {
    term,
    request,
    scenarioId: id,
    status: "review",
    limited:
      !!portfolio?.limited || alternatives.length >= limit || preview.limited,
    attempts: [],
    alternatives: [],
    exclusions: [],
    sections: [],
    components: [],
    limits,
  };
  const seen = new Map<string, Finding>();
  async function evaluate(p: StudyPlan): Promise<Finding> {
    const sid = scenarioId(p),
      main = p === preview;
    const picks = p.picks.filter((x) => x.term === term);
    const queries: CourseLookup[] = existing.map((q) => ({ ...q, career }));
    for (const pick of picks) {
      const parts = refCodeParts(pick.code);
      if (parts)
        queries.push({
          ...parts,
          term,
          campus: pick.campus ?? homeFor(input, term),
          career,
        });
    }
    const codes = queries.map(keyOf);
    const attempt: Attempt = {
      codes,
      status: "review",
      reason: "missing",
      seat: "unknown",
    };
    const finding: Finding = { scenarioId: sid, status: "review" };
    const identity = JSON.stringify(queries.map(catalogKey).sort());
    if (
      !career ||
      !codes.length ||
      new Set(codes).size !== codes.length ||
      picks.length + existing.length !== codes.length ||
      p.terms.find((t) => t.term === term)?.reservedHours
    ) {
      result.attempts.push(attempt);
      return finding;
    }
    const previous = seen.get(identity);
    if (previous) return { ...previous, scenarioId: sid };
    seen.set(identity, finding);
    limits.checked++;
    result.attempts.push(attempt);
    let cursor = 0;
    async function load() {
      while (cursor < queries.length) {
        const q = queries[cursor++],
          key = catalogKey(q);
        if (loaded.has(key)) continue;
        loaded.set(key, null);
        const row = index.at(keyOf(q), term, q.campus as Campus);
        if (
          !row ||
          !row.courseId ||
          !row.offering ||
          exactHours(row) === null ||
          row.term !== term
        )
          continue;
        try {
          signal.throwIfAborted();
          const { course } = await reader.read(q, signal);
          signal.throwIfAborted();
          if (
            course.publication !== publication ||
            course.sectionsPartial ||
            !matchesOffering(q, course) ||
            course.creditsMin !== row.min ||
            course.creditsMax !== row.max ||
            !course.sections.every(
              (s) =>
                s.component?.trim() &&
                s.section?.trim() &&
                s.classNumber?.trim() &&
                (s.courseId ?? course.courseId) === row.courseId &&
                s.courseOfferingNumber === row.offering,
            )
          )
            continue;
          loaded.set(key, withoutCourseAvailability(course));
        } catch {
          signal.throwIfAborted();
        }
      }
    }
    await Promise.all([load(), load()]);
    signal.throwIfAborted();
    const courses = queries.flatMap((q) => loaded.get(catalogKey(q)) ?? []);
    if (courses.length !== queries.length) return finding;
    const { fixed, blocked } = simulationSections(
      input.plan,
      semester,
      courses,
      {},
    );
    if (blocked.size) {
      attempt.reason = "lock";
      return finding;
    }
    const campuses = Object.fromEntries(
      queries.map((q) => [keyOf(q), q.campus]),
    );
    const heavy = queries
      .filter(
        (q) =>
          student.load(keyOf(q), index.at(keyOf(q), term, q.campus as Campus))
            .heavy,
      )
      .map(keyOf);
    for (let pass = 0; ; pass++) {
      const schedule = await simulate(
        courses,
        fixed,
        preferences,
        signal,
        publication,
      );
      signal.throwIfAborted();
      if (
        !validateSimulation(schedule, {
          courses,
          fixed,
          preferences,
          context: {},
        })
      ) {
        attempt.reason = "meeting";
        return finding;
      }
      const report = schedule.report;
      const bounded = report.outputTruncated || report.limitedBy.length > 0;
      result.limited ||= bounded;
      if (main) result.evidence = report.evidence;
      const linked = ["verified", "not_needed"].includes(
        report.evidence.linkage,
      );
      if (
        linked &&
        courses.every(dated) &&
        !bounded &&
        report.result === "infeasible" &&
        ["exhaustive", "bound"].includes(report.proof)
      ) {
        attempt.status = attempt.reason = "conflict";
        result.exclusions.push({
          codes,
          publication,
          version: studyStamp([
            identity,
            preferences,
            fixed,
            publication,
            courses.map((c) => [c.courseId, c.sections.map(sectionIdentity)]),
          ]),
        });
        return finding;
      }
      attempt.reason = "meeting";
      if (
        !linked ||
        report.result !== "feasible" ||
        report.proof !== "witness" ||
        schedule.incomplete.length ||
        schedule.unavailable.length
      )
        return finding;
      const ranked = rank(schedule, request, campuses, heavy, now());
      const best = ranked[0];
      if (!best) return finding;
      finding.work = best.work;
      if (!best.time) return finding;
      if (best.work.status !== "meets") {
        attempt.reason = "work";
        return finding;
      }
      const eligible = ranked
        .filter((x) => x.time && x.work.status === "meets")
        .map((x) => x.a);
      const pending = pendingSeats(
        courses,
        { ...schedule, alternatives: eligible },
        pass < 2 ? seatReadLimit - limits.seatReads : 0,
      );
      result.limited ||= pending.limited;
      if (!pending.requests.length) {
        const { a, work, seat, timestamps } = best;
        attempt.seat = seat;
        const when = Math.min(...timestamps);
        if (main) {
          if (Number.isFinite(when))
            result.checkedAt = result.seatAsOf = new Date(when).toISOString();
          result.evidence = {
            ...a.evidence,
            seat: seat === "stale" ? "unknown" : seat,
          };
        }
        if (seat !== "open") {
          attempt.reason = "seat";
          return finding;
        }
        attempt.status = finding.status = "confirmed";
        attempt.reason = "ok";
        finding.classes = classLabels(a.choices);
        if (main) {
          result.sections = a.choices.flatMap((c) =>
            c.sections.map((s) => ({
              code: c.key,
              campus: campuses[c.key],
              classNumber: s.classNumber,
              component: s.component,
              session: s.sessionCode,
            })),
          );
          result.components = result.sections.map((s) => s.component);
          const signature = JSON.stringify([
            publication,
            campuses,
            work,
            a.choices.map((c) => [
              c.key,
              c.sections.map((s) => [
                sectionIdentity(s),
                { ...s.availability, fetchedAt: undefined },
              ]),
            ]),
          ]);
          revision.set(result, { version, signature, timestamps });
        }
        return finding;
      }
      const updated = await refreshSimulationAvailability(
        pending.requests,
        signal,
        availability,
      );
      for (const batch of updated) {
        const c = courses.find(
          (c) =>
            c.subject === batch.subject &&
            c.catalogNumber === batch.catalogNumber,
        )!;
        const rows = new Map(batch.sections.map((s) => [s.classNumber, s]));
        c.sections = c.sections.map((s) => rows.get(s.classNumber) ?? s);
        limits.seatReads += batch.sections.length;
      }
    }
  }
  for (let i = 0; i < plans.length; i += 4) {
    for (const p of plans.slice(i, i + 4)) {
      signal.throwIfAborted();
      const finding = await evaluate(p);
      if (p === preview) Object.assign(result, finding);
      else result.alternatives.push(finding);
    }
  }
  if (result.work) {
    const { attendanceDaysByWeek, freeDays, exceptions, travelIssues } =
      result.work;
    Object.assign(result, {
      attendanceDaysByWeek,
      freeDays,
      exceptions,
      travelIssues,
    });
  }
  result.alternatives.sort(
    (a, b) =>
      Number(b.status === "confirmed") - Number(a.status === "confirmed") ||
      (a.work && b.work ? compareWork(a.work, b.work) : 0),
  );
  return result;
}

/** Project only a checked, published term. Do not mutate the worker result. */
export function sectionPortfolio(
  portfolio?: StudyPortfolio,
  check?: StudySectionCheck,
): StudyPortfolio | undefined {
  if (!portfolio || !check) return portfolio;
  const known = [check, ...check.alternatives].filter(
    (x) => x.status === "confirmed" && x.work?.status === "meets",
  );
  const best = known.toSorted((a, b) => compareWork(a.work!, b.work!))[0];
  return {
    ...portfolio,
    options: portfolio.options.map((o) => {
      const match = known.find((m) => m.scenarioId === o.scenarioId);
      if (!match?.work) return o;
      return {
        ...o,
        metrics: {
          ...o.metrics,
          workdays: match.work.peakCampusDays,
          workTerm: check.term,
        },
        objectives:
          known.length > 1 &&
          match === best &&
          known.some((other) => compareWork(best.work!, other.work!) < 0)
            ? [...o.objectives, "work"]
            : o.objectives,
      };
    }),
  };
}
export async function recheckStudySections(
  input: StudyInput,
  p: StudyPlan,
  check: StudySectionCheck,
  services: Services,
) {
  const prev = revision.get(check),
    now = services.now ?? Date.now;
  if (
    !prev ||
    check.status !== "confirmed" ||
    prev.version !== scope(input, p, check.term, check.request) ||
    prev.timestamps.some((t) => t < now() - freshnessMs)
  )
    throw Error("changed_sections");
  const next = await checkStudySections(
    input,
    p,
    check.term,
    check.request,
    services,
  );
  const fresh = revision.get(next);
  services.signal.throwIfAborted();
  if (
    !fresh ||
    prev.signature !== fresh.signature ||
    fresh.timestamps.some((t, i) => t < prev.timestamps[i])
  )
    throw Error("changed_sections");
  return next;
}
