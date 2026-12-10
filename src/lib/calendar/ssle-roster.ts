import type { AcademicDay } from "./academic.ts";
import { ssleNotices } from "./ssle.ts";

export type RosterSnapshot = { id: string; term: string; accurateAsOf: string };
export type RosterCourse = {
  campus: string;
  subject: string;
  catalogNumber: string;
  activationDate: string;
};
export type RosterRow = RosterCourse & {
  ordinal: number;
  component: string;
  classNumber: string;
  firstName: string;
  lastName: string;
  comments: string;
};
export function ssleCourseKey(
  campus: string,
  subject: string,
  catalogNumber: string,
) {
  return [campus, subject, catalogNumber]
    .map((value) => value.trim().toUpperCase())
    .join("|");
}
// The roster has no session identifier. Every session with this opening date
// must agree that the window is open, including on the closing minute.
export function openActivationDates(
  days: AcademicDay[],
  now: Date,
  term: string,
) {
  const open = new Set(
    ssleNotices(days, now, term)
      .filter((n) => n.closes)
      .map((n) => n.day.id),
  );
  const dates = new Map<string, boolean>();
  for (const day of days) {
    if (day.ssle?.term !== term || day.ssle.action !== "opens") continue;
    dates.set(day.date, dates.get(day.date) !== false && open.has(day.id));
  }
  return new Set(
    Array.from(dates)
      .filter(([, active]) => active)
      .map(([date]) => date),
  );
}
