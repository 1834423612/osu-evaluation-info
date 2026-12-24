import type { CatalogCourse } from "../catalog/types.ts";
import { withoutCourseAvailability } from "../catalog/availability.ts";
import {
  matchesOffering,
  semesterCourseLookups,
  type CourseLookup,
  type PlanningCourseDetail,
} from "./course-catalog.ts";
import { simulationSections } from "./section-links.ts";
import {
  defaultSimulationPreferences,
  semesterCatalogCode,
  type simulateSchedule,
} from "./simulation.ts";
import {
  refreshSimulationAvailability,
  simulationAvailability,
} from "./simulation-availability.ts";
import {
  recommendCourses,
  type RecommendationOptions,
  type PlanningCandidate,
} from "./recommendation.ts";
import { referenceCareer } from "./reference-model.ts";
import type { SearchReport } from "./solver-status.ts";
import type { Plan } from "./model.ts";
import { semesterCampus } from "./workspace.ts";

import {
  readTermKnowledge,
  byWorkload,
  classLabels,
  type KnowledgeReader,
} from "./next-term-knowledge.ts";

type Bundle = ReturnType<typeof recommendCourses>["bundles"][number];
type Services = {
  signal: AbortSignal;
  now?: () => number;
  readKnowledge?: KnowledgeReader;
  reader: {
    read(
      query: CourseLookup,
      signal: AbortSignal,
    ): Promise<PlanningCourseDetail>;
  };
  availability: Parameters<typeof refreshSimulationAvailability>[2];
  simulate: (
    courses: CatalogCourse[],
    fixed: Record<string, string[]>,
    preferences: Parameters<typeof simulateSchedule>[2],
    signal: AbortSignal,
    publication?: string,
  ) => Promise<ReturnType<typeof simulateSchedule>>;
};
type Attempt = {
  codes: string[];
  status: "confirmed" | "review" | "conflict";
  reason: "meeting" | "missing" | "lock" | "conflict" | "seat" | "ok";
  seat: SearchReport["evidence"]["seat"] | "stale";
};
export type TermSectionPreview = {
  status: "confirmed" | "review";
  selected?: Bundle;
  attempts: Attempt[];
  limited: boolean;
  checkedAt?: string;
  classes?: string[];
  knowledge?: ReturnType<typeof byWorkload>["knowledge"];
};
const revisions = new WeakMap<
  TermSectionPreview,
  { revision: string; signature: string; timestamps: number[] }
>();
const freshnessMs = 5 * 60_000;

export function termCatalogOptions(
  courses: CatalogCourse[],
  scope: Pick<CourseLookup, "campus" | "career" | "term">,
) {
  // A relaxed catalog response can include a different location with the
  // same course code. Do not transfer its category to a home-campus class.
  return courses.flatMap((c) => {
    const code = { subject: c.subject, number: c.catalogNumber };
    return matchesOffering({ ...scope, ...code }, c) ? [code] : [];
  });
}

export function manualOfferingIdentity(course: CatalogCourse) {
  return JSON.stringify([
    course.courseId,
    course.publication,
    course.termCode,
    course.campusCode,
    course.academicCareer,
    course.sections
      .map((s) =>
        JSON.stringify([
          s.courseId ?? course.courseId,
          s.courseOfferingNumber,
          s.sessionCode,
          s.classNumber,
          s.component,
          s.instructionMode,
          s.meetings,
        ]),
      )
      .sort(),
  ]);
}
export async function verifyManualOfferings(
  plan: Plan,
  options: RecommendationOptions,
  items: PlanningCandidate[],
  services: Pick<Services, "signal" | "reader">,
) {
  const catalog = options.manualCatalog;
  if (
    !catalog?.career ||
    options.source ||
    catalog.campus !== semesterCampus(plan, options.targetTerm)
  )
    throw Error("catalog_mismatch");
  const { signal, reader } = services;
  const { campus, career } = catalog;
  const term = semesterCatalogCode(options.targetTerm);
  const queries = [
    ...semesterCourseLookups(plan, options.targetTerm).map((q) => ({
      ...q,
      career,
    })),
    ...items.map(({ subject, number }) => ({
      subject,
      number,
      campus,
      career,
      term,
    })),
  ];
  for (const query of queries) {
    signal.throwIfAborted();
    const { course } = await reader.read(query, signal);
    signal.throwIfAborted();
    if (!matchCourse(query, course, options)) throw Error("changed_offering");
  }
}

