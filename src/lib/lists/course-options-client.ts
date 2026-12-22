import type { SubstitutionResult } from "./substitution-types.ts";

export type OptionBatch = {
  results: Record<string, SubstitutionResult>;
  release: string;
};

// A rapid A → B → A switch, a preview remount, or React Strict Mode can
// otherwise request the same public program options twice. Never cache drafts.
export function createOptionsLoader(
  request: (query: string) => Promise<OptionBatch>,
  clock: () => number = Date.now,
) {
  const recent = new Map<
    string,
    { until: number; response: Promise<OptionBatch> }
  >();
  return function load(query: string, release?: string) {
    const now = clock();
    const key = JSON.stringify([query, release]);
    for (const [id, item] of recent) if (item.until <= now) recent.delete(id);
    const current = recent.get(key);
    if (current) return current.response;
    const response = request(query).then((batch) => {
      if ((release && batch.release !== release) || !batch.results)
        throw Error("Options unavailable");
      return batch;
    });
    if (recent.size >= 4) recent.delete(recent.keys().next().value!);
    recent.set(key, { until: now + 5000, response });
    response.catch(() => {
      if (recent.get(key)?.response === response) recent.delete(key);
    });
    return response;
  };
}
