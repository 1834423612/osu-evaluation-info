import { translateInBrowser } from "./browser.ts";
import { debugServiceValue } from "../debug/services.ts";
import { createRemoteTranslationClient } from "./client.ts";
import { createBrowserUsageReporter } from "./browser-usage.ts";
import { createTranslationScheduler } from "./scheduler.ts";
import type { TranslationCallbacks } from "./consumers.ts";
import { createBrowserGlossaryClient } from "./glossary-client.ts";
import {
  translationLanguagePair,
  TranslationUnavailableError,
  type TranslationModel,
  type TranslationProvider,
  type TranslationTarget,
  type TranslationContext,
} from "./service.ts";

export type DisplayTranslation = {
  translation: string;
  provider: TranslationProvider;
  glossaryVersion: string;
};
const scheduler = createTranslationScheduler<DisplayTranslation>(4);
const remote = createRemoteTranslationClient(
  (...args) => fetch(...args),
  25,
  createBrowserUsageReporter(),
);
const glossary = createBrowserGlossaryClient((...args) => fetch(...args));
export const readTranslationGlossary = (force = false) =>
  debugServiceValue("translation", "academic-glossary", () =>
    glossary.read(force),
  );
export function translationCacheKey(
  source: string,
  target: TranslationTarget,
  model: TranslationModel,
  context?: TranslationContext,
) {
  return `${model}\0${target}\0${source}${context ? `\0${JSON.stringify(context)}` : ""}`;
}

/** Snippets and word clouds share model routing, bounded work, and per-word results. */
export function requestTextTranslation(
  source: string,
  model: TranslationModel,
  manual: boolean,
  callbacks: TranslationCallbacks = {},
  target?: TranslationTarget,
  context?: TranslationContext,
) {
  const inferred = translationLanguagePair(source);
  const pair = target
    ? {
        sourceLanguage: target === "en" ? ("zh" as const) : ("en" as const),
        targetLanguage: target,
      }
    : inferred;
  return debugServiceValue(
    "translation",
    translationCacheKey(source, pair.targetLanguage, model, context),
    () => {
      // Start on-device work within the click's user activation; refresh public metadata alongside it.
      const snapshot = glossary.read();
      return scheduler.request(
        `${glossary.cacheIdentity()}\0${translationCacheKey(source, pair.targetLanguage, model, context)}`,
        async (consumers) => {
          let result: Pick<
            DisplayTranslation,
            "translation" | "provider"
          > | null = null;
          let glossaryVersion = glossary.version();
          if (model === "auto" || model === "chrome") {
            try {
              const local = await translateInBrowser(
                source,
                pair.sourceLanguage,
                pair.targetLanguage,
              );
              if (local) result = { translation: local, provider: "chrome" };
            } catch {
              result = null;
            }
          }
          if (!result && model === "chrome")
            throw new TranslationUnavailableError();
          if (!result) {
            if (!consumers.canStart?.())
              throw new DOMException(
                "Translation model changed.",
                "AbortError",
              );
            consumers.onStarted?.();
            const currentGlossary = await snapshot;
            glossaryVersion = currentGlossary.version;
            result = await remote.request(
              source,
              pair.targetLanguage,
              model === "chrome" ? "auto" : model,
              consumers,
              context,
              glossaryVersion,
            );
          }
          return {
            translation: result.translation,
            provider: result.provider,
            glossaryVersion,
          };
        },
        manual,
        callbacks,
      );
    },
  );
}
