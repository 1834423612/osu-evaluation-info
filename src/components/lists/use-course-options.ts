"use client";
import { useEffect, useState } from "react";
import type { Pathway, Variant } from "@/lib/lists/pathway-schedule";
import {
  createOptionsLoader,
  type OptionBatch,
} from "@/lib/lists/course-options-client";

const load = createOptionsLoader(async (query) => {
  const r = await fetch("/api/pathways/options?" + query);
  if (!r.ok) throw Error("Options unavailable");
  return r.json();
});
export function useCourseOptions(data: Pathway, variant: Variant) {
  const { entry, campus } = data.target!;
  const query =
    data.code === "PLAN"
      ? ""
      : new URLSearchParams({
          major: data.code,
          variant: data.authorPlan
            ? (variant.referenceVariant ?? "standard")
            : variant.id,
          campus,
          entry: String(entry),
        }).toString();
  const [loaded, set] = useState<{
    query: string;
    data?: OptionBatch;
    release?: string;
  }>();
  const [attempt, retry] = useState(0);
  const release = data.release;
  useEffect(() => {
    if (!query) return;
    let active = true;
    load(query, release).then(
      (data) => {
        if (active) set({ query, release, data });
      },
      () => {
        if (active) set({ query, release });
      },
    );
    return () => {
      active = false;
    };
  }, [query, attempt, release]);
  const current =
    loaded?.query === query && loaded.release === release ? loaded : undefined;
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
