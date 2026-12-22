import type { Timetable, TimetableMeeting } from "../calendar/timetable.ts";
import { isNoClassDate } from "../calendar/academic.ts";
import { timetableLanes } from "../planning/timetable.ts";
import type { Locale } from "../i18n.ts";

// Work in Eastern wall dates supplied by the roster. Adding 24 hours to an
// instant near the March/November offset change can skip or repeat a date.
const dayMs = 86_400_000;
export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(date + "T12:00Z") + days * dayMs)
    .toISOString()
    .slice(0, 10);
}
export function weekOf(date: string) {
  return shiftDate(date, -((new Date(date + "T12:00Z").getUTCDay() + 6) % 7));
}
export function dayIndex(date: string) {
  return (new Date(date + "T12:00Z").getUTCDay() + 6) % 7;
}
export function weekRange(date: string, locale: Locale) {
  const format = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
  const show = (date: string) => new Date(date + "T12:00Z");
  return format.formatRange(show(date), show(shiftDate(date, 6)));
}
export function weekStarts(table: Timetable) {
  const dates: string[] = [];
  const last = weekOf(table.end);
  for (
    let d = weekOf(table.start);
    d <= last && dates.length < 55;
    d = shiftDate(d, 7)
  )
    dates.push(d);
  return dates;
}
export const clockTime = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
export const timeSlot = ({ start, end }: { start: number; end: number }) =>
  clockTime(start) + "–" + clockTime(end);
export const weekdayNames = (locale: Locale) =>
  locale === "zh"
    ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// The accent, text and tint are shared by the on-screen blocks and export.
export const inks = [
  ["#167a73", "#105751", "#ddf5ed"],
  ["#5955be", "#383481", "#ebe9ff"],
  ["#b55517", "#883805", "#ffebd6"],
  ["#296bb3", "#194e85", "#dfedff"],
  ["#af416a", "#8b274e", "#fce4ef"],
  ["#578024", "#33570c", "#e9f5d6"],
  ["#9a4ba5", "#672477", "#f5e4f8"],
  ["#18798c", "#075569", "#d8f1f7"],
];

export function courseInk(table: Timetable, code: string, campus: string) {
  const pos = table.courses.findIndex(
    (c) => c.code === code && c.campus === campus,
  );
  return inks[Math.max(0, pos) % inks.length];
}
export function timetableWeek(table: Timetable, monday: string) {
  const dates = Array.from({ length: 7 }, (_, n) => shiftDate(monday, n));
  const closed = dates.map((d) => isNoClassDate(d, table.holidays));
  const meetings = timetableLanes(
    table.meetings
      .filter((m) => dates.includes(m.date) && !closed[dayIndex(m.date)])
      .map((m: TimetableMeeting & { weeks?: number[] }, i) => ({
        ...m,
        id: String(i),
        day: dayIndex(m.date),
      })),
  );
  const days = meetings.some((m) => m.day > 4) ? 7 : 5;
  const start = Math.max(
    0,
    Math.floor(Math.min(480, ...meetings.map((m) => m.start)) / 60) * 60,
  );
  const end = Math.min(
    1440,
    Math.ceil(Math.max(960, ...meetings.map((m) => m.end)) / 60) * 60,
  );
  const busy = meetings.reduce((s, m) => s + m.end - m.start, 0);
  return { monday, dates, meetings, start, end, days, closed, busy };
}
// Overlay classes on the same weekday for a semester handout. Never pick a
// representative week: a Monday holiday or a late-start lab would disappear.
export function termPattern(table: Timetable) {
  const monday = weekOf(table.start);
  const grouped = new Map<
    string,
    { meeting: TimetableMeeting; weeks: Set<number> }
  >();
  for (const m of table.meetings) {
    if (
      m.date < table.start ||
      m.date > table.end ||
      isNoClassDate(m.date, table.holidays)
    )
      continue;
    const day = dayIndex(m.date);
    const key = JSON.stringify([
      m.code,
      m.campus,
      day,
      m.start,
      m.end,
      m.online,
      m.location,
      m.classNumber,
      m.section,
    ]);
    let block = grouped.get(key);
    if (!block) {
      block = {
        meeting: { ...m, date: shiftDate(monday, day) },
        weeks: new Set(),
      };
      grouped.set(key, block);
    }
    block.weeks.add(
      1 + Math.floor((Date.parse(m.date) - Date.parse(monday)) / (7 * dayMs)),
    );
  }
  return timetableWeek(
    {
      ...table,
      holidays: [],
      meetings: Array.from(grouped.values(), ({ meeting, weeks }) => ({
        ...meeting,
        weeks: [...weeks].sort((a, b) => a - b),
      })),
    },
    monday,
  );
}
export function teachingWeeks(numbers: number[], locale: Locale) {
  const runs: string[] = [];
  for (let i = 0; i < numbers.length; i++) {
    const first = numbers[i];
    while (numbers[i + 1] === numbers[i] + 1) i++;
    runs.push(first === numbers[i] ? String(first) : first + "–" + numbers[i]);
  }
  return locale === "zh"
    ? "第 " + runs.join("、") + " 周"
    : "W" + runs.join(", ");
}
export type Week = ReturnType<typeof timetableWeek>;
export type Block = Week["meetings"][number];

