import type { CatalogMeeting, CatalogSection } from "../catalog/types";
import { minuteOfDay } from "../catalog/section-filters.ts";
import { isOnlineMeeting } from "../catalog/presentation.ts";
import type { SimulationChoice } from "./simulation";

export type Slot = {
  day: number;
  start: number;
  end: number;
  from: string | null;
  to: string | null;
};
export function localDate(raw?: string | null) {
  if (!raw || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(raw)) return null;
  const date = raw.slice(0, 10),
    d = new Date(date + "T12:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === date
    ? date
    : null;
}
export function meetingSlots(meetings: CatalogMeeting[]): Slot[] {
  return meetings.flatMap((m) => {
    const start = minuteOfDay(m.startTime),
      end = minuteOfDay(m.endTime);
    if (start === null || end === null || end <= start) return [];
    const from = localDate(m.startDate),
      to = localDate(m.endDate);
    const invalid = !!(from && to && to < from);
    return [...new Set(m.days)]
      .filter((d) => Number.isInteger(d) && d >= 0 && d < 7)
      .map((day) => ({
        day,
        start,
        end,
        from: invalid ? null : from,
        to: invalid ? null : to,
      }));
  });
}
export function explicitAsync(s: CatalogSection) {
  if (s.meetings.some((m) => m.days.length || m.startTime || m.endTime))
    return false;
  // A mixed or negated mode can still require attendance. Match an
  // affirmative delivery label, not the occurrence of a single keyword.
  const affirmative = (label: string) =>
    /^(?:(?:online|distance learning|dl)\s*[-:/]?\s*)?asynchronous(?:\s*[-:/]?\s*(?:online|distance learning|dl))?$/i.test(
      label.trim(),
    );
  const mode = s.instructionMode ?? "";
  return (
    affirmative(mode) ||
    (/^(?:online|distance learning|dl)?$/i.test(mode.trim()) &&
      s.meetings.length > 0 &&
      s.meetings.every((m) => affirmative(m.location ?? "")))
  );
}
export function missingTime(s: CatalogSection) {
  return (
    !explicitAsync(s) &&
    (!s.meetings.length ||
      s.meetings.some((m) => {
        const from = localDate(m.startDate),
          to = localDate(m.endDate);
        return (
          !meetingSlots([m]).length ||
          m.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
          (!!m.startDate && !from) ||
          (!!m.endDate && !to) ||
          !!(
            from &&
            to &&
            (from > to ||
              +new Date(to) - +new Date(from) > 369 * 86400000 ||
              m.days.every((day) => dates(from, to, day).next().done))
          )
        );
      }))
  );
}
/** UTC is a container for civil date fields. No instant arithmetic across Eastern DST. */
export function* dates(from: string, to: string, day: number) {
  const cursor = new Date(from + "T12:00Z");
  cursor.setUTCDate(cursor.getUTCDate() + ((day - cursor.getUTCDay() + 8) % 7));
  for (let n = 0; n < 54; n++, cursor.setUTCDate(cursor.getUTCDate() + 7)) {
    const date = cursor.toISOString().slice(0, 10);
    if (date > to) return;
    yield date;
  }
}
export function sharedDate(a: Slot, b: Slot, closed: ReadonlySet<string>) {
  const from =
    a.from && b.from ? (a.from > b.from ? a.from : b.from) : (a.from ?? b.from);
  const to = a.to && b.to ? (a.to < b.to ? a.to : b.to) : (a.to ?? b.to);
  if (!from || !to) return null;
  for (const date of dates(from, to, a.day)) if (!closed.has(date)) return date;
  return false;
}
export function overlaps(
  a: Slot,
  b: Slot,
  buffer: number,
  closed: ReadonlySet<string>,
) {
  return (
    a.day === b.day &&
    a.start < b.end + buffer &&
    b.start < a.end + buffer &&
    sharedDate(a, b, closed) !== false
  );
}
export type Visit = {
  start: number;
  end: number;
  day: number;
  campus: boolean | null;
  location: string | null;
  key: string;
};
export function occurrences(
  choice: SimulationChoice,
  closed: ReadonlySet<string>,
) {
  const result: { date: string; visit: Visit }[] = [];
  for (const s of choice.sections)
    for (const m of s.meetings) {
      const mode = s.instructionMode ?? "";
      const location = m.location?.trim() || null;
      const campus = isOnlineMeeting(m, mode)
        ? false
        : /^(?:P|in[ -]person)$/i.test(mode) ||
            (location &&
              !/^(?:TBA|TBD|unknown|arranged|N\/?A)$/i.test(location))
          ? true
          : null;
      for (const slot of meetingSlots([m])) {
        const { from, to, start, end, day } = slot;
        const visit = { start, end, day, campus, location, key: choice.key };
        if (from && to) {
          for (const date of dates(from, to, day))
            if (!closed.has(date)) result.push({ date, visit });
        } else result.push({ date: "weekday-" + day, visit });
      }
    }
  return result;
}
export type TravelTable = {
  source: string;
  version: string;
  minutes: Record<string, Record<string, number>>;
};
export function meetingMetrics(
  rows: ReturnType<typeof occurrences>,
  travel?: TravelTable,
  buffer = 0,
) {
  const grouped = Map.groupBy(rows, (r) => r.date);
  const weeks = new Map<string, { campusDays: number; minutes: number }>();
  let travelUnknown = false,
    travelConflict = false,
    gaps = 0,
    campusDays = 0,
    longestGap = 0;
  const daily = [...grouped]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, items]) => {
      let last = 0,
        gap = 0,
        occupiedBetween = 0,
        minutes = 0,
        firstCampus = 1440,
        endCampus = 0,
        previous: Visit | undefined;
      const estimated = date.startsWith("weekday-");
      const visits = items
        .map((r) => r.visit)
        .sort((a, b) => a.start - b.start || a.end - b.end);
      for (const v of visits) {
        if (last) {
          gap += Math.max(0, v.start - last);
          longestGap = Math.max(longestGap, v.start - last);
        }
        minutes += Math.max(0, v.end - Math.max(v.start, last));
        last = Math.max(last, v.end);
        if (!v.campus) {
          if (previous) occupiedBetween += v.end - v.start;
          if (v.campus === null && travel) travelUnknown = true;
          continue;
        }
        if (previous && travel) {
          const required =
            previous.location && v.location
              ? travel.minutes[previous.location]?.[v.location]
              : undefined;
          if (required === undefined) travelUnknown = true;
          if (v.start - previous.end - occupiedBetween < (required ?? buffer))
            travelConflict = true;
        }
        occupiedBetween = 0;
        firstCampus = Math.min(firstCampus, v.start);
        endCampus = Math.max(endCampus, v.end);
        previous = v;
      }
      const day = visits[0].day;
      let week = "estimate";
      if (!estimated) {
        const monday = new Date(date + "T12:00Z");
        monday.setUTCDate(monday.getUTCDate() - day);
        week = monday.toISOString().slice(0, 10);
      }
      const workload = weeks.get(week) ?? { campusDays: 0, minutes: 0 };
      workload.minutes += minutes;
      if (endCampus) {
        workload.campusDays++;
        campusDays++;
      }
      weeks.set(week, workload);
      gaps += gap;
      return {
        date,
        day,
        estimated,
        gap,
        minutes,
        span: Math.max(0, endCampus - firstCampus),
        onCampus: !!endCampus,
        uncertain: visits.some((v) => v.campus === null),
      };
    });
  const weekly = [...weeks].map(([week, load]) => ({ week, ...load }));
  const freeWeekdays = [0, 1, 2, 3, 4].filter(
    (day) => !daily.some((d) => d.day === day && (d.onCampus || d.uncertain)),
  );
  return {
    daily,
    weekly,
    freeWeekdays,
    gaps,
    longestGap,
    campusDays,
    travelUnknown,
    travelConflict,
    peakMinutes: Math.max(0, ...weekly.map((w) => w.minutes)),
    peakDays: Math.max(0, ...weekly.map((w) => w.campusDays)),
  };
}
