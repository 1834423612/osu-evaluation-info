import type { SimulationChoice } from "./simulation.ts";
import {
  dates,
  explicitAsync,
  localDate,
  missingTime,
  occurrences,
  type TravelTable,
  type Visit,
} from "./meeting-calendar.ts";

export type WorkRequest = {
  kind: "onsite" | "sync";
  days?: number[];
  minimum: number;
  fixed?: number[];
  sameDays?: boolean;
  travelMinutes?: number;
  heavyLimit?: number;
};
export type WorkContext = {
  campuses?: Record<string, string>;
  heavy?: string[];
  closed?: ReadonlySet<string>;
  required?: Record<string, string[]>;
  onlineOnCampus?: Record<string, string>;
  travel?: TravelTable;
  exceptions?: SimulationChoice[];
  exceptionsComplete?: boolean;
  from?: string;
  to?: string;
};
type Status = "meets" | "conflict" | "unknown";
type Conflict =
  | "fixed_days"
  | "min_free"
  | "common_days"
  | "overlap"
  | "travel"
  | "heavy_limit";
type Exception = {
  kind: "exam" | "single" | "session2";
  key: string;
  date: string;
};
type Transfer = {
  kind: "campus" | "building" | "unknown";
  date: string;
  from: string;
  to: string;
  available: number;
  required: number | null;
  conflict: boolean;
};
type Week = {
  week: string;
  onsite: number[];
  sync: number[];
  free: number[];
  heavy: number;
};
export type WorkEvidence = {
  status: Status;
  regularStatus: Status;
  exceptionsComplete: boolean;
  attendanceDaysByWeek: Week[];
  freeDays: number[];
  minimumFreeDays: number | null;
  peakCampusDays: number | null;
  peakHeavy: number | null;
  heavyCount: number;
  exceptions: Exception[];
  travelIssues: Transfer[];
  unknown: string[];
  conflicts: Conflict[];
  gapMinutes: number | null;
  eveningMinutes: number | null;
  longestContinuous: number | null;
  policy: string;
};

const sorted = (days: Iterable<number>) =>
  [...new Set(days)].sort((a, b) => a - b);
