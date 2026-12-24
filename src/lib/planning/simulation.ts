import type {
  CatalogCourse,
  CatalogMeeting,
  CatalogSection,
} from "../catalog/types";
import {
  meetingSlots,
  overlaps,
  sharedDate,
  missingTime,
  meetingMetrics,
  type Slot,
} from "./meeting-calendar.ts";
export { meetingSlots } from "./meeting-calendar.ts";
import {
  courseDomain,
  searchSections,
  type Option,
  type SectionContext,
} from "./section-search.ts";
import { searchBudget } from "./solver-budget.ts";
import type { SearchReport } from "./solver-status";
import { simulationAvailability } from "./simulation-availability.ts";
export type BlockedTime = { days: number[]; start: number; end: number };
export type SimulationPreferences = {
  blocked: BlockedTime[];
  compact: boolean;
  buffer: number;
};
export const defaultSimulationPreferences: SimulationPreferences = {
  blocked: [],
  compact: true,
  buffer: 10,
};
export type SimulationChoice = { key: string; sections: CatalogSection[] };

/** Both calendar groups and section updates require a dated witness. */
export function hasScheduleWitness(
  output: ReturnType<typeof simulateSchedule>,
) {
  return (
    output.report.result === "feasible" &&
    output.report.proof === "witness" &&
    output.choices.length > 0 &&
    !output.conflicts.length &&
    !output.unknown.length &&
    !output.unavailable.length &&
    !output.metrics.daily.some((d) => d.estimated)
  );
}
export function semesterCatalogCode(term: string) {
  const match = /^(Autumn|Spring|Summer)(20\d{2})$/.exec(term);
  if (!match) throw Error("Invalid semester");
  return `1${match[2].slice(2)}${{ Spring: 2, Summer: 4, Autumn: 8 }[match[1] as "Spring" | "Summer" | "Autumn"]}`;
}
/** Credit/unassigned buckets are valid planner rows, but have no attendance session. */
export function sessionSectionsForTerm(
  course: CatalogCourse | undefined,
  term: string,
  section?: string,
) {
  if (!course || !/^(Autumn|Spring|Summer)(20\d{2})$/.test(term)) return [];
  if (course.termCode !== semesterCatalogCode(term)) return [];
  return course.sections.filter(
    (item) =>
      !section || item.section === section || item.classNumber === section,
  );
}
/** OSU can publish the same period under multiple meeting numbers within
 * one class. Keep distinct dates, rooms and any remaining days intact.
 * Never change the original catalog rows or combine different classes. */
