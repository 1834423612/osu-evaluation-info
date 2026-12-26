import type {
  HistoryCampus,
  HistoryCourse,
  HistoryDetail,
  HistoryQuery,
  OfferingHistory,
} from "./offerings.ts";

type Options = Pick<
  HistoryQuery,
  "from" | "through" | "excludeInferred" | "career" | "latestBefore"
>;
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
const queue = new Map<string, Waiter[]>();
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
      const batch: Waiter[] = [];
      waiting = batch;
      queue.set(key, batch);
      queueMicrotask(() => {
        queue.delete(key);
        for (let i = 0; i < batch.length; i += 200)
          void send(campus, options, batch.slice(i, i + 200));
      });
    }
    waiting.push({ code, signal, resolve, reject });
  });
}
