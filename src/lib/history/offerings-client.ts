import type {
  GradeSummary,
  HistoryCampus,
  HistoryCourse,
  HistoryDetail,
  HistoryQuery,
  OfferingHistory,
} from "./offerings.ts";
import { otherGradeLabels } from "./grade-labels.ts";
import { safeHistoryUrl } from "./source-link.ts";

type Options = Pick<
  HistoryQuery,
  "from" | "through" | "excludeInferred" | "career" | "latestBefore"
>;
// A stale server can omit this extension. A malformed extension must not
// suppress the working term browser or publish an inconsistent percentage.
function validSummary(data: GradeSummary, query: HistoryQuery) {
  if (
    !data ||
    !query.latestBefore ||
    typeof data.term !== "string" ||
    !/^1\d{2}[248]$/.test(data.term) ||
    data.term >= query.latestBefore ||
    (query.from && data.term < query.from) ||
    (query.through && data.term > query.through) ||
    !Number.isSafeInteger(data.sections) ||
    data.sections < 1 ||
    !Number.isSafeInteger(data.reported) ||
    data.reported < 10 * data.sections ||
    !Array.isArray(data.sources) ||
    !data.sources.length ||
    !data.sources.every(
      (url) => typeof url === "string" && safeHistoryUrl("grade", url),
    ) ||
    typeof data.includesW !== "boolean" ||
    (!data.includesW && data.withdrawals !== null) ||
    !Array.isArray(data.otherLabels) ||
    !data.otherLabels.every((key) =>
      otherGradeLabels.some((label) => label === key),
    ) ||
    !data.bands ||
    Object.keys(data.bands).length !== 5
  )
    return false;
  const { A, B, C, D, E } = data.bands;
  const counts = [A, B, C, D, E, data.withdrawals, data.other];
  return (
    counts.every((n) => n === null || (Number.isSafeInteger(n) && n >= 0)) &&
    counts.reduce<number>((sum, n) => sum + (n ?? 0), 0) === data.reported
  );
}
export async function fetchOfferingHistory(
  query: HistoryQuery,
  signal?: AbortSignal,
): Promise<OfferingHistory> {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(12000);
  const active = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const response = await fetch("/api/catalog/history", {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(query),
    signal: active,
    cache: "no-store",
  });
  if (!response.ok) throw Error("history_unavailable");
  const result: OfferingHistory = await response.json();
  active.throwIfAborted();
  const codes = new Set(query.codes);
  if (
    result?.campus !== query.campus ||
    !result.version ||
    !Array.isArray(result.courses) ||
    result.courses.length !== codes.size ||
    result.courses.some(
      (row) => !codes.delete(row.code) || !Array.isArray(row.observations),
    )
  )
    throw Error("history_invalid");
  for (const row of result.courses) {
    const series = row.gradeSeries;
    if (
      row.gradeSummary !== undefined &&
      !validSummary(row.gradeSummary, query)
    )
      delete row.gradeSummary;

    // Series is an optional enhancement. The first release must agree
    // with the card and every subsequent term must be strictly earlier.
    if (
      series !== undefined &&
      (!row.gradeSummary ||
        row.identity === "conflict" ||
        !Array.isArray(series) ||
        series.length < 2 ||
        !series.every(
          (release, i) =>
            validSummary(release, query) &&
            (i === 0
              ? JSON.stringify(release) === JSON.stringify(row.gradeSummary)
              : release.term < series[i - 1].term),
        ))
    )
      delete row.gradeSeries;
  }
  return result;
}

export async function fetchCourseHistory(
  campus: HistoryCampus,
  code: string,
  signal?: AbortSignal,
  options?: Options,
) {
  const result = await fetchOfferingHistory(
    { ...options, campus, codes: [code], detail: true },
    signal,
  );
  return result.courses[0] as HistoryCourse<HistoryDetail>;
}

type Waiter = {
  code: string;
  signal?: AbortSignal;
  resolve: (x: HistoryCourse) => void;
  reject: (e: unknown) => void;
};
// The grade control and past-term action can subscribe to the same course.
// Group them before applying the server limit so they share one snapshot.
const queue = new Map<string, Map<string, Waiter[]>>();
async function send(
  campus: HistoryCampus,
  options: Options | undefined,
  items: Waiter[],
) {
  const controller = new AbortController();
  const listeners = items.map(({ signal, reject }) => {
    const cancel = () => {
      reject(signal?.reason);
      if (items.every((i) => i.signal?.aborted)) controller.abort();
    };
    if (signal?.aborted) cancel();
    else signal?.addEventListener("abort", cancel, { once: true });
    return () => signal?.removeEventListener("abort", cancel);
  });
  try {
    const codes = [
      ...new Set(items.filter((i) => !i.signal?.aborted).map((i) => i.code)),
    ];
    if (!codes.length) return;
    const data = await fetchOfferingHistory(
      { ...options, campus, codes },
      controller.signal,
    );
    const rows = new Map(data.courses.map((row) => [row.code, row]));
    for (const item of items)
      if (!item.signal?.aborted) item.resolve(rows.get(item.code)!);
  } catch (error) {
    for (const item of items) item.reject(error);
  } finally {
    listeners.forEach((remove) => remove());
  }
}

export function fetchCourseSummary(
  campus: HistoryCampus,
  code: string,
  signal?: AbortSignal,
  options?: Options,
): Promise<HistoryCourse> {
  const key = JSON.stringify([campus, options]);
  return new Promise((resolve, reject) => {
    let waiting = queue.get(key);
    if (!waiting) {
      const batch = new Map<string, Waiter[]>();
      waiting = batch;
      queue.set(key, batch);
      queueMicrotask(() => {
        queue.delete(key);
        const groups = Array.from(batch.values());
        for (let i = 0; i < groups.length; i += 200)
          void send(campus, options, groups.slice(i, i + 200).flat());
      });
    }
    const listeners = waiting.get(code) ?? [];
    listeners.push({ code, signal, resolve, reject });
    waiting.set(code, listeners);
  });
}
