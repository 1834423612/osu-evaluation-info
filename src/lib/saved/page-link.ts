import { FILTER_KEYS } from "../catalog/filter-keys.ts";
import { safeSearchTerm } from "../analytics/privacy.ts";
import { historyPickParams, readHistoryPick } from "../history/selection.ts";
import {
  DETAIL_VIEWS_BY_TAB,
  parseCourseView,
} from "../preferences/course-views.ts";
import type { CatalogCourse } from "../catalog/types.ts";
const allowed = new Set([
  ...FILTER_KEYS,
  "department",
  "school",
  "identity",
  "type",
  "kind",
  "days",
  "from",
  "to",
  "searchMode",
  "q",
  "term",
  "campus",
  "subject",
  "course",
  "detailTab",
  "focusSection",
  "ratingSource",
  "ratingInstructor",
  "sort",
  "career",
]);
function copyDetailViews(source: URLSearchParams, target: URLSearchParams) {
  if (!source.get("course") || source.getAll("detailTab").length !== 1) return;
  const tab = parseCourseView("detailTab", source.get("detailTab"));
  if (!tab) return;
  if (tab === "history")
    for (const [key, value] of historyPickParams(readHistoryPick(source)))
      target.set(key, value);
  const controls =
    tab === "history"
      ? (["historyView", "historyGlossary"] as const)
      : DETAIL_VIEWS_BY_TAB[tab];
  for (const key of controls) {
    const values = source.getAll(key);
    const value =
      values.length === 1 ? parseCourseView(key, values[0]) : undefined;
    if (value) target.set(key, value);
  }
}
export function pageShareHref(value: string) {
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\"))
    throw new Error("Unsupported link");
  const url = new URL(value, "https://share.invalid");
  if (
    url.origin !== "https://share.invalid" ||
    !/^\/(?:$|rmp(?:\/\d+)?|updates|reference|methodology|popular)\/?$/.test(
      url.pathname,
    )
  )
    throw new Error("Unsupported page");
  const params = new URLSearchParams();
  for (const key of allowed) {
    if (
      key === "ratingInstructor" &&
      (!url.searchParams.get("course") ||
        url.searchParams.get("detailTab") !== "ratings")
    )
      continue;
    const v = url.searchParams.get(key);
    if (v && v.length <= 320) {
      if (key === "q" && safeSearchTerm(v) === "[redacted]")
        throw new Error("Invalid query");
      params.set(key, v);
    }
  }
  copyDetailViews(url.searchParams, params);
  const query = params.toString();
  return (
    url.pathname +
    (query ? "?" + query : "") +
    (url.pathname === "/reference" && /^#[a-z][a-z0-9-]{0,70}$/.test(url.hash)
      ? url.hash
      : "")
  );
}
export function courseShareHref(course: CatalogCourse, current = "") {
  const source = new URLSearchParams(current),
    params = new URLSearchParams({
      q: course.subject + " " + course.catalogNumber,
      course: course.id,
      term: course.termCode,
      campus: course.campusCode.toLowerCase(),
    });
  if (source.get("course") === course.id) {
    copyDetailViews(source, params);
    for (const key of [
      "detailTab",
      "focusSection",
      "ratingSource",
      "ratingInstructor",
    ]) {
      const value = source.get(key);
      if (value) params.set(key, value);
    }
  }
  return pageShareHref("/?" + params);
}
