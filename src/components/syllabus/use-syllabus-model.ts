"use client";

import { useEffect, useSyncExternalStore } from "react";
import { browserModel } from "@/components/translation/browser-model-store";
import type {
  TranslationModel,
  TranslationTarget,
} from "@/lib/translation/service";
import type { Locale } from "@/lib/i18n";

export function useSyllabusModel(
  preferred: TranslationModel,
  target: TranslationTarget,
) {
  const sourceLanguage = target === "en" ? "zh" : "en";
  const pair = { sourceLanguage, targetLanguage: target } as const;
  const availability = useSyncExternalStore(
    browserModel.subscribe,
    () => browserModel.availability(pair),
    () => "checking" as const,
  );
  useEffect(() => {
    void browserModel.check({ sourceLanguage, targetLanguage: target });
  }, [sourceLanguage, target]);
  const unsupported =
    availability === "unsupported" || availability === "unavailable";
  const model = preferred === "chrome" && unsupported ? "auto" : preferred;
  return {
    model,
    availability,
    localDisabled: unsupported || availability === "checking",
    async prepare(
      locale: Locale,
      trigger: HTMLElement | null,
      signal: AbortSignal,
    ) {
      if (model !== "chrome") return true;
      await browserModel.check(pair, true);
      if (signal.aborted) return false;
      return browserModel.request(
        pair,
        locale,
        trigger?.closest<HTMLElement>('[role="dialog"]') ?? null,
      );
    },
  };
}
