"use client";
import { useEffect, useState } from "react";
import type { Pathway, Variant } from "@/lib/lists/pathway-schedule";
import type { SubstitutionResult } from "@/lib/lists/substitution-types";

type Batch = { results: Record<string, SubstitutionResult>; release: string };
export function useCourseOptions(data: Pathway, variant: Variant) {
  const { entry, campus } = data.target!;
  const query =
    data.code === "PLAN"
      ? ""
      : new URLSearchParams({
          major: data.code,
          variant: data.authorPlan ? "standard" : variant.id,
          campus,
          entry: String(entry),
        }).toString();
  const [loaded, set] = useState<{ query: string; data?: Batch }>();
  const [attempt, retry] = useState(0);
  const release = data.release;
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    void fetch("/api/pathways/options?" + query, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const batch: Batch = await r.json();
        if ((release && batch.release !== release) || !batch.results)
          throw Error();
        if (!controller.signal.aborted) set({ query, data: batch });
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ query });
      });
    return () => controller.abort();
  }, [query, attempt, release]);
  const current =
    loaded?.query === query &&
    (!release || !loaded.data || loaded.data.release === release)
      ? loaded
      : undefined;
  return {
    rows: current?.data?.results,
    loading: !!query && !current,
    failed: !!query && !!current && !current.data,
    refresh: () => {
      set(undefined);
      retry((x) => x + 1);
    },
  };
}
