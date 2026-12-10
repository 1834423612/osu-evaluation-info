import { z } from "zod";
import type { AcademicDay } from "./academic.ts";
import { newYorkDate, newYorkTime } from "./dates.ts";
import { semesterCatalogCode } from "../planning/simulation.ts";

export const ssleMetadataSchema = z.object({
  term: z.string().regex(/^(Spring|Summer|Autumn) 20\d{2}$/),
  session: z.string().max(160),
  action: z.enum(["opens", "closes", "reports"]),
  time: z
    .string()
    .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  timeZoneLabel: z.string().max(32).nullable(),
  sourceUrl: z.url().startsWith("https://registrar.osu.edu/"),
});
export type SsleMetadata = z.infer<typeof ssleMetadataSchema>;
type SsleDay = AcademicDay & { ssle: SsleMetadata };
type Notice = {
  phase: "open" | "closing" | "reports";
  day: SsleDay;
  closes?: SsleDay;
};

export function ssleTermLabel(term: string, locale: "en" | "zh") {
  if (locale === "en") return term;
  return term.replace(
    /^(Spring|Summer|Autumn) (\d+)$/,
    (_, season: string, year: string) =>
      year +
      " " +
      ({ Spring: "春季", Summer: "夏季", Autumn: "秋季" }[season] ?? season),
  );
}
export function ssleSessionLabel(session: string, locale: "en" | "zh") {
  if (locale === "en") return session;
  return session
    .replace(/^Full (?:Summer |Autumn |Spring )?Term$/i, "全学期")
    .replace(/^(\d+)[- ]week Session (\d+)$/i, "$1 周时段 $2");
}

/** Honor an explicit standard/daylight abbreviation; otherwise use the campus clock. */
export function ssleInstant(day: SsleDay) {
  const { time, timeZoneLabel } = day.ssle;
  if (!time) return null;
  const zone = timeZoneLabel?.toUpperCase();
  const standard = zone === "EST" || zone === "EASTERN STANDARD TIME";
  if (standard || zone === "EDT" || zone === "EASTERN DAYLIGHT TIME")
    return new Date(
      day.date + "T" + time + (standard ? ":00-05:00" : ":00-04:00"),
    ).toISOString();
  const [hour, minute] = time.split(":").map(Number);
  return newYorkTime(day.date, hour * 60 + minute);
}

export function ssleNotices(
  days: AcademicDay[],
  now: Date,
  term?: string,
): Notice[] {
  const today = newYorkDate(now);
  const timestamp = now.getTime();
  const scoped = days.filter(
    (day): day is SsleDay =>
      !!day.ssle &&
      (!term ||
        term === day.ssle.term ||
        term === semesterCatalogCode(day.ssle.term.replace(" ", ""))),
  );
  const ends = new Map(
    scoped
      .filter((day) => day.ssle.action === "closes")
      .map((day) => [day.ssle.term + "|" + day.ssle.session, day]),
  );
  const result: Notice[] = [];
  for (const day of scoped) {
    if (day.ssle.action === "reports") {
      if (today === day.date) result.push({ phase: "reports", day });
      continue;
    }
    if (day.ssle.action !== "opens") continue;
    const closes = ends.get(day.ssle.term + "|" + day.ssle.session);
    if (!closes) continue;
    const opening = ssleInstant(day),
      closing = ssleInstant(closes);
    // Date-only starts have no verified opening hour. From the next day the window is certain.
    if (opening ? timestamp < Date.parse(opening) : today <= day.date) continue;
    const endExclusive = closing
      ? Date.parse(closing) + 60_000
      : Date.parse(newYorkTime(closes.date, 1440));
    if (timestamp >= endExclusive) continue;
    result.push({
      phase: endExclusive - timestamp <= 48 * 3600_000 ? "closing" : "open",
      day,
      closes,
    });
  }
  return result.sort((a, b) =>
    (a.closes?.date ?? a.day.date).localeCompare(b.closes?.date ?? b.day.date),
  );
}

export function ssleDateLabel(day: SsleDay, locale: "en" | "zh") {
  const { time, timeZoneLabel } = day.ssle;
  // Format the published wall time without converting it to the reader's zone.
  const label = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(time && { hour: "numeric", minute: "2-digit" }),
  }).format(new Date(day.date + "T" + (time ?? "00:00") + ":00Z"));
  return time
    ? label + " " + (timeZoneLabel ?? (locale === "en" ? "ET" : "美东时间"))
    : label;
}
