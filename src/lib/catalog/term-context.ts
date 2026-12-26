import { newYorkDate } from "../calendar/dates.ts";
import type { Locale } from "../i18n.ts";
import type { CatalogCourse } from "./types.ts";

// First instructional day through the last scheduled full-term exam, inclusive.
// https://registrar.osu.edu/academic-calendar/academic-calendar-5-year-view-2023-2028/
// These dates describe the academic term, never seat availability or registration windows.
const terms: readonly [string, string, string][] = [
  ["1238", "2023-08-22", "2023-12-14"],
  ["1242", "2024-01-08", "2024-04-30"],
  ["1244", "2024-05-07", "2024-07-31"],
  ["1248", "2024-08-20", "2024-12-12"],
  ["1252", "2025-01-06", "2025-04-29"],
  ["1254", "2025-05-06", "2025-07-30"],
  ["1258", "2025-08-26", "2025-12-18"],
  ["1262", "2026-01-12", "2026-05-05"],
  ["1264", "2026-05-11", "2026-08-05"],
  ["1268", "2026-08-25", "2026-12-17"],
  ["1272", "2027-01-11", "2027-05-04"],
  ["1274", "2027-05-10", "2027-08-04"],
  ["1278", "2027-08-24", "2027-12-16"],
  ["1282", "2028-01-10", "2028-05-02"],
  ["1284", "2028-05-09", "2028-08-02"],
];

export function catalogTermPhase(
  term: string,
  date = new Date(),
): "past" | "current" | "next" | "future" | "unknown" {
  if (!/^1\d\d[248]$/.test(term) || !Number.isFinite(date.getTime()))
    return "unknown";
  const day = newYorkDate(date);
  const i = terms.findIndex(([code]) => code === term);
  if (i === -1) {
    const year = String(1900 + Number(term.slice(0, 3)));
    // Outside the published calendar do not infer a live term from the month.
    return year < day.slice(0, 4)
      ? "past"
      : year > day.slice(0, 4)
        ? "future"
        : "unknown";
  }
  const [, start, end] = terms[i];
  if (day > end) return "past";
  if (day >= start) return "current";
  return i > 0 && day > terms[i - 1][2] ? "next" : "future";
}

export function catalogSourceNote(
  term: string,
  mode: string | undefined,
  snapshot: string | undefined,
  archive: CatalogCourse["archive"],
  locale: Locale,
  now = new Date(),
) {
  if (!archive && mode !== "mirror") return null;
  const zh = locale === "zh";
  const phase = catalogTermPhase(term, now);
  const ended = phase === "past";
  if (!archive && !ended)
    return phase === "next"
      ? zh
        ? "下学期课程目录"
        : "Upcoming term catalog"
      : zh
        ? "课程目录"
        : "Course catalog";
  const label =
    archive?.reason === "not-in-latest-snapshot"
      ? zh
        ? "最新目录未收录 · 课程存档"
        : "Not in the latest catalog · Archived course"
      : ended
        ? zh
          ? "学期已结束 · 目录归档"
          : "Term ended · Catalog archived"
        : zh
          ? "学期目录已归档"
          : "Term catalog archived";
  const timestamp = Date.parse(archive?.snapshotAt ?? snapshot ?? "");
  if (!Number.isFinite(timestamp)) return label;
  const rendered = new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/New_York",
  }).format(timestamp);
  return label + " · " + rendered + " ET";
}
