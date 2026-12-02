import {
  parseCourseQuery,
  type CourseQueryField,
} from "../catalog/course-query.ts";
import {
  facetLabels,
  localizedCampus,
  localizedTerm,
  text,
  type Locale,
} from "../i18n.ts";
import type { HistoryEntry } from "./model.ts";

const fieldLabels: Record<CourseQueryField, [string, string]> = {
  prereq: ["Prerequisite", "先修课程"],
  instructor: ["Instructor", "教师"],
  title: ["Course title", "课程标题"],
  subject: ["Subject", "科目代码"],
  number: ["Course number", "课程编号"],
};
const sortLabels: Record<string, [string, string]> = {
  relevance: ["Most relevant", "相关度优先"],
  subject: ["Subject A–Z", "学科 A–Z"],
  "-subject": ["Subject Z–A", "学科 Z–A"],
  catalogNumber: ["Course number ↑", "课程编号升序"],
  "-catalogNumber": ["Course number ↓", "课程编号降序"],
};
function describeTerm(value: string, locale: Locale) {
  const match = /^1(\d{2})([248])$/.exec(value);
  const season = { "2": "Spring", "4": "Summer", "8": "Autumn" };
  return localizedTerm(
    match ? season[match[2] as keyof typeof season] + " 20" + match[1] : value,
    locale,
  );
}
export function historyDescription(item: HistoryEntry, locale: Locale) {
  const params = new URLSearchParams(item.href.slice(2));
  const contextParts = item.context.split(" · ");
  const knownCampus =
    params.get("campus") ||
    (contextParts.length > 1 ? contextParts.at(-1) : "");
  const term =
    params.get("term") ||
    (contextParts[0] !== knownCampus ? contextParts[0] : "");
  const campus = knownCampus || (item.kind === "search" ? "col" : "");
  const context = [
    describeTerm(term, locale),
    campus.toLowerCase() === "all"
      ? "all"
      : campus && localizedCampus(campus, locale),
  ]
    .filter(Boolean)
    .join(" · ");
  if (item.kind === "course")
    return { title: item.title, context, details: "" };
  const q = params.get("q") ?? "";
  let title = item.title || text(locale, "Filtered courses", "筛选课程");
  const details: string[] = [];
  try {
    const parsed = parseCourseQuery(q);
    if (parsed.filters.length && item.title === q)
      title = parsed.text || text(locale, "Field search", "字段搜索");
    for (const { field, value } of parsed.filters)
      details.push(text(locale, ...fieldLabels[field]) + " " + value);
  } catch {
    // Keep the original input visible when an old query uses unsupported syntax.
  }
  for (const [key, value] of params) {
    if (key !== "campus" && key !== "term" && facetLabels[key]) {
      details.push(text(locale, ...facetLabels[key]) + " " + value);
    }
  }
  const sort = params.get("sort") || (q ? "relevance" : "subject");
  details.push(sortLabels[sort] ? text(locale, ...sortLabels[sort]) : sort);
  const mode = params.get("searchMode");
  if (mode === "live") details.push(text(locale, "Live search", "实时查询"));
  if (mode === "index")
    details.push(text(locale, "Indexed search", "索引搜索"));
  return { title, context, details: details.join(" · ") };
}
