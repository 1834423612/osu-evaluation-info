import type { SearchLimit, SearchReport } from "./solver-status";

export type SearchBudget = {
  signal?: AbortSignal;
  /** Absolute performance.now() deadline for this execution context. */
  deadline?: number;
  maxNodes?: number;
  maxWork?: number;
  maxPairs?: number;
  maxValues?: number;
};
export function searchBudget(options: SearchBudget) {
  const counters: SearchReport["counters"] = {
    expanded: 0,
    pruned: 0,
    rejected: 0,
    peakFrontier: 0,
  };
  const limited = new Set<SearchLimit>();
  const maxWork = options.maxWork ?? 2_000_000;
  const maxNodes = options.maxNodes ?? 150_000;
  let work = 0;
  let values = 0,
    occurrences = 0;
  function reserve(rows: number) {
    if (
      ++values > (options.maxValues ?? 100000) ||
      (occurrences += rows) > 500000
    )
      limited.add("memory");
    return !limited.has("memory");
  }
  function stop() {
    if (options.signal?.aborted) return true;
    if (options.deadline !== undefined && performance.now() >= options.deadline)
      limited.add("time");
    if (++work > maxWork) limited.add("nodes");
    return limited.has("nodes") || limited.has("time") || limited.has("memory");
  }
  function expand() {
    if (counters.expanded >= maxNodes) limited.add("nodes");
    if (stop()) return false;
    counters.expanded++;
    return true;
  }
  return { counters, limited, stop, expand, reserve };
}
export type Budget = ReturnType<typeof searchBudget>;
