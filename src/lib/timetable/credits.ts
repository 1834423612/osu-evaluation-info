import type { TimetableCourse } from "../calendar/timetable.ts";
import { text, type Locale } from "../i18n.ts";

export function creditAmount(course: TimetableCourse) {
  if (course.credits !== null) return String(course.credits);
  if (course.creditRange)
    return course.creditRange.min + "–" + course.creditRange.max;
  return "";
}

export function creditNote(course: TimetableCourse, locale: Locale) {
  if (course.creditRange) return text(locale, "Catalog range", "目录区间");
  if (course.creditSource === "catalog")
    return text(locale, "Catalog", "课程目录");
  if (course.creditSource === "record")
    return text(locale, "Record", "修读记录");
  if (course.creditSource === "reference")
    return text(locale, "Plan estimate", "规划参考");
  if (course.creditSource === "plan") return text(locale, "Plan", "规划记录");
  return text(locale, "Unconfirmed", "待核实");
}