function matchCourse(
  query: CourseLookup,
  course: CatalogCourse,
  options: RecommendationOptions,
) {
  if (!matchesOffering(query, course) || course.sectionsPartial) return false;
  const key = query.subject + " " + query.number;
  if (options.source) {
    // A batch can agree internally yet come from a different release.
    // Live official responses without a published snapshot have no run id.
    if (
      course.publication !== undefined &&
      course.publication !== options.source.catalog.publication
    )
      return false;
    const offerings = options.source.catalog.offerings.filter(
      (row) =>
        row.code === key &&
        row.term === query.term &&
        row.campus === query.campus &&
        row.career === query.career,
    );
    const row = offerings[0];
    return (
      offerings.length === 1 &&
      !!row.courseId &&
      !!row.offering &&
      course.creditsMin === row.min &&
      course.creditsMax === row.max &&
      course.sections.every(
        (section) =>
          (section.courseId ?? course.courseId) === row.courseId &&
          section.courseOfferingNumber === row.offering,
      )
    );
  }
  const known = options.catalogCredits?.[key];
  return (
    !!known &&
    known.identity === manualOfferingIdentity(course) &&
    known.min === course.creditsMin &&
    known.max === course.creditsMax &&
    known.description === course.description
  );
}

// The shared availability queue starts one request every 500 ms. Keep
// time for catalog reads and worker runs within the 45 s preview deadline.
const seatReadLimit = 48;

function pendingSeats(
  courses: CatalogCourse[],
  schedule: ReturnType<typeof simulateSchedule>,
  remaining: number,
) {
  const wanted = new Map<string, Set<string>>();
  let count = 0;
  let limited = false;
  // Walk whole schedules in rank order, so the first one gets priority
  // even when one course has hundreds of competing sections.
  schedules: for (const option of schedule.alternatives) {
    if (option.evidence.meeting !== "known") continue;
    for (const { key, sections } of option.choices) {
      const ids = wanted.get(key) ?? new Set<string>();
      wanted.set(key, ids);
      for (const section of sections) {
        if (
          section.availabilityState !== "idle" ||
          ids.has(section.classNumber)
        )
          continue;
        if (count === remaining) {
          limited = true;
          break schedules;
        }
        ids.add(section.classNumber);
        count++;
      }
    }
  }
  const requests = courses.flatMap((course) => {
    const ids = wanted.get(course.subject + " " + course.catalogNumber);
    if (!ids?.size) return [];
    return [
      {
        ...course,
        sections: course.sections.filter((s) => ids.has(s.classNumber)),
      },
    ];
  });
  return { requests, limited };
}

/** Check only a small batch of distinct public offerings at once. No
 * exclusions survive a revision. Incomplete reads cannot prove a clash. */
