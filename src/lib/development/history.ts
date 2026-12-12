import {
  HISTORY_KEY,
  searchHistorySnapshot,
  type HistoryEntry,
} from "../history/model.ts";

// Browser activity stays on the device. All three history keys live in this
// throwaway map until the next page load, including the last search for Back.
export function createSampleHistory(now = Date.now()) {
  const entries: HistoryEntry[] = [];
  const at = (minutes: number) =>
    new Date(now - minutes * 60_000).toISOString();
  const search = (minutes: number, criteria: string) => {
    const item = searchHistorySnapshot(new URLSearchParams(criteria));
    if (item)
      entries.push({
        ...item,
        at: at(minutes),
        id: "search:sample-" + minutes,
      });
  };
  const course = (
    minutes: number,
    code: string,
    title: string,
    term: string,
    campus: string,
  ) => {
    const course = [term, code.replace(" ", "-"), campus.toUpperCase()].join(
      "-",
    );
    const params = new URLSearchParams({
      q: code,
      term,
      campus,
      course,
      detailTab: "sections",
    });
    entries.push({
      id: "course:" + course,
      kind: "course",
      title: code + " · " + title,
      context: term + " · " + campus,
      href: "/?" + params,
      at: at(minutes),
    });
  };
  course(3, "CSE 2221", "Software I: Software Components", "1272", "col");
  search(8, "q=CSE+2221&term=1272&campus=col");
  search(24, "subject=MATH&term=1268&campus=col");
  course(1452, "MATH 1151", "Calculus I", "1268", "col");
  search(1458, "q=Calculus&term=1268&campus=col");
  course(4220, "PSYCH 1100", "Introduction to Psychology", "1272", "mns");
  search(4226, "q=PSYCH+1100&term=1272&campus=mns");
  course(10132, "ART 2100", "Beginning Drawing", "1272", "col");
  search(10147, "q=Drawing&term=1272&campus=col");

  const items = new Map([[HISTORY_KEY, JSON.stringify(entries)]]);
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  } satisfies Pick<Storage, "getItem" | "setItem" | "removeItem">;
}
