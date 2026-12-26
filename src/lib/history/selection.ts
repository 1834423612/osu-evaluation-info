import { campusOptions } from "../i18n.ts";
import type { HistoryCampus } from "./offerings.ts";

export const HISTORY_DETAIL_PARAMS = [
  "historyCampus",
  "historyTerm",
  "historySeason",
  "historyYear",
  "historyStrict",
  "historyView",
  "historyGlossary",
] as const;

export type HistoryPick = {
  campus?: HistoryCampus;
  term?: string;
  season?: string;
  year?: string;
  strict?: boolean;
};
export type HistoryView = "list" | "bars";
export type HistoryChart = {
  view: HistoryView;
  explain: boolean;
  setExplain: (open: boolean) => void;
  setView: (view: HistoryView) => void;
};
const campus = (value: string) =>
  campusOptions
    .find((option) => option.value === value.toLowerCase())
    ?.value.toUpperCase() as HistoryCampus | undefined;
const validTerm = /^1\d{2}[248]$/;

export function readHistoryPick(
  params: Pick<URLSearchParams, "getAll">,
): HistoryPick {
  function field(key: (typeof HISTORY_DETAIL_PARAMS)[number]) {
    const values = params.getAll(key);
    return values.length === 1 ? values[0] : "";
  }
  const term = field("historyTerm");
  const year = field("historyYear");
  const season = field("historySeason");
  const strict = field("historyStrict");
  return {
    campus: campus(field("historyCampus")),
    term: validTerm.test(term) ? term : undefined,
    year: /^20\d\d$/.test(year) ? year : undefined,
    season: /^(SP|SU|AU)$/.test(season) ? season : undefined,
    strict: /^[01]$/.test(strict) ? strict === "1" : undefined,
  };
}

export function historyPickParams(pick: HistoryPick) {
  const params = new URLSearchParams();
  if (pick.campus) params.set("historyCampus", pick.campus);
  if (pick.term) params.set("historyTerm", pick.term);
  if (pick.season && pick.season !== "all")
    params.set("historySeason", pick.season);
  if (pick.year) params.set("historyYear", pick.year);
  if (pick.strict !== undefined)
    params.set("historyStrict", pick.strict ? "1" : "0");
  return params;
}

// Keep a bounded set of explicit choices, separate from synced data and
// catalog search filters. Do not store hrefs, IDs, queries or course titles.
export const HISTORY_PICKS_KEY = "course-atlas:history-picks:v1";
type Entry = { scope: string; pick: HistoryPick };
const limit = 64;
function validScope(scope: string) {
  const parts = scope.split(":");
  return (
    parts.length === 4 &&
    /^[A-Z][A-Z0-9-]{0,19} \d{3,5}(?:\.\d{1,3})?[A-Z]{0,2}$/.test(parts[0]) &&
    /^(UGRD|GRAD|)$/.test(parts[1]) &&
    (parts[2] === "" || campus(parts[2])) &&
    validTerm.test(parts[3])
  );
}
export function readHistoryPicks(raw: string | null): Entry[] {
  if (!raw || raw.length > 24000) return [];
  try {
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values)) return [];
    return values.slice(0, limit).flatMap((entry) => {
      if (!Array.isArray(entry) || entry.length !== 2) return [];
      const [scope, query] = entry;
      if (
        typeof scope !== "string" ||
        !validScope(scope) ||
        typeof query !== "string"
      )
        return [];
      const pick = readHistoryPick(new URLSearchParams(query));
      return pick.campus ? [{ scope, pick }] : [];
    });
  } catch {
    return [];
  }
}
export function writeHistoryPick(
  raw: string | null,
  scope: string,
  pick: HistoryPick,
) {
  if (!validScope(scope) || !pick.campus) return null;
  const validated = readHistoryPick(historyPickParams(pick));
  if (!validated.campus) return null;
  const kept = readHistoryPicks(raw).filter(
    (entry) => entry.scope !== scope || entry.pick.campus !== validated.campus,
  );
  return JSON.stringify(
    [{ scope, pick: validated }, ...kept]
      .slice(0, limit)
      .map((entry) => [entry.scope, historyPickParams(entry.pick).toString()]),
  );
}