export async function checkTermSections(
  plan: Plan,
  options: RecommendationOptions,
  services: Services,
): Promise<TermSectionPreview> {
  const { signal, reader, availability, simulate, now = Date.now } = services;
  signal.throwIfAborted();
  const revision = JSON.stringify([plan, options]);
  const semester = options.targetTerm,
    term = semesterCatalogCode(semester);
  const campus = semesterCampus(plan, semester);
  const career = options.source
    ? referenceCareer(options.source.tree.program)
    : options.manualCatalog?.career;
  const publication = options.source?.catalog.publication ?? undefined;
  const result = recommendCourses(plan, options);
  const existing = semesterCourseLookups(plan, semester);
  const loaded = new Map<string, CatalogCourse | null>();
  const attempts: Attempt[] = [];
  const preferences =
    plan.schedule.simulationPreferences?.[semester] ??
    defaultSimulationPreferences;
  const limit = 24;
  const code = (q: CourseLookup) => q.subject + " " + q.number;
  let remaining = seatReadLimit;
  let constrained =
    result.report.limitedBy.length > 0 || result.bundles.length > limit;
  const review = (limited: boolean): TermSectionPreview => ({
    status: "review",
    attempts,
    limited,
  });
  if (!career || (options.source && !publication)) return review(true);
  const evidence = await readTermKnowledge(
    options,
    services.readKnowledge,
    signal,
  );
  for (let i = 0; i < Math.min(limit, result.bundles.length); i += 4) {
    const batch = result.bundles.slice(i, i + 4);
    const requests = new Map<string, CourseLookup>();
    for (const q of existing)
      requests.set(code(q), {
        subject: q.subject,
        number: q.number,
        campus: q.campus,
        term,
        career,
      });
    for (const { items } of batch)
      for (const { subject, number, key } of items)
        requests.set(key, { subject, number, campus, term, career });
    const needed = [...requests.values()].filter((q) => !loaded.has(code(q)));
    const fetched: CatalogCourse[] = [];
    let cursor = 0;
    async function load() {
      while (cursor < needed.length) {
        signal.throwIfAborted();
        const query = needed[cursor++];
        loaded.set(code(query), null);
        try {
          const { course } = await reader.read(query, signal);
          signal.throwIfAborted();
          if (matchCourse(query, course, options)) fetched.push(course);
        } catch {
          signal.throwIfAborted();
        }
      }
    }
    await Promise.all([load(), load()]);
    signal.throwIfAborted();
    for (const course of fetched)
      loaded.set(
        course.subject + " " + course.catalogNumber,
        withoutCourseAvailability(course),
      );
    for (const bundle of batch) {
      signal.throwIfAborted();
      const codes = [
        ...existing.map(code),
        ...bundle.items.map((item) => item.key),
      ];
      const courses = codes.flatMap((key) => loaded.get(key) ?? []);
      if (courses.length !== codes.length) {
        attempts.push({
          codes,
          status: "review",
          reason: "missing",
          seat: "unknown",
        });
        continue;
      }
      const { fixed, blocked } = simulationSections(
        plan,
        semester,
        courses,
        {},
      );
      if (blocked.size) {
        attempts.push({
          codes,
          status: "review",
          reason: "lock",
          seat: "unknown",
        });
        continue;
      }
      let schedule: ReturnType<typeof simulateSchedule>;
      // Re-rank with fresh seats. A full first page can reveal another
      // candidate on the second pass. Always simulate the complete domain.
      for (let pass = 0; ; pass++) {
        schedule = await simulate(
          courses,
          fixed,
          preferences,
          signal,
          publication,
        );
        signal.throwIfAborted();
        if (
          schedule.report.result !== "feasible" ||
          !["verified", "not_needed"].includes(schedule.report.evidence.linkage)
        )
          break;
        const { requests, limited } = pendingSeats(
          courses,
          schedule,
          pass < 2 ? remaining : 0,
        );
        constrained ||= limited;
        if (!requests.length) break;
        const refreshed = await refreshSimulationAvailability(
          requests,
          signal,
          availability,
        );
        for (const batch of refreshed) {
          const course = loaded.get(batch.subject + " " + batch.catalogNumber)!;
          const seats = new Map(batch.sections.map((s) => [s.classNumber, s]));
          course.sections = course.sections.map(
            (s) => seats.get(s.classNumber) ?? s,
          );
          remaining -= batch.sections.length;
        }
      }
      const report: SearchReport = schedule.report;
      constrained ||= report.outputTruncated || report.limitedBy.length > 0;
      if (
        report.result === "infeasible" &&
        (report.proof === "exhaustive" || report.proof === "bound")
      ) {
        attempts.push({
          codes,
          status: "conflict",
          reason: "conflict",
          seat: "unknown",
        });
        continue;
      }
      if (
        report.result !== "feasible" ||
        !schedule.alternatives.some((a) => a.evidence.meeting === "known") ||
        !["verified", "not_needed"].includes(report.evidence.linkage) ||
        schedule.choices.length !== codes.length ||
        schedule.unknown.length ||
        schedule.conflicts.length ||
        schedule.unavailable.length ||
        schedule.incomplete.length
      ) {
        attempts.push({
          codes,
          status: "review",
          reason: "meeting",
          seat: "unknown",
        });
        continue;
      }
      const at = now();
      const alternatives = schedule.alternatives
        .filter((a) => a.evidence.meeting === "known")
        .map((option) => {
          const sections = option.choices.flatMap((choice) => choice.sections);
          const timestamps = sections.map((section) =>
            Date.parse(section.availability?.fetchedAt ?? ""),
          );
          const states = sections.map(simulationAvailability);
          const seat: Attempt["seat"] =
            !sections.length || states.includes("unknown")
              ? "unknown"
              : timestamps.some(
                    (value) =>
                      !Number.isFinite(value) ||
                      value < at - freshnessMs ||
                      value > at + 60_000,
                  )
                ? "stale"
                : states.includes("full")
                  ? "full"
                  : states.includes("waitlist")
                    ? "waitlist"
                    : "open";
          return { option, timestamps, seat };
        });
      const open = alternatives.filter((a) => a.seat === "open");
      if (!open.length) {
        attempts.push({
          codes,
          status: "review",
          reason: "seat",
          seat: alternatives[0].seat,
        });
        continue;
      }
      const { option, knowledge } = byWorkload(
        open.map((a) => a.option),
        evidence,
      );
      const timestamps = open.find((a) => a.option === option)!.timestamps;
      attempts.push({ codes, status: "confirmed", reason: "ok", seat: "open" });
      const selected: TermSectionPreview = {
        status: "confirmed",
        selected: bundle,
        attempts,
        limited: constrained,
        checkedAt: new Date(Math.min(...timestamps)).toISOString(),
        classes: classLabels(option.choices),
        knowledge,
      };
      const signature = JSON.stringify(
        option.choices.map((choice) => [
          choice.key,
          loaded.get(choice.key)?.publication,
          choice.sections.map((s) => [
            s.classNumber,
            s.component,
            s.sessionCode,
            s.courseId,
            s.courseOfferingNumber,
            s.instructionMode,
            s.meetings,
            s.availability?.availableSeats,
            s.availability?.enrollmentStatus,
            s.availability?.waitlistTotal,
          ]),
        ]),
      );
      revisions.set(selected, {
        revision,
        signature: JSON.stringify([signature, knowledge]),
        timestamps,
      });
      return selected;
    }
  }
  return review(constrained);
}

/** A newer equivalent official read is expected. Never accept an older,
 * expired or materially different read, even for the same course labels. */
export async function recheckTermSections(
  plan: Plan,
  options: RecommendationOptions,
  services: Services,
  preview: TermSectionPreview,
) {
  const previous = revisions.get(preview);
  if (
    !previous ||
    previous.revision !== JSON.stringify([plan, options]) ||
    previous.timestamps.some(
      (at) => at < (services.now ?? Date.now)() - freshnessMs,
    )
  )
    throw Error("changed_preview");
  const current = await checkTermSections(plan, options, services);
  const next = revisions.get(current);
  services.signal.throwIfAborted();
  if (
    !current.selected ||
    !next ||
    next.revision !== previous.revision ||
    next.signature !== previous.signature ||
    next.timestamps.some((at, i) => at < previous.timestamps[i])
  )
    throw Error("changed_sections");
  return current.selected.items;
}
