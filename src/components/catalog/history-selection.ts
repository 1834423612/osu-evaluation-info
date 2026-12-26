import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { browserStorage } from "@/lib/preferences/browser-storage";
import {
  parseCourseView,
  preferredCourseView,
  saveCourseView,
} from "@/lib/preferences/course-views";
import { replaceDetailParams } from "@/lib/preferences/detail-route";
import {
  HISTORY_DETAIL_PARAMS,
  historyPickParams,
  readHistoryPick,
  type HistoryChart,
  type HistoryPick,
  type HistoryView,
} from "@/lib/history/selection";
import { saveHistoryPick, savedHistoryPicks } from "@/lib/history/store";
import type { HistoryCampus } from "@/lib/history/offerings";

// Native replaceState updates the URL immediately. Reading only the router's
// transition would temporarily put the previous matrix cell back in focus.
const changed = "course-atlas:history-selection";
function subscribe(fn: () => void) {
  window.addEventListener("popstate", fn);
  window.addEventListener(changed, fn);
  return () => {
    window.removeEventListener("popstate", fn);
    window.removeEventListener(changed, fn);
  };
}
const currentQuery = () => window.location.search;
const serverQuery = () => "";

function writeRoute(
  params: URLSearchParams,
  pick: HistoryPick,
  view: HistoryView,
  glossary?: "open" | "closed",
) {
  for (const key of HISTORY_DETAIL_PARAMS) params.delete(key);
  for (const [key, value] of historyPickParams(pick)) params.set(key, value);
  params.set("historyView", view);
  if (glossary) params.set("historyGlossary", glossary);
  replaceDetailParams(params);
  window.dispatchEvent(new Event(changed));
}

export function useHistorySelection(
  courseId: string,
  scope: string,
  initial?: HistoryCampus,
) {
  const search = useSyncExternalStore(subscribe, currentQuery, serverQuery);
  const query = useMemo(() => new URLSearchParams(search), [search]);
  // The planner also embeds this reader without a catalog detail route.
  const routed =
    query.get("course") === courseId && query.get("detailTab") === "history";
  const [picks, setPicks] = useState(() => savedHistoryPicks(scope));
  const [preference, setPreference] = useState(() =>
    preferredCourseView("historyView", null, browserStorage),
  );
  const link: HistoryPick = routed ? readHistoryPick(query) : {};
  const campus = link.campus ?? picks[0]?.campus ?? initial;
  const remembered = picks.find((p) => p.campus === campus);
  const pick: HistoryPick = {
    campus,
    strict: link.strict ?? remembered?.strict ?? false,
    term: link.term ?? remembered?.term,
    // A specific link must not be hidden by an unrelated stored filter.
    year: link.year ?? (link.term ? undefined : remembered?.year),
    season: link.season ?? (link.term ? undefined : remembered?.season),
  };
  const [definitions, setDefinitions] = useState(() =>
    preferredCourseView("historyGlossary", null, browserStorage),
  );
  const linkedDefinitions = routed ? query.getAll("historyGlossary") : [];
  const glossary =
    (linkedDefinitions.length === 1
      ? parseCourseView("historyGlossary", linkedDefinitions[0])
      : undefined) ?? definitions;
  const linkedViews = routed ? query.getAll("historyView") : [];
  const linkedView =
    linkedViews.length === 1
      ? parseCourseView("historyView", linkedViews[0])
      : undefined;
  const view: HistoryView = linkedView ?? preference ?? "list";

  // Pin the reopened choice to this browser history entry. A later tab or
  // a second window may change the device default before Back or Reload.
  useEffect(() => {
    if (
      !routed ||
      (!remembered && !preference && !definitions) ||
      HISTORY_DETAIL_PARAMS.some((key) => query.has(key))
    )
      return;
    const params = new URLSearchParams(window.location.search);
    if (params.toString() === query.toString())
      writeRoute(
        params,
        remembered ?? { campus: initial },
        preference ?? "list",
        definitions,
      );
  }, [query, routed, remembered, preference, initial, definitions]);

  function updateUrl(
    next: HistoryPick,
    nextView: HistoryView,
    nextGlossary = glossary,
  ) {
    if (!routed) return;
    const params = new URLSearchParams(window.location.search);
    if (
      params.get("course") !== courseId ||
      params.get("detailTab") !== "history"
    )
      return;
    writeRoute(params, next, nextView, nextGlossary);
  }
  function select(next: HistoryPick) {
    saveHistoryPick(scope, next);
    setPicks((current) => [
      next,
      ...current.filter((p) => p.campus !== next.campus),
    ]);
    updateUrl(next, view);
  }
  function chart(active: HistoryPick): HistoryChart {
    return {
      view,
      explain: glossary === "open",
      setExplain(open) {
        const value = saveCourseView(
          "historyGlossary",
          open ? "open" : "closed",
          browserStorage,
        );
        if (!value) return;
        setDefinitions(value);
        updateUrl(active, view, value);
      },
      setView(next) {
        const value = saveCourseView("historyView", next, browserStorage);
        if (!value) return;
        setPreference(value);
        updateUrl(active, value);
      },
    };
  }
  return {
    pick,
    remembered,
    select,
    chart,
    changeCampus(next: HistoryCampus) {
      select(picks.find((p) => p.campus === next) ?? { campus: next });
    },
  };
}
export type HistorySelection = ReturnType<typeof useHistorySelection>;