function policy(r: WorkRequest) {
  const days = r.days ?? [0, 1, 2, 3, 4],
    fixed = r.fixed ?? [];
  if (
    !["onsite", "sync"].includes(r.kind) ||
    !days.length ||
    !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 4) ||
    new Set(days).size !== days.length ||
    new Set(fixed).size !== fixed.length ||
    !fixed.every((d) => days.includes(d)) ||
    !Number.isInteger(r.minimum) ||
    r.minimum < 0 ||
    r.minimum > days.length ||
    (r.travelMinutes !== undefined &&
      (!Number.isFinite(r.travelMinutes) || r.travelMinutes < 0)) ||
    (r.heavyLimit !== undefined &&
      (!Number.isInteger(r.heavyLimit) || r.heavyLimit < 0))
  )
    throw Error("invalid_work_request");
  return { days: sorted(days), fixed: sorted(fixed) };
}
function monday(raw: string) {
  const date = new Date(raw + "T12:00Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
const validSpan = (a: string, b: string) =>
  a <= b && Date.parse(b) - Date.parse(a) <= 369 * 86400000;
type Event = Visit & {
  date: string;
  site?: string;
  exceptional: boolean;
};
function events(choices: SimulationChoice[], ctx: WorkContext) {
  const rows: Event[] = [];
  const exceptions: Exception[] = [];
  const unknown = new Set<string>(),
    regularUnknown = new Set<string>();
  const heavy = new Set<string>(),
    workloads = new Map<string, Set<string>>();
  const closed = ctx.closed ?? new Set<string>();
  let first = localDate(ctx.from),
    last = localDate(ctx.to),
    heavyUnknown = false;
  function span(from: string, to: string, key?: string) {
    if (!first || from < first) first = from;
    if (!last || to > last) last = to;
    if (!key) return;
    for (const week of dates(monday(from), to, 0)) {
      const set = workloads.get(week) ?? new Set<string>();
      set.add(key);
      workloads.set(week, set);
    }
  }
  function visit(choice: SimulationChoice, extra: boolean) {
    const { key, sections } = choice;
    function uncertain(exception = extra) {
      unknown.add(key);
      if (!exception) regularUnknown.add(key);
    }
    const remaining = sections.map((s) => s.component);
    if (!sections.length) uncertain();
    if (!extra)
      for (const name of ctx.required?.[key] ?? []) {
        const index = remaining.indexOf(name);
        if (index === -1) uncertain();
        else remaining.splice(index, 1);
      }
    const hard = !extra && ctx.heavy?.includes(key);
    if (hard) heavy.add(key);
    for (const section of sections) {
      const exam = /\b(?:finals?|exam(?:ination)?|midterm|exm)\b/i.test(
        section.component,
      );
      const second =
        /\b(?:session|sess)\s*2\b/i.test(section.session) ||
        section.sessionCode === "2";
      const async = explicitAsync(section);
      if (!async && missingTime(section)) uncertain(extra || exam);
      if (hard && !section.meetings.length) heavyUnknown = true;
      let sessionStart: string | undefined;
      const seen = new Set<string>();
      for (const meeting of section.meetings) {
        const from = localDate(meeting.startDate),
          to = localDate(meeting.endDate);
        if (!from || !to || !validSpan(from, to)) {
          if (!async) uncertain(extra || exam);
          if (hard) heavyUnknown = true;
          continue;
        }
        const single = from === to;
        span(from, to, hard ? key : undefined);
        if (async) continue;
        const exceptional = extra || exam || single;
        const part = { key, sections: [{ ...section, meetings: [meeting] }] };
        for (const { date, visit: v } of occurrences(part, closed)) {
          const identity = JSON.stringify([
            date,
            v.start,
            v.end,
            v.campus,
            v.location,
          ]);
          if (seen.has(identity)) continue;
          seen.add(identity);
          const onlineSite =
            v.campus === false ? ctx.onlineOnCampus?.[key] : undefined;
          const campus = onlineSite ? true : v.campus;
          const site = onlineSite ?? ctx.campuses?.[key] ?? section.campusCode;
          rows.push({
            ...v,
            date,
            campus,
            site,
            exceptional,
            location: onlineSite ? null : v.location,
          });
          if (exceptional)
            exceptions.push({ kind: exam ? "exam" : "single", key, date });
          if (second && (!sessionStart || date < sessionStart))
            sessionStart = date;
        }
      }
      if (sessionStart)
        exceptions.push({ kind: "session2", key, date: sessionStart });
    }
  }
  for (const key of Object.keys(ctx.required ?? {})) {
    if (!choices.some((c) => c.key === key)) {
      unknown.add(key);
      regularUnknown.add(key);
    }
  }
  for (const c of choices) visit(c, false);
  for (const c of ctx.exceptions ?? []) visit(c, true);
  const weeks =
    first && last && validSpan(first, last)
      ? [...dates(monday(first), last, 0)]
      : [];
  rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.start - b.start ||
      a.end - b.end ||
      a.key.localeCompare(b.key),
  );
  exceptions.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.key.localeCompare(b.key) ||
      a.kind.localeCompare(b.kind),
  );
  return {
    rows,
    weeks,
    workloads,
    exceptions,
    unknown,
    regularUnknown,
    heavyUnknown,
    heavyCount: heavy.size,
    empty: choices.length === 0,
  };
}
type Calendar = ReturnType<typeof events>;
// A remote class between campus visits consumes time too. Without a
// user-supplied duration or a dated route table, show a risk only.
function transfer(
  a: Event,
  b: Event,
  busy: number,
  request: WorkRequest,
  ctx: WorkContext,
): Transfer | undefined {
  const cross = a.site && b.site && a.site !== b.site;
  if (!cross && a.location && a.location === b.location) return;
  const kind = cross
    ? "campus"
    : a.location && b.location
      ? "building"
      : "unknown";
  const table = ctx.travel;
  const measured =
    table?.source && table.version && a.location && b.location
      ? table.minutes[a.location]?.[b.location]
      : undefined;
  const value = cross ? (request.travelMinutes ?? measured) : measured;
  const required =
    value != null && Number.isFinite(value) && value >= 0 ? value : null;
  const available = Math.max(0, b.start - a.end - busy);
  return {
    kind,
    date: a.date,
    from: a.key,
    to: b.key,
    available,
    required,
    conflict: required !== null && available < required,
  };
}
function measure(
  calendar: Calendar,
  request: WorkRequest,
  ctx: WorkContext,
  regular: boolean,
) {
  const { days, fixed } = policy(request);
  const unknown = new Set(regular ? calendar.regularUnknown : calendar.unknown);
  const conflicts = new Set<Conflict>();
  const rows = regular
    ? calendar.rows.filter((e) => !e.exceptional)
    : calendar.rows;
  const attendance = new Map(
    calendar.weeks.map((week) => [
      week,
      { onsite: new Set<number>(), sync: new Set<number>() },
    ]),
  );
  const travelIssues: Transfer[] = [];
  let gap = 0,
    evening = 0,
    longest = 0,
    placeUnknown = false;
  const timeUnknown = calendar.empty || unknown.size > 0;
  for (const [date, items] of Map.groupBy(rows, (v) => v.date)) {
    const week = monday(date);
    const current = attendance.get(week) ?? {
      onsite: new Set<number>(),
      sync: new Set<number>(),
    };
    attendance.set(week, current);
    let last = 0,
      start = 0,
      busy = 0,
      previous: Event | undefined;
    for (const v of items) {
      if (last && v.start < last) conflicts.add("overlap");
      if (!last || v.start > last) {
        if (last) gap += v.start - last;
        start = v.start;
      }
      evening += Math.max(0, v.end - Math.max(last, v.start, 18 * 60));
      last = Math.max(last, v.end);
      longest = Math.max(longest, last - start);
      current.sync.add(v.day);
      if (v.campus === null) {
        placeUnknown = true;
        if (request.kind === "onsite") unknown.add(v.key);
      }
      if (!v.campus) {
        if (previous) busy += v.end - v.start;
        continue;
      }
      current.onsite.add(v.day);
      if (previous) {
        const move = transfer(previous, v, busy, request, ctx);
        if (move) travelIssues.push(move);
        if (move?.conflict) conflicts.add("travel");
      }
      previous = v;
      busy = 0;
    }
  }
  const attendanceDaysByWeek = [...attendance]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, value]) => ({
      week,
      onsite: sorted(value.onsite),
      sync: sorted(value.sync),
      free: days.filter((d) => !value[request.kind].has(d)),
      heavy: calendar.workloads.get(week)?.size ?? 0,
    }));
  const shared = days.filter((d) =>
    attendanceDaysByWeek.every((w) => w.free.includes(d)),
  );
  const minimum = Math.min(
    days.length,
    ...attendanceDaysByWeek.map((w) => w.free.length),
  );
  if (fixed.some((d) => !shared.includes(d))) conflicts.add("fixed_days");
  if (minimum < request.minimum) conflicts.add("min_free");
  if (request.sameDays && shared.length < request.minimum)
    conflicts.add("common_days");
  const peak = Math.max(0, ...attendanceDaysByWeek.map((w) => w.heavy));
  const uncertain = calendar.empty || unknown.size > 0;
  if (request.heavyLimit !== undefined) {
    if (peak > request.heavyLimit) conflicts.add("heavy_limit");
    if (calendar.heavyUnknown && calendar.heavyCount > request.heavyLimit)
      for (const key of ctx.heavy ?? []) unknown.add(key);
  }
  if (uncertain) for (const week of attendanceDaysByWeek) week.free = [];
  const status: Status = conflicts.size
    ? "conflict"
    : calendar.empty || unknown.size
      ? "unknown"
      : "meets";
  return {
    status,
    attendanceDaysByWeek,
    travelIssues,
    conflicts: [...conflicts].sort(),
    unknown: [...unknown].sort(),
    peakCampusDays:
      timeUnknown || placeUnknown
        ? null
        : Math.max(0, ...attendanceDaysByWeek.map((w) => w.onsite.length)),
    freeDays: uncertain ? [] : shared,
    minimumFreeDays: uncertain ? null : minimum,
    gapMinutes: timeUnknown ? null : gap,
    eveningMinutes: timeUnknown ? null : evening,
    longestContinuous: timeUnknown ? null : longest,
    peakHeavy: calendar.heavyUnknown ? null : peak,
    heavyCount: calendar.heavyCount,
    policy: JSON.stringify([
      request.kind,
      days,
      fixed,
      request.minimum,
      !!request.sameDays,
      request.travelMinutes,
      request.heavyLimit,
    ]),
  };
}
export function workEvidence(
  choices: SimulationChoice[],
  request: WorkRequest,
  context: WorkContext = {},
): WorkEvidence {
  const calendar = events(choices, context);
  const all = measure(calendar, request, context, false);
  const regularStatus =
    calendar.exceptions.some((e) => e.kind !== "session2") ||
    calendar.unknown.size !== calendar.regularUnknown.size
      ? measure(calendar, request, context, true).status
      : all.status;
  return {
    ...all,
    regularStatus,
    exceptions: calendar.exceptions,
    exceptionsComplete: context.exceptionsComplete === true,
  };
}
export function compareWork(a: WorkEvidence, b: WorkEvidence) {
  if (a.policy !== b.policy) return 0;
  const rank = { meets: 0, unknown: 1, conflict: 2 };
  const status = rank[a.status] - rank[b.status];
  if (status) return status;
  if (a.status !== "meets" || a.exceptionsComplete !== b.exceptionsComplete)
    return 0;
  for (const field of [
    "peakCampusDays",
    "minimumFreeDays",
    "gapMinutes",
    "travel",
    "eveningMinutes",
    "longestContinuous",
    "peakHeavy",
  ] as const) {
    if (field === "travel") {
      if (
        a.travelIssues.some((i) => i.required === null) ||
        b.travelIssues.some((i) => i.required === null)
      )
        return 0;
      const total = (p: WorkEvidence) =>
        p.travelIssues.reduce(
          (minutes, move) => minutes + (move.required ?? 0),
          0,
        );
      const difference = total(a) - total(b);
      if (difference) return difference;
      continue;
    }
    const x = a[field],
      y = b[field];
    if (x === null || y === null) return 0;
    if (x !== y) return field === "minimumFreeDays" ? y - x : x - y;
  }
  return a.travelIssues.length - b.travelIssues.length;
}
