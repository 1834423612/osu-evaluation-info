import { FILTER_KEYS } from "../catalog/filter-keys.ts";
import { safeSearchTerm } from "../analytics/privacy.ts";

export type HistoryEntry = {
  id: string;
  kind: "search" | "course";
  title: string;
  context: string;
  href: string;
  at: string;
};
export const HISTORY_KEY = "course-atlas:history:v1";
export const HISTORY_ENABLED_KEY = "course-atlas:history-enabled:v1";
export const HISTORY_EVENT = "course-atlas:history-change";
const detailKeys = [
  "course",
  "detailTab",
  "focusSection",
  "ratingSource",
  "ratingInstructor",
];
const searchKeys = [
  "q",
  "term",
  "campus",
  "subject",
  ...FILTER_KEYS,
  "meeting-days",
  "enrollment-status",
  "sort",
  "searchMode",
  "filters",
];

export function historyHref(raw: string) {
  try {
    if (typeof raw !== "string") return null;
    const url = new URL(raw, "https://local.invalid");
    if (url.origin !== "https://local.invalid" || url.pathname !== "/")
      return null;
    const params = new URLSearchParams();
    for (const key of [...searchKeys, ...detailKeys]) {
      const value = url.searchParams.get(key);
      if (!value) continue;
      if (value.length > (key === "q" ? 200 : 300)) return null;
      if (!detailKeys.includes(key) && safeSearchTerm(value) === "[redacted]")
        return null;
      if (
        /[@]|(?:token|password|secret|recovery|authorization)\s*[:=]/i.test(
          value,
        )
      )
        return null;
      params.set(key, value);
    }
    return "/?" + params;
  } catch {
    return null;
  }
}

/** Mark a replay as a complete selection, including intentionally empty facets. */
export function historyReplayHref(item: HistoryEntry) {
  const params = new URLSearchParams(item.href.slice(2));
  params.set("filters", "1");
  return "/?" + params;
}

export function searchHistorySnapshot(
  params: URLSearchParams,
  effectiveTerm = "",
) {
  const search = new URLSearchParams(params);
  for (const key of detailKeys) search.delete(key);
  const q = search.get("q")?.trim() ?? "";
  const customized = searchKeys.some((key) => {
    const value = search.get(key);
    return key !== "filters" && value && !(key === "campus" && value === "col");
  });
  const term = search.get("term") || effectiveTerm;
  if (!customized || !term) return null;
  search.set("term", term);
  if (!search.get("campus")) search.set("campus", "col");
  search.set("filters", "1");
  const href = historyHref("/?" + search);
  if (!href) return null;
  return {
    kind: "search" as const,
    title: q,
    context: [search.get("term"), search.get("campus")]
      .filter(Boolean)
      .join(" · "),
    href,
  };
}
export function parseHistory(
  raw: string | null,
  now = Date.now(),
): HistoryEntry[] {
  try {
    const values: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(values)) return [];
    const unique = new Map<string, HistoryEntry>();
    for (const item of values) {
      if (
        !item ||
        !["search", "course"].includes(item.kind) ||
        typeof item.id !== "string" ||
        item.id.length > 400 ||
        typeof item.title !== "string" ||
        typeof item.context !== "string" ||
        typeof item.at !== "string" ||
        now - Date.parse(item.at) > 90 * 86400000 ||
        !Number.isFinite(Date.parse(item.at))
      )
        continue;
      const href = historyHref(item.href);
      if (!href) continue;
      unique.set(item.id, {
        id: item.id,
        kind: item.kind,
        title: item.title.slice(0, item.kind === "search" ? 200 : 180),
        context: item.context.slice(0, 180),
        href,
        at: item.at,
      });
    }
    const sorted = [...unique.values()].sort(
      (a, b) => Date.parse(b.at) - Date.parse(a.at),
    );
    return [
      ...sorted.filter((x) => x.kind === "search").slice(0, 100),
      ...sorted.filter((x) => x.kind === "course").slice(0, 200),
    ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  } catch {
    return [];
  }
}
export function mergeHistory(
  current: HistoryEntry[],
  item: HistoryEntry,
  now = Date.now(),
) {
  return parseHistory(
    JSON.stringify([...current.filter((x) => x.id !== item.id), item]),
    now,
  );
}