export function simulationMeetings(meetings: CatalogMeeting[]) {
  if (meetings.length < 2) return meetings;
  const seen = new Set<string>();
  return meetings.flatMap((meeting) => {
    if (!meeting.days.length || !meeting.startTime || !meeting.endTime)
      return [meeting];
    const period = JSON.stringify([
      meeting.startTime,
      meeting.endTime,
      meeting.startDate,
      meeting.endDate,
      meeting.location?.trim() || null,
    ]);
    const days = meeting.days.filter((day) => {
      const key = period + day;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!days.length) return [];
    return [
      days.length === meeting.days.length ? meeting : { ...meeting, days },
    ];
  });
}
export function sectionGroups(course: CatalogCourse) {
  const groups = new Map<string, CatalogSection[]>();
  for (const section of course.sections) {
    const component = section.component || "Class";
    let bucket = groups.get(component);
    if (!bucket) groups.set(component, (bucket = []));
    bucket.push({ ...section, meetings: simulationMeetings(section.meetings) });
  }
  return [...groups].map(([component, sections]) => ({ component, sections }));
}
type ConflictMeeting = Slot & {
  key: string;
  classNumber: string;
  section: string;
};

export type SimulationConflict = {
  left: string;
  right: string;
  day: number;
  reason: "overlap" | "blocked" | "buffer";
  /** Exact shared minutes, or the available gap when the required buffer is missing. */
  start: number;
  end: number;
  requiredMinutes: number;
  date?: string;
  meetings: ConflictMeeting[];
};

function conflict(
  a: ConflictMeeting,
  b: Slot | ConflictMeeting,
  buffer: number,
): SimulationConflict {
  const start = Math.max(a.start, b.start);
  const end = Math.min(a.end, b.end);
  const reason = !("key" in b)
    ? "blocked"
    : start >= end
      ? "buffer"
      : "overlap";
  return {
    left: a.key,
    right: "key" in b ? b.key : "blocked",
    day: a.day,
    reason,
    start: Math.min(start, end),
    end: Math.max(start, end),
    requiredMinutes: reason === "buffer" ? buffer : 0,
    meetings: "key" in b ? [a, b] : [a],
  };
}

/** Only mark the actual session. Sibling labs and other weekdays can be valid. */
export function conflictsForMeeting(
  conflicts: SimulationConflict[],
  event: Pick<
    ConflictMeeting,
    "key" | "classNumber" | "day" | "start" | "end"
  > &
    Partial<Pick<ConflictMeeting, "from" | "to">>,
  date?: string,
) {
  return conflicts.filter(
    (item) =>
      item.day === event.day &&
      item.meetings.some(
        (slot) =>
          slot.key === event.key &&
          slot.classNumber === event.classNumber &&
          (event.from === undefined || slot.from === event.from) &&
          (event.to === undefined || slot.to === event.to) &&
          slot.start === event.start &&
          slot.end === event.end,
      ) &&
      (!date ||
        item.meetings.every(
          (slot) =>
            (!slot.from || date >= slot.from) && (!slot.to || date <= slot.to),
        )),
  );
}

export function simulationDiagnostics(
  choices: SimulationChoice[],
  preferences: SimulationPreferences,
  closed: ReadonlySet<string> = new Set(),
) {
  const conflicts: SimulationConflict[] = [];
  function add(a: ConflictMeeting, b: Slot | ConflictMeeting, buffer: number) {
    if (!overlaps(a, b, buffer, closed)) return;
    // An undated recurring block is a preference. An undated class
    // is only a weekly estimate and cannot establish a specific date.
    const date =
      a.from && a.to && (!("key" in b) || (b.from && b.to))
        ? sharedDate(a, b, closed)
        : null;
    conflicts.push({ ...conflict(a, b, buffer), ...(date ? { date } : {}) });
  }
  const previous: ConflictMeeting[] = [];
  const blocked = preferences.blocked.flatMap((b) =>
    b.days.map((day) => ({ ...b, day, from: null, to: null })),
  );
  const unknown: string[] = [];
  for (const choice of choices) {
    if (choice.sections.some(missingTime)) unknown.push(choice.key);
    const own = choice.sections.flatMap(({ meetings, classNumber, section }) =>
      meetingSlots(simulationMeetings(meetings)).map((slot) => ({
        ...slot,
        key: choice.key,
        classNumber,
        section,
      })),
    );
    for (let i = 0; i < own.length; i++) {
      const slot = own[i];
      for (let j = 0; j < i; j++) add(own[j], slot, 0);
      for (const avoid of blocked) add(slot, avoid, 0);
      for (const other of previous) add(slot, other, preferences.buffer);
    }
    previous.push(...own);
  }
  return { conflicts, unknown: [...new Set(unknown)] };
}
function describe(
  choices: SimulationChoice[],
  preferences: SimulationPreferences,
  closed: ReadonlySet<string>,
) {
  const seats = choices.flatMap(({ key, sections }) =>
    sections.map((section) => ({
      key,
      classNumber: section.classNumber,
      state: simulationAvailability(section),
    })),
  );
  return {
    choices,
    ...simulationDiagnostics(choices, preferences, closed),
    seats,
    restricted: [
      ...new Set(
        seats
          .filter((s) => s.state === "full" || s.state === "waitlist")
          .map((s) => s.key),
      ),
    ],
  };
}
type Metrics = ReturnType<typeof meetingMetrics>;
type Candidate = {
  options: Option[];
  metrics: Metrics;
  score: number[];
  id: string;
};
function compare(a: Candidate, b: Candidate) {
  for (let i = 0; i < a.score.length; i++)
    if (a.score[i] !== b.score[i]) return a.score[i] - b.score[i];
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
function evidenceFor(
  data: ReturnType<typeof describe>,
  linkage: SearchReport["evidence"]["linkage"],
): SearchReport["evidence"] {
  const seat =
    (["full", "waitlist", "unknown", "open"] as const).find((status) =>
      data.seats.some((s) => s.state === status),
    ) ?? "unknown";
  const partial = data.choices.some((c) =>
    c.sections.some(
      (s) =>
        missingTime(s) ||
        meetingSlots(s.meetings).some((slot) => !slot.from || !slot.to),
    ),
  );
  return {
    eligibility: "unknown",
    meeting:
      !data.choices.length || data.unknown.length === data.choices.length
        ? "unknown"
        : partial
          ? "partial"
          : "known",
    linkage,
    seat,
  };
}

/** Find time witnesses only. Registration eligibility is outside this search's scope. */
export function simulateSchedule(
  courses: CatalogCourse[],
  fixed: Record<string, string[]>,
  preferences: SimulationPreferences,
  ctx: SectionContext = {},
) {
  const budget = searchBudget(ctx),
    { counters, limited } = budget;
  const closed = new Set(ctx.closed);
  const keys = courses.map((c) => c.subject + " " + c.catalogNumber);
  let invalid =
    !courses.length ||
    new Set(keys).size !== keys.length ||
    new Set(courses.map((c) => c.publication)).size > 1 ||
    new Set(courses.map((c) => c.termCode).filter(Boolean)).size > 1 ||
    Object.keys(fixed).some((k) => fixed[k].length && !keys.includes(k)) ||
    !Number.isInteger(preferences.buffer) ||
    preferences.buffer < 0 ||
    preferences.blocked.some(
      (b) =>
        b.start < 0 ||
        b.end > 1440 ||
        b.start >= b.end ||
        b.days.some((day) => !Number.isInteger(day) || day < 0 || day > 6),
    );
  if (courses.length > 200) limited.add("memory");
  const domains =
    invalid || limited.size
      ? []
      : courses.map((course, i) =>
          courseDomain(
            course,
            sectionGroups(course),
            fixed[keys[i]] ?? [],
            ctx,
            closed,
            budget,
          ),
        );
  invalid ||= domains.some((d) => d.invalid);
  const unavailable = domains
    .filter((d) => d.missing || d.invalid)
    .map((d) => d.key);
  if (unavailable.length) limited.add("missing_evidence");
  const linked = domains.filter((d) => d.linked).map((d) => d.key);
  const linkage = invalid
    ? "invalid"
    : linked.length
      ? "unknown"
      : domains.some((d) => d.verified)
        ? "verified"
        : "not_needed";
  const incomplete = courses
    .filter((c) => c.sectionsPartial)
    .map((c) => c.subject + " " + c.catalogNumber);
  // Keep a diagnostic for blocked or unposted meetings. Never add it to the valid set.
  const fallback: SimulationChoice[] = [];
  let uncertain = false,
    travelConflict = false;
  const dated = domains.some((d) =>
    d.options.some((o) => o.slots.some((s) => s.from || s.to)),
  );
  for (const domain of domains) {
    const first = domain.options[0];
    if (first) fallback.push(first.choice);
    domain.options = domain.options.filter((o) => {
      if (budget.stop()) return false;
      if (dated && o.slots.some((s) => !s.from || !s.to)) uncertain = true;
      if (o.unknown) {
        uncertain = true;
        return false;
      }
      if (
        ctx.seatPolicy &&
        ctx.seatPolicy !== "any" &&
        o.seats.some(
          (s) =>
            s !== "open" &&
            !(s === "waitlist" && ctx.seatPolicy === "waitlist"),
        )
      ) {
        if (o.seats.includes("unknown")) uncertain = true;
        counters.rejected++;
        return false;
      }
      if (
        simulationDiagnostics([o.choice], preferences, closed).conflicts.length
      ) {
        counters.rejected++;
        return false;
      }
      return true;
    });
  }
  const ranked: Candidate[] = [];
  let found = 0;
  const stableOrder = keys
    .map((_, i) => i)
    .sort((a, b) => (keys[a] < keys[b] ? -1 : 1));
  function accept(options: Option[]) {
    const metrics = meetingMetrics(
      options.flatMap((o) => o.rows),
      ctx.travel,
      preferences.buffer,
    );
    if (metrics.travelConflict) {
      travelConflict = true;
      counters.rejected++;
      return;
    }
    if (
      ctx.minFreeWeekdays !== undefined &&
      metrics.freeWeekdays.length < ctx.minFreeWeekdays
    ) {
      if (metrics.daily.some((d) => d.uncertain)) uncertain = true;
      counters.rejected++;
      return;
    }
    const risk = options.reduce((n, o) => n + o.risk, 0);
    const changes = options.reduce((n, o) => n + o.changes, 0);
    const primary =
      ctx.priority === "changes"
        ? changes
        : ctx.priority === "gaps"
          ? metrics.gaps
          : ctx.priority === "campus"
            ? metrics.campusDays
            : 0;
    const score = [
      Number(metrics.daily.some((day) => day.estimated)),
      Number(metrics.travelUnknown),
      risk,
      primary,
      ...(preferences.compact ? [metrics.campusDays, metrics.gaps] : []),
      changes,
    ];
    const id = JSON.stringify(stableOrder.map((i) => options[i].identity));
    const candidate = { options, score, metrics, id };
    found++;
    if (ranked.length === 24 && compare(candidate, ranked[23]) >= 0) return;
    const index = ranked.findIndex((other) => compare(candidate, other) < 0);
    ranked.splice(index < 0 ? ranked.length : index, 0, {
      ...candidate,
      options: options.slice(),
    });
    if (ranked.length > 24) ranked.pop();
  }
  if (!invalid && domains.length && !unavailable.length && !budget.stop())
    searchSections(domains, preferences, ctx, closed, budget, accept);
  if (uncertain) limited.add("missing_evidence");
  const cancelled = !!ctx.signal?.aborted;
  const alternatives = (cancelled ? [] : ranked).map(
    ({ options, metrics, score }) => {
      const data = describe(
        options.map((o) => o.choice),
        preferences,
        closed,
      );
      const repair = {
        replaceable: 0,
        locked: 0,
        sample: ranked.length,
        lowerBound: found > ranked.length || limited.size > 0,
        minChanges: [] as number[],
      };
      for (const [i, option] of options.entries()) {
        for (const section of option.choice.sections) {
          if (fixed[option.choice.key]?.includes(section.classNumber)) {
            repair.locked++;
            continue;
          }
          let minimum = Infinity;
          for (const other of ranked) {
            if (other.options[i].choice.sections.includes(section)) continue;
            minimum = Math.min(
              minimum,
              other.options.reduce(
                (n, o, j) => n + Number(o !== options[j]),
                0,
              ),
            );
          }
          if (Number.isFinite(minimum)) {
            repair.replaceable++;
            repair.minChanges.push(minimum);
          }
        }
      }
      const nondominated = !ranked.some(
        (other) =>
          other.score.every((v, j) => v <= score[j]) &&
          other.score.some((v, j) => v < score[j]),
      );
      return {
        ...data,
        metrics,
        score,
        repair,
        nondominated,
        evidence: evidenceFor(data, linkage),
      };
    },
  );
  const diagnosticFallback =
    !alternatives.length && !cancelled && fallback.length
      ? describe(fallback, preferences, closed)
      : null;
  const best =
    alternatives[0] ?? diagnosticFallback ?? describe([], preferences, closed);
  const result = cancelled
    ? "cancelled"
    : invalid
      ? "invalid_input"
      : alternatives.length
        ? "feasible"
        : limited.size
          ? "unknown"
          : "infeasible";
  const report: SearchReport = {
    scope: "section",
    result,
    proof:
      result === "feasible"
        ? "witness"
        : result === "infeasible"
          ? "exhaustive"
          : "none",
    optimal: result === "feasible" && !limited.size,
    limitedBy: [...limited],
    outputTruncated: found > 24,
    evidence: evidenceFor(best, linkage),
    counters,
    reasons: [
      ...limited,
      ...(invalid ? ["identity_or_lock"] : []),
      ...(travelConflict ? ["travel"] : []),
      ...(linked.length ? ["check_linkage"] : []),
    ].map((code) => ({ code, scope: "section", evidenceRefs: [] })),
  };
  return {
    ...best,
    report,
    diagnosticFallback,
    alternatives,
    linked,
    unavailable,
    incomplete,
    metrics: alternatives[0]?.metrics ?? meetingMetrics([]),
    capped:
      report.outputTruncated ||
      report.limitedBy.some(
        (v) => v !== "missing_evidence" && v !== "catalog_partial",
      ),
  };
}
