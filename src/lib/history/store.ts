"use client";
import { browserUuid } from "../uuid";
import {
  browserStorage,
  initializeBrowserStorage,
} from "../preferences/browser-storage";
import { createSampleHistory } from "../development/history";
import { isDevSandbox } from "../development/sandbox";
import { debugFlag } from "../debug/flags";
import { withSavedMutation } from "../saved/mutations";
import {
  HISTORY_PICKS_KEY,
  readHistoryPicks,
  writeHistoryPick,
  type HistoryPick,
} from "./selection";
import {
  HISTORY_ENABLED_KEY,
  HISTORY_EVENT,
  HISTORY_KEY,
  parseHistory,
  mergeHistory,
  historyReplayHref,
  searchHistorySnapshot,
  type HistoryEntry,
} from "./model";
const empty: HistoryEntry[] = [];
// Choose one destination per page. A pending mutation cannot cross over to
// persistent storage when the tester turns the sample off and reloads.
let sample: ReturnType<typeof createSampleHistory> | null | undefined;
export function usingSampleHistory() {
  if (process.env.NODE_ENV !== "development" || typeof window === "undefined")
    return false;
  if (sample === undefined) {
    initializeBrowserStorage();
    sample =
      isDevSandbox() && debugFlag("sampleHistory") && !debugFlag("factory")
        ? createSampleHistory()
        : null;
  }
  return sample !== null;
}
function historyStorage(kind: "local" | "session" = "local") {
  return usingSampleHistory() && sample ? sample : browserStorage(kind);
}
let raw: string | null | undefined,
  cache = empty;
export function subscribeHistory(fn: () => void) {
  window.addEventListener(HISTORY_EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(HISTORY_EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}
export function readHistory() {
  try {
    const value = historyStorage().getItem(HISTORY_KEY);
    if (value !== raw) {
      raw = value;
      cache = parseHistory(value);
    }
    return cache;
  } catch {
    return empty;
  }
}
export function historyEnabled() {
  try {
    return historyStorage().getItem(HISTORY_ENABLED_KEY) !== "false";
  } catch {
    return false;
  }
}
function writeHistory(items: HistoryEntry[]) {
  try {
    if (!items.length) historyStorage().removeItem(HISTORY_PICKS_KEY);
    historyStorage().setItem(HISTORY_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(HISTORY_EVENT));
    return true;
  } catch {
    return false;
  }
}
export async function editHistory(
  edit: (current: HistoryEntry[]) => HistoryEntry[],
) {
  try {
    return await withSavedMutation(() => writeHistory(edit(readHistory())));
  } catch {
    return false;
  }
}
export function setHistoryEnabled(enabled: boolean) {
  try {
    historyStorage().setItem(HISTORY_ENABLED_KEY, String(enabled));
    if (!enabled) {
      rememberSearchId(null);
      historyStorage().removeItem(HISTORY_PICKS_KEY);
    }
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch {}
}
export function savedHistoryPicks(scope: string): HistoryPick[] {
  if (!historyEnabled() || debugFlag("skipAnalytics")) return [];
  try {
    return readHistoryPicks(historyStorage().getItem(HISTORY_PICKS_KEY))
      .filter((entry) => entry.scope === scope)
      .map((entry) => entry.pick);
  } catch {
    return [];
  }
}
export function saveHistoryPick(scope: string, pick: HistoryPick) {
  if (!historyEnabled() || debugFlag("skipAnalytics")) return;
  try {
    const storage = historyStorage();
    const raw = writeHistoryPick(
      storage.getItem(HISTORY_PICKS_KEY),
      scope,
      pick,
    );
    if (raw) storage.setItem(HISTORY_PICKS_KEY, raw);
  } catch {
    // The current selection can still be kept in the URL and local state.
  }
}
export function recordHistory(item: Omit<HistoryEntry, "at">) {
  if (!historyEnabled() || debugFlag("skipAnalytics")) return;
  const entry = { ...item, at: new Date().toISOString() };
  void editHistory((current) =>
    historyEnabled() ? mergeHistory(current, entry) : current,
  );
}
// Only an opaque ID lives in the tab. Deletion, expiry and disabling recording
// therefore also invalidate restoration without leaving another copy of a query.
const LAST_SEARCH_KEY = "course-atlas:last-search-id:v1";

function rememberSearchId(id: string | null) {
  try {
    const session = historyStorage("session");
    if (id) session.setItem(LAST_SEARCH_KEY, id);
    else session.removeItem(LAST_SEARCH_KEY);
  } catch {
    // Recording still works if only session storage is unavailable.
  }
}

export function lastSearchHref() {
  try {
    if (!historyEnabled() || debugFlag("skipAnalytics")) return null;
    const id = historyStorage("session").getItem(LAST_SEARCH_KEY);
    const item =
      id &&
      readHistory().find((entry) => entry.id === id && entry.kind === "search");
    return item ? historyReplayHref(item) : null;
  } catch {
    return null;
  }
}

function searchIdentity(href: string) {
  const params = new URLSearchParams(href.slice(2));
  const q = params
    .get("q")
    ?.normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (q) params.set("q", q);
  params.set("campus", (params.get("campus") || "col").toLowerCase());
  params.set("sort", params.get("sort") || (q ? "relevance" : "subject"));
  params.delete("filters");
  params.sort();
  return params.toString();
}

export function recordSearchHistory(
  params: URLSearchParams,
  effectiveTerm: string,
) {
  if (!historyEnabled() || debugFlag("skipAnalytics")) return;
  const snapshot = searchHistorySnapshot(params, effectiveTerm);
  void editHistory((current) => {
    if (!historyEnabled()) return current;
    if (!snapshot) {
      rememberSearchId(null);
      return current;
    }
    const identity = searchIdentity(snapshot.href);
    const existing = current.find(
      (item) =>
        item.kind === "search" && searchIdentity(item.href) === identity,
    );
    const id =
      existing && /^search:[a-f0-9-]{36}$/.test(existing.id)
        ? existing.id
        : "search:" + browserUuid();
    const entry = {
      ...snapshot,
      id,
      at: new Date().toISOString(),
    };
    rememberSearchId(entry.id);
    return mergeHistory(
      existing && existing.id !== id
        ? current.filter((item) => item.id !== existing.id)
        : current,
      entry,
    );
  });
}