// The URL of a static week contains Monday and merged busy intervals only.
// It never serializes course numbers, locations, personal labels or tokens.
function busyRuns(week: Week) {
  const runs: { day: number; start: number; end: number }[] = [];
  for (const { day, start, end } of week.meetings) {
    const prev = runs.at(-1);
    if (prev && day === prev.day && start <= prev.end)
      prev.end = Math.max(end, prev.end);
    else runs.push({ day, start, end });
  }
  return runs;
}
export function exportWeek(
  table: Timetable,
  monday: string,
  wholeTerm: boolean,
  busyOnly: boolean,
): Week {
  const week = wholeTerm ? termPattern(table) : timetableWeek(table, monday);
  if (!busyOnly) return week;
  const meetings = busyRuns(week).map(({ day, start, end }, index) => ({
    day,
    id: String(index),
    date: week.dates[day],
    start,
    end,
    lane: 0,
    lanes: 1,
    code: "",
    campus: "",
    classNumber: "",
    section: "",
    component: "",
    mode: "",
    location: "",
    online: false,
    session: "",
    instructors: [],
    weeks: undefined,
  }));
  return { ...week, meetings };
}
export function busyFragment(week: Week) {
  const runs = busyRuns(week);
  if (!runs.length || runs.length > 100) return null;
  return [
    "1",
    week.monday,
    ...runs.map((r) => [r.day, r.start, r.end].join("-")),
  ].join(".");
}
export function readBusy(value: string): Timetable {
  const invalid = () => new Error("Invalid week");
  if (value.length > 1600) throw invalid();
  const [v, date, ...slots] = value.split(".");
  if (
    v !== "1" ||
    !/^20\d{2}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    date !== weekOf(date) ||
    !slots.length ||
    slots.length > 100
  )
    throw invalid();
  const meetings: TimetableMeeting[] = slots.map((part) => {
    if (!/^[0-6]-\d{1,4}-\d{1,4}$/.test(part)) throw invalid();
    const [day, start, end] = part.split("-").map(Number);
    if (start >= end || end > 1440) throw invalid();
    return {
      code: "",
      campus: "",
      classNumber: "",
      section: "",
      component: "",
      mode: "",
      online: false,
      location: "",
      instructors: [],
      session: "",
      date: shiftDate(date, day),
      start,
      end,
    };
  });
  const table: Timetable = {
    term: "",
    start: date,
    end: shiftDate(date, 6),
    courses: [],
    meetings,
    unscheduled: [],
    holidays: [],
    academicAvailable: false,
  };
  if (busyFragment(timetableWeek(table, date)) !== value) throw invalid();
  return table;
}
