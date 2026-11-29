"use client";
import { debugServiceControlled } from "@/lib/debug/services";
import { browserStorage } from "@/lib/preferences/browser-storage";
import {
  WORD_CLOUD_AUTO_KEY,
  readWordCloudAuto,
} from "@/lib/translation/word-cloud-preference";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ElementType } from "react";
import { DropdownMenu } from "radix-ui";
import {
  Check,
  ChevronRight,
  Languages,
  LaptopMinimal,
  LoaderCircle,
  Settings2,
  Sparkles,
  WandSparkles,
  WholeWord,
} from "@/components/ui/icons";
import type { Locale } from "@/lib/i18n";
import {
  MAX_TRANSLATION_LENGTH,
  TRANSLATION_MODELS,
  translationAction,
  translationLanguagePair,
  type TranslationModel,
} from "@/lib/translation/service";
import {
  requestTextTranslation,
  readTranslationGlossary,
  translationCacheKey as cacheKey,
  type DisplayTranslation,
} from "@/lib/translation/text-client";
import { createTranslationRetry } from "@/lib/translation/retry";
import { TRANSLATION_SUCCESS_EVENT } from "@/lib/translation/onboarding";
import { translationGuide } from "./translation-guide-store";
import { TranslationSettingsGuide } from "./translation-guide";
import { browserModel } from "./browser-model-store";
type DisplayMode = "bilingual" | "replace";
type TranslationStatus =
  "idle" | "queued" | "loading" | "downloading" | "error";
const MODE_KEY = "course-atlas:translation-mode:v1";
const AUTO_KEY = "course-atlas:translation-auto:v1";
const MODEL_KEY = "course-atlas:translation-model:v1";
const MODE_EVENT = "course-atlas:translation-mode";
let memoryMode: DisplayMode | null = null;
let memoryAuto: boolean | null = null;
let memoryCloudAuto: boolean | null = null;
let memoryModel: TranslationModel | null = null;
function isTranslationModel(value: unknown): value is TranslationModel {
  return TRANSLATION_MODELS.some((model) => model === value);
}
/** Read a validated model preference with an in-memory fallback when storage is blocked. */
function getStoredModel(): TranslationModel {
  if (memoryModel) return memoryModel;
  try {
    const value = browserStorage().getItem(MODEL_KEY);
    return isTranslationModel(value) ? value : "auto";
  } catch {
    return "auto";
  }
}
function isDisplayMode(value: unknown): value is DisplayMode {
  return value === "bilingual" || value === "replace";
}
/** Keep display preferences usable when browser storage is unavailable. */
function getStoredMode(): DisplayMode {
  if (memoryMode) return memoryMode;
  try {
    const value = browserStorage().getItem(MODE_KEY);
    return isDisplayMode(value) ? value : "bilingual";
  } catch {
    return "bilingual";
  }
}
/** Default automatic translation to off unless this device has explicitly enabled it. */
function getStoredAuto() {
  if (memoryAuto !== null) return memoryAuto;
  try {
    return browserStorage().getItem(AUTO_KEY) === "true";
  } catch {
    return false;
  }
}
function getStoredCloudAuto() {
  try {
    return memoryCloudAuto ?? readWordCloudAuto(browserStorage());
  } catch {
    return false;
  }
}
/** Synchronize translation preferences across mounted snippets and browser tabs. */
function subscribeToMode(callback: () => void) {
  const onStorage = () => {
    memoryMode = null;
    memoryAuto = null;
    memoryCloudAuto = null;
    memoryModel = null;
    callback();
  };
  window.addEventListener(MODE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(MODE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}
function getServerMode(): DisplayMode {
  return "bilingual";
}
function subscribeToCompactMenus(callback: () => void) {
  const media = window.matchMedia("(max-width: 600px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
function getCompactMenus() {
  return window.matchMedia("(max-width: 600px)").matches;
}
/** Read the same live model and auto preference without changing display settings. */
export function useTranslationPreferences() {
  const model = useSyncExternalStore(
    subscribeToMode,
    getStoredModel,
    () => "auto" as TranslationModel,
  );
  const automatic = useSyncExternalStore(
    subscribeToMode,
    getStoredAuto,
    () => false,
  );
  const automaticCloud = useSyncExternalStore(
    subscribeToMode,
    getStoredCloudAuto,
    () => false,
  );
  return { model, automatic, automaticCloud };
}
/** Translate a snippet with shared work, per-model results and visibility-aware automatic retries. */
export function TranslateText({
  text,
  locale,
  className,
  as = "p",
  preview = false,
  compact = false,
}: {
  text: string;
  locale: Locale;
  className?: string;
  as?: "p" | "div";
  preview?: boolean;
  compact?: boolean;
}) {
  const Container = as as ElementType;
  const contentId = useId();
  useEffect(() => () => translationGuide.closeSettings(contentId), [contentId]);
  const contentRef = useRef<HTMLElement>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const autoAttemptRef = useRef<string | null>(null);
  const isIntersectingRef = useRef(false);
  const automaticRef = useRef(false);
  const retryRef = useRef(createTranslationRetry());
  const pendingKeysRef = useRef(new Set<string>());
  const mode = useSyncExternalStore(
    subscribeToMode,
    getStoredMode,
    getServerMode,
  );
  const automatic = useSyncExternalStore(
    subscribeToMode,
    getStoredAuto,
    () => false,
  );
  const automaticCloud = useSyncExternalStore(
    subscribeToMode,
    getStoredCloudAuto,
    () => false,
  );
  const storedModel = useSyncExternalStore<TranslationModel>(
    subscribeToMode,
    getStoredModel,
    () => "auto",
  );
  const compactMenus = useSyncExternalStore(
    subscribeToCompactMenus,
    getCompactMenus,
    () => false,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(
    null,
  );
  const [translationState, setTranslationState] = useState<{
    key: string;
    value: DisplayTranslation;
  } | null>(null);
  const [visible, setVisible] = useState(false);
  const pair = translationLanguagePair(text);
  const localAvailability = useSyncExternalStore(
    browserModel.subscribe,
    () => browserModel.availability(pair),
    () => "checking",
  );
  const localDisabled =
    localAvailability === "checking" ||
    localAvailability === "unsupported" ||
    localAvailability === "unavailable";
  const model =
    storedModel === "chrome" &&
    (localAvailability === "unsupported" || localAvailability === "unavailable")
      ? "auto"
      : storedModel;
  const modelSelectionRef = useRef(0);
  useEffect(() => {
    void browserModel.check({
      sourceLanguage: pair.sourceLanguage,
      targetLanguage: pair.targetLanguage,
    });
  }, [pair.sourceLanguage, pair.targetLanguage]);
  const key = cacheKey(text, pair.targetLanguage, model);
  const activeKeyRef = useRef<string | null>(key);
  const [statusState, setStatusState] = useState<{
    key: string;
    value: TranslationStatus;
  } | null>(null);
  const status = statusState?.key === key ? statusState.value : "idle";
  useEffect(() => {
    activeKeyRef.current = key;
    retryRef.current.reset();
    autoAttemptRef.current = null;
    return () => {
      activeKeyRef.current = null;
    };
  }, [key]);
  useEffect(() => {
    automaticRef.current = automatic;
  }, [automatic]);
  const translate = useCallback(
    async (manual = true, selectedModel = model) => {
      const requestKey = cacheKey(text, pair.targetLanguage, selectedModel);
      const setStatus = (value: TranslationStatus) => {
        if (activeKeyRef.current === requestKey)
          setStatusState({ key: requestKey, value });
      };
      if (!text.trim() || text.length > MAX_TRANSLATION_LENGTH) {
        setStatus("error");
        return;
      }
      if (pendingKeysRef.current.has(requestKey)) return;
      pendingKeysRef.current.add(requestKey);
      setStatus("loading");
      try {
        if (
          selectedModel === "chrome" &&
          manual &&
          !debugServiceControlled("translation")
        ) {
          await browserModel.check(
            {
              sourceLanguage: pair.sourceLanguage,
              targetLanguage: pair.targetLanguage,
            },
            true,
          );
          if (activeKeyRef.current !== requestKey) return;
        }
        if (
          selectedModel === "chrome" &&
          !debugServiceControlled("translation") &&
          browserModel.availability({
            sourceLanguage: pair.sourceLanguage,
            targetLanguage: pair.targetLanguage,
          }) !== "available"
        ) {
          if (!manual) {
            setStatus("idle");
            return;
          }
          setStatus("downloading");
          const ready = await browserModel.request(
            {
              sourceLanguage: pair.sourceLanguage,
              targetLanguage: pair.targetLanguage,
            },
            locale,
            contentRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null,
          );
          if (!ready) {
            setStatus("idle");
            return;
          }
          if (activeKeyRef.current !== requestKey) return;
        }
        const result = await requestTextTranslation(
          text,
          selectedModel,
          manual,
          {
            onQueued: () => setStatus("queued"),
            onStarted: () => setStatus("loading"),
            onDownload: () => setStatus("downloading"),
            canStart: () =>
              activeKeyRef.current === requestKey &&
              (manual || (isIntersectingRef.current && automaticRef.current)),
          },
        );
        if (activeKeyRef.current !== requestKey) return;
        retryRef.current.reset();
        setTranslationState({ key: requestKey, value: result });
        setVisible(true);
        setStatus("idle");
        window.dispatchEvent(
          new CustomEvent(TRANSLATION_SUCCESS_EVENT, {
            detail: { contentId, manual },
          }),
        );
      } catch (error) {
        if (activeKeyRef.current !== requestKey) return;
        if (error instanceof Error && error.name === "AbortError") {
          autoAttemptRef.current = null;
          setStatus("idle");
          return;
        }
        const retryAfter =
          error instanceof Error && "retryAfterMs" in error
            ? Number(error.retryAfterMs)
            : 5000;
        retryRef.current.fail(retryAfter);
        if (!manual && (!isIntersectingRef.current || !automaticRef.current)) {
          autoAttemptRef.current = null;
          setStatus("idle");
        } else setStatus("error");
      } finally {
        pendingKeysRef.current.delete(requestKey);
      }
    },
    [contentId, locale, model, pair.sourceLanguage, pair.targetLanguage, text],
  );
  async function showCachedTranslation() {
    const requestKey = key;
    setStatusState({ key: requestKey, value: "loading" });
    const glossary = await readTranslationGlossary(true);
    if (activeKeyRef.current !== requestKey) return;
    if (
      translationState?.key !== requestKey ||
      translationState.value.glossaryVersion !== glossary.version
    ) {
      void translate();
      return;
    }
    setVisible(true);
    setStatusState({ key: requestKey, value: "idle" });
    window.dispatchEvent(
      new CustomEvent(TRANSLATION_SUCCESS_EVENT, {
        detail: { contentId, manual: true },
      }),
    );
  }
  useEffect(() => {
    if (
      !automatic ||
      status !== "error" ||
      (model === "chrome" && localAvailability !== "available")
    )
      return;
    const timer = setTimeout(() => {
      if (isIntersectingRef.current && automaticRef.current)
        void translate(false);
    }, retryRef.current.remaining());
    return () => clearTimeout(timer);
  }, [automatic, localAvailability, model, status, translate]);
  useEffect(() => {
    const content = contentRef.current;
    if (!content || !automatic) return;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver((entries) => {
      const shown = entries.some((entry) => entry.isIntersecting);
      clearTimeout(retryTimer);
      isIntersectingRef.current = shown;
      if (!shown) autoAttemptRef.current = null;
      if (shown && autoAttemptRef.current !== key) {
        if (model === "chrome" && localAvailability !== "available") return;
        autoAttemptRef.current = key;
        if (retryRef.current.remaining() > 0) {
          retryTimer = setTimeout(() => {
            if (isIntersectingRef.current && automaticRef.current)
              void translate(false);
          }, retryRef.current.remaining());
        } else void translate(false);
      }
    });
    observer.observe(content);
    return () => {
      isIntersectingRef.current = false;
      clearTimeout(retryTimer);
      observer.disconnect();
    };
  }, [automatic, key, localAvailability, model, translate]);
  function chooseMode(next: DisplayMode) {
    if (!translationGuide.isSettingsGuided(contentId)) setMenuOpen(false);
    memoryMode = next;
    try {
      browserStorage().setItem(MODE_KEY, next);
    } catch {
      // In-memory preference still applies for this page view.
    }
    window.dispatchEvent(new Event(MODE_EVENT));
  }
  function toggleAutomatic() {
    memoryAuto = !automatic;
    try {
      browserStorage().setItem(AUTO_KEY, String(memoryAuto));
    } catch {
      // The current browser session still uses the selected preference.
    }
    if (!translationGuide.isSettingsGuided(contentId)) setMenuOpen(false);
    window.dispatchEvent(new Event(MODE_EVENT));
  }
  function toggleAutomaticCloud() {
    memoryCloudAuto = !automaticCloud;
    try {
      browserStorage().setItem(WORD_CLOUD_AUTO_KEY, String(memoryCloudAuto));
    } catch {
      /* Session preference remains usable. */
    }
    if (!translationGuide.isSettingsGuided(contentId)) setMenuOpen(false);
    window.dispatchEvent(new Event(MODE_EVENT));
  }
  async function chooseModel(value: string) {
    setModelMenuOpen(false);
    if (!isTranslationModel(value)) return;
    const selection = ++modelSelectionRef.current;
    if (value === "chrome") {
      if (localDisabled) return;
      await browserModel.check(pair, true);
      if (
        !contentRef.current?.isConnected ||
        selection !== modelSelectionRef.current
      )
        return;
      if (browserModel.availability(pair) !== "available") {
        translationGuide.closeSettings(contentId);
        setMenuOpen(false);
        const ready = await browserModel.request(
          pair,
          locale,
          contentRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null,
        );
        if (
          !ready ||
          !contentRef.current?.isConnected ||
          selection !== modelSelectionRef.current
        )
          return;
      }
    } else if (value === storedModel) return;
    memoryModel = value;
    try {
      browserStorage().setItem(MODEL_KEY, value);
    } catch {
      // Keep the selection for this page when browser storage is unavailable.
    }
    activeKeyRef.current = cacheKey(text, pair.targetLanguage, value);
    window.dispatchEvent(new Event(MODE_EVENT));
    if (visible || status !== "idle" || value === "chrome")
      void translate(true, value);
  }
  const labels =
    locale === "zh"
      ? {
          translate: "翻译",
          showTranslation: "显示译文",
          hideTranslation: "隐藏译文",
          original: "显示原文",
          settings: "翻译显示设置",
          bilingual: "原文与译文对照",
          replace: "仅显示译文",
          unavailable: "翻译暂不可用，原文已保留。",
          loading: "正在翻译…",
          queued: "排队翻译…",
          downloading: "正在准备语言模型…",
          auto: "自动翻译",
          autoHint: "自动翻译当前可见内容",
          autoCloud: "默认翻译词云",
          autoCloudHint: "独立于正文自动翻译，默认关闭；只处理可见词云",
          provider: "翻译服务",
          localProvider: "本机翻译",
          googleProvider: "Google 翻译",
          model: "翻译模型",
          automaticModel: "自动",
          automaticHint: "按可用性自动选择",
          localHint: "浏览器内置模型",
          localUnsupported: "需电脑端 Chrome 138+；当前环境不支持",
          localChecking: "正在检测兼容性…",
          localDownload: "首次需下载 Google 模型",
          localReady: "已就绪 · 在本机翻译",
          googleHint: "Google 在线翻译",
          selectedUnavailable: "所选模型暂不可用，可切换为“自动”。",
        }
      : {
          translate: "Translate",
          showTranslation: "Show translation",
          hideTranslation: "Hide translation",
          original: "Show original",
          settings: "Translation display settings",
          bilingual: "Show original and translation",
          replace: "Replace with translation",
          unavailable:
            "Translation is unavailable. The original text is unchanged.",
          loading: "Translating…",
          queued: "Queued…",
          downloading: "Preparing the language model…",
          auto: "Translate automatically",
          autoHint: "Translate visible content automatically",
          autoCloud: "Translate word clouds by default",
          autoCloudHint:
            "Off by default · independent of text auto-translation · visible clouds only",
          provider: "Translation service",
          localProvider: "On-device",
          googleProvider: "Google Translate",
          model: "Translation model",
          automaticModel: "Auto",
          automaticHint: "Choose by availability",
          localHint: "Built into your browser",
          localUnsupported: "Desktop Chrome 138+ required; unavailable here",
          localChecking: "Checking compatibility…",
          localDownload: "Google model download required",
          localReady: "Ready · Translate on this device",
          googleHint: "Google online translation",
          selectedUnavailable: "Selected model unavailable. Try Auto instead.",
        };
  const modelOptions = [
    {
      value: "auto",
      label: labels.automaticModel,
      hint: labels.automaticHint,
      icon: WandSparkles,
    },
    {
      value: "chrome",
      label: labels.localProvider,
      hint:
        localAvailability === "checking"
          ? labels.localChecking
          : localDisabled
            ? labels.localUnsupported
            : localAvailability === "available"
              ? labels.localReady
              : labels.localDownload,
      icon: LaptopMinimal,
    },
    {
      value: "bilibili-35b",
      label: "Index-Translate-35B-A3B",
      hint:
        locale === "zh"
          ? "Bilibili · 故障时自动切换"
          : "Bilibili · Automatic failover",
      icon: Languages,
    },
    {
      value: "bilibili-9b",
      label: "Index-Translate-9B",
      hint:
        locale === "zh"
          ? "Bilibili · 故障时自动切换"
          : "Bilibili · Automatic failover",
      icon: Languages,
    },
    {
      value: "ollama",
      label: "kjch ai service",
      hint: "HY-MT1.5 · 1.8B",
      icon: Sparkles,
    },
    {
      value: "google",
      label: labels.googleProvider,
      hint: labels.googleHint,
      icon: Languages,
    },
  ];
  const selectedModelLabel = modelOptions.find(
    (option) => option.value === model,
  )!.label;
  const translatedResult =
    translationState?.key === key ? translationState.value : null;
  const translation = translatedResult?.translation ?? null;
  const showingTranslation = visible && translation !== null;
  const provider = showingTranslation ? translatedResult?.provider : null;
  const providerKind = provider?.startsWith("bilibili-")
    ? "bilibili"
    : provider === "ollama"
      ? "kjch"
      : provider === "chrome"
        ? "local"
        : "google";
  const providerLabel =
    provider === "bilibili-35b"
      ? "Bilibili · Index-Translate-35B-A3B"
      : provider === "bilibili-9b"
        ? "Bilibili · Index-Translate-9B"
        : provider === "ollama"
          ? "kjch ai service"
          : provider === "chrome"
            ? labels.localProvider
            : labels.googleProvider;
  const ProviderIcon =
    provider === "ollama"
      ? Sparkles
      : provider === "chrome"
        ? LaptopMinimal
        : Languages;
  const action = translationAction(
    mode,
    showingTranslation,
    translation !== null,
  );
  const actionLabel =
    action === "show-original"
      ? labels.original
      : action === "hide-translation"
        ? labels.hideTranslation
        : action === "show-translation"
          ? labels.showTranslation
          : labels.translate;
  const busy =
    status === "loading" || status === "downloading" || status === "queued";
  return (
    <Container
      className={[
        className,
        "min-w-0 [&[data-compact='true']]:max-w-full [&[data-compact='true']]:items-center [&[data-compact='true']]:gap-[2px_4px] [&[data-compact='true']]:[font-size:inherit] [&[data-compact='true']_.ui-components-translation-translate-text-actionButton]:min-h-5.5 [&[data-compact='true']_.ui-components-translation-translate-text-actionButton]:w-5.5 [&[data-compact='true']_.ui-components-translation-translate-text-actionButton]:min-w-5.5 [&[data-compact='true']_.ui-components-translation-translate-text-actionButton]:p-0.5 [&[data-compact='true']_.ui-components-translation-translate-text-actionButton_>_span]:absolute [&[data-compact='true']_.ui-components-translation-translate-text-actionButton_>_span]:h-[1px] [&[data-compact='true']_.ui-components-translation-translate-text-actionButton_>_span]:w-[1px] [&[data-compact='true']_.ui-components-translation-translate-text-actionButton_>_span]:overflow-hidden [&[data-compact='true']_.ui-components-translation-translate-text-actionButton_>_span]:[clip-path:inset(50%)] [&[data-compact='true']_.ui-components-translation-translate-text-actions]:mt-0 [&[data-compact='true']_.ui-components-translation-translate-text-actions]:inline-flex [&[data-compact='true']_.ui-components-translation-translate-text-actions]:w-auto [&[data-compact='true']_.ui-components-translation-translate-text-actions]:gap-0 [&[data-compact='true']_.ui-components-translation-translate-text-original]:inline [&[data-compact='true']_.ui-components-translation-translate-text-original]:max-w-full [&[data-compact='true']_.ui-components-translation-translate-text-original]:min-w-0 [&[data-compact='true']_.ui-components-translation-translate-text-original]:[font-size:inherit] [&[data-compact='true']_.ui-components-translation-translate-text-original]:wrap-anywhere [&[data-compact='true']_.ui-components-translation-translate-text-replaced]:inline [&[data-compact='true']_.ui-components-translation-translate-text-replaced]:max-w-full [&[data-compact='true']_.ui-components-translation-translate-text-replaced]:min-w-0 [&[data-compact='true']_.ui-components-translation-translate-text-replaced]:[font-size:inherit] [&[data-compact='true']_.ui-components-translation-translate-text-replaced]:wrap-anywhere [&[data-compact='true']_.ui-components-translation-translate-text-settingsButton]:min-h-5.5 [&[data-compact='true']_.ui-components-translation-translate-text-settingsButton]:w-5.5 [&[data-compact='true']_.ui-components-translation-translate-text-settingsButton]:min-w-5.5 [&[data-compact='true']_.ui-components-translation-translate-text-settingsButton]:p-0.5 [&[data-compact='true']_.ui-components-translation-translate-text-sourceBadge]:hidden [&[data-compact='true']_.ui-components-translation-translate-text-translated]:mt-[3px] [&[data-compact='true']_.ui-components-translation-translate-text-translated]:[flex-basis:100%] [&[data-compact='true']_.ui-components-translation-translate-text-translated]:pl-[5px] [&[data-compact='true']_.ui-components-translation-translate-text-translated]:[font-size:inherit] [&[data-preview='true']_.ui-components-translation-translate-text-original]:[display:-webkit-box] [&[data-preview='true']_.ui-components-translation-translate-text-original]:overflow-hidden [&[data-preview='true']_.ui-components-translation-translate-text-original]:[-webkit-box-orient:vertical] [&[data-preview='true']_.ui-components-translation-translate-text-original]:[-webkit-line-clamp:2] [@media_(pointer:_coarse)]:[&[data-compact='true']_.ui-components-translation-translate-text-actionButton]:min-h-7 [@media_(pointer:_coarse)]:[&[data-compact='true']_.ui-components-translation-translate-text-actionButton]:min-w-7 [@media_(pointer:_coarse)]:[&[data-compact='true']_.ui-components-translation-translate-text-settingsButton]:min-h-7 [@media_(pointer:_coarse)]:[&[data-compact='true']_.ui-components-translation-translate-text-settingsButton]:min-w-7",
      ]
        .filter(Boolean)
        .join(" ")}
      data-translation-content
      data-translation-id={contentId}
      ref={contentRef}
      data-preview={preview ? "true" : undefined}
      data-compact={compact ? "true" : undefined}
      style={{
        display: compact ? "inline-flex" : "block",
        flexWrap: compact ? "wrap" : undefined,
        overflow: "visible",
        WebkitLineClamp: "unset",
      }}
    >
      {mode === "bilingual" || !showingTranslation ? (
        <span className="ui-components-translation-translate-text-original block min-w-0 wrap-anywhere whitespace-pre-wrap">
          {text}
        </span>
      ) : null}
      {showingTranslation && mode === "bilingual" ? (
        <span
          className="ui-components-translation-translate-text-translated mt-[7px] block min-w-0 pl-[9px] wrap-anywhere whitespace-pre-wrap text-secondary-foreground [border-left:2px_solid_var(--accent-border)]"
          lang={pair.targetLanguage}
        >
          {translation}
        </span>
      ) : null}
      {showingTranslation && mode === "replace" ? (
        <span
          className="ui-components-translation-translate-text-replaced block min-w-0 wrap-anywhere whitespace-pre-wrap"
          lang={pair.targetLanguage}
        >
          {translation}
        </span>
      ) : null}
      <span
        className="ui-components-translation-translate-text-actions relative mt-1 flex max-w-full min-w-0 items-center gap-1 [vertical-align:middle]"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="ui-components-translation-translate-text-actionButton inline-flex min-h-[25px] min-w-[27px] [flex:0_0_auto] cursor-pointer items-center justify-center gap-1 rounded-[5px] bg-transparent p-[3px_5px] text-meta leading-[1.3] text-muted-foreground [border:1px_solid_transparent] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:[border-color:var(--accent-border)] [&:hover]:bg-accent [&:hover]:text-accent-foreground [@media_(pointer:_coarse)]:min-h-9 [@media_(pointer:_coarse)]:min-w-9"
          data-analytics-action="translation_toggle"
          data-translation-action={
            text.trim() && text.length <= MAX_TRANSLATION_LENGTH
              ? ""
              : undefined
          }
          data-translation-visible={showingTranslation ? "" : undefined}
          onClick={(event) => {
            if (event.detail > 1) return;
            if (showingTranslation) setVisible(false);
            else if (translation !== null) {
              void showCachedTranslation();
            } else void translate();
          }}
          disabled={busy}
          aria-busy={busy}
          aria-label={actionLabel}
          title={actionLabel}
        >
          {busy ? (
            <LoaderCircle
              size={13}
              className="[animation:ui-components-translation-translate-text-turn_900ms_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
              aria-hidden="true"
            />
          ) : (
            <Languages size={13} aria-hidden="true" />
          )}
          <span>
            {busy
              ? status === "downloading"
                ? labels.downloading
                : status === "queued"
                  ? labels.queued
                  : labels.loading
              : actionLabel}
          </span>
        </button>
        <DropdownMenu.Root
          modal={false}
          open={menuOpen}
          onOpenChange={(open) => {
            if (open)
              setPortalContainer(
                settingsRef.current?.closest<HTMLElement>('[role="dialog"]') ??
                  null,
              );
            if (open) translationGuide.openSettings(contentId);
            else translationGuide.closeSettings(contentId);
            setMenuOpen(open);
          }}
        >
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="ui-components-translation-translate-text-settingsButton inline-flex min-h-[25px] w-[27px] min-w-[27px] [flex:0_0_auto] cursor-pointer items-center justify-center gap-1 rounded-[5px] bg-transparent p-0 text-muted-foreground [border:1px_solid_transparent] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:[border-color:var(--accent-border)] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[aria-expanded='true']]:[border-color:var(--accent-border)] [&[aria-expanded='true']]:bg-accent [&[aria-expanded='true']]:text-accent-foreground [&[data-auto='true']]:bg-accent [&[data-auto='true']]:text-primary [@media_(pointer:_coarse)]:min-h-9 [@media_(pointer:_coarse)]:min-w-9"
              data-analytics-action="translation_settings_open"
              data-translation-settings
              ref={settingsRef}
              aria-label={labels.settings}
              title={labels.settings}
              data-auto={automatic ? "true" : undefined}
            >
              <Settings2 size={13} aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal container={portalContainer}>
            <DropdownMenu.Content
              className="grid max-h-[var(--radix-dropdown-menu-content-available-height)] w-[max-content] max-w-[min(270px,_calc(100vw_-_20px))] min-w-[min(238px,_calc(100vw_-_20px))] gap-[3px] overflow-y-auto rounded-[6px] bg-white p-[5px] [box-shadow:0_8px_24px_color-mix(in_srgb,_var(--ink)_14%,_transparent)] [border:1px_solid_var(--line)] [&:has([data-translation-settings-guide])_.ui-components-translation-translate-text-guideHint]:block [&[data-state='open']]:[transform-origin:var(--radix-dropdown-menu-content-transform-origin)] [&[data-state='open']]:[animation:ui-components-translation-translate-text-menu-in_180ms_ease-out] [@media_(prefers-reduced-motion:_reduce)]:[&[data-state='open']]:[animation:none]"
              aria-label={labels.settings}
              data-translation-popover
              align="start"
              side="bottom"
              sideOffset={6}
              collisionPadding={10}
              sticky="always"
              onClick={(event) => event.stopPropagation()}
            >
              <TranslationSettingsGuide contentId={contentId} />
              <DropdownMenu.CheckboxItem
                className="flex min-h-[35px] cursor-pointer items-center justify-between gap-4 rounded-[4px] bg-transparent p-[6px_7px] text-meta text-secondary-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
                data-analytics-action="translation_auto_toggle"
                aria-label={labels.auto}
                checked={automatic}
                onSelect={(event) => {
                  if (translationGuide.isSettingsGuided(contentId))
                    event.preventDefault();
                }}
                onCheckedChange={toggleAutomatic}
              >
                <span>{labels.auto}</span>
                <span
                  className="flex h-[17px] w-[29px] [flex:0_0_auto] items-center rounded-[999px] bg-secondary p-0.5 [border:1px_solid_var(--line)] [&_>_span]:h-[11px] [&_>_span]:w-[11px] [&_>_span]:rounded-full [&_>_span]:bg-white [&_>_span]:[box-shadow:0_1px_3px_color-mix(in_srgb,_var(--ink)_20%,_transparent)] [&_>_span]:[transition:transform_160ms_ease] [&[data-checked='true']]:border-primary [&[data-checked='true']]:bg-primary [&[data-checked='true']_>_span]:[transform:translateX(11px)] [@media_(prefers-reduced-motion:_reduce)]:[&_>_span]:[transition:none]"
                  data-checked={automatic}
                >
                  <span />
                </span>
              </DropdownMenu.CheckboxItem>
              <span className="filter-match-count p-[0_7px_4px] text-meta text-muted-foreground">
                {labels.autoHint}
              </span>
              <DropdownMenu.CheckboxItem
                className="flex min-h-[35px] cursor-pointer items-center justify-between gap-4 rounded-[4px] bg-transparent p-[6px_7px] text-meta text-secondary-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
                data-translation-cloud-auto
                aria-label={labels.autoCloud}
                checked={automaticCloud}
                onSelect={(event) => {
                  if (translationGuide.isSettingsGuided(contentId))
                    event.preventDefault();
                }}
                onCheckedChange={toggleAutomaticCloud}
              >
                <span>{labels.autoCloud}</span>
                <span
                  className="flex h-[17px] w-[29px] [flex:0_0_auto] items-center rounded-[999px] bg-secondary p-0.5 [border:1px_solid_var(--line)] [&_>_span]:h-[11px] [&_>_span]:w-[11px] [&_>_span]:rounded-full [&_>_span]:bg-white [&_>_span]:[box-shadow:0_1px_3px_color-mix(in_srgb,_var(--ink)_20%,_transparent)] [&_>_span]:[transition:transform_160ms_ease] [&[data-checked='true']]:border-primary [&[data-checked='true']]:bg-primary [&[data-checked='true']_>_span]:[transform:translateX(11px)] [@media_(prefers-reduced-motion:_reduce)]:[&_>_span]:[transition:none]"
                  data-checked={automaticCloud}
                >
                  <span />
                </span>
              </DropdownMenu.CheckboxItem>
              <span className="filter-match-count p-[0_7px_4px] text-meta text-muted-foreground">
                {labels.autoCloudHint}
              </span>
              <DropdownMenu.Separator className="m-[2px_3px] h-[1px] bg-border" />
              <DropdownMenu.Sub
                open={modelMenuOpen}
                onOpenChange={(open) => {
                  setModelMenuOpen(open);
                  if (open) void browserModel.check(pair, true);
                }}
              >
                <DropdownMenu.SubTrigger className="flex min-h-[33px] cursor-pointer items-center gap-2 gap-[7px] rounded-[4px] bg-transparent p-[5px_7px] text-left text-meta whitespace-normal text-secondary-foreground [border:0] [&_svg]:[flex:0_0_auto] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none] [&[data-state='open']]:bg-accent [&[data-state='open']]:text-accent-foreground [&[data-state='open']]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5">
                  <WandSparkles size={13} aria-hidden="true" />
                  <span>{labels.model}</span>
                  <span className="filter-match-count ml-auto min-w-0 overflow-hidden text-meta text-ellipsis whitespace-nowrap text-muted-foreground">
                    {selectedModelLabel}
                  </span>
                  <ChevronRight
                    size={12}
                    className="text-muted-foreground"
                    aria-hidden="true"
                  />
                </DropdownMenu.SubTrigger>
                <DropdownMenu.Portal container={portalContainer}>
                  <DropdownMenu.SubContent
                    className="grid max-h-[var(--radix-dropdown-menu-content-available-height)] w-54.5 w-[max-content] max-w-[min(270px,_calc(100vw_-_20px))] min-w-0 min-w-[min(238px,_calc(100vw_-_20px))] gap-[3px] overflow-y-auto rounded-[6px] bg-white p-[5px] [box-shadow:0_8px_24px_color-mix(in_srgb,_var(--ink)_14%,_transparent)] [border:1px_solid_var(--line)] [&:has([data-translation-settings-guide])_.ui-components-translation-translate-text-guideHint]:block [&[data-state='open']]:[transform-origin:var(--radix-dropdown-menu-content-transform-origin)] [&[data-state='open']]:[animation:ui-components-translation-translate-text-menu-in_180ms_ease-out] [@media_(prefers-reduced-motion:_reduce)]:[&[data-state='open']]:[animation:none]"
                    aria-label={labels.model}
                    data-translation-popover
                    data-translation-model-menu
                    // Overlap the parent on phones so every option stays in view.
                    sideOffset={compactMenus ? -218 : 6}
                    alignOffset={-5}
                    collisionPadding={10}
                    sticky="always"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <DropdownMenu.RadioGroup
                      value={model}
                      onValueChange={chooseModel}
                    >
                      {modelOptions.map(
                        ({ value, label, hint, icon: Icon }) => (
                          <DropdownMenu.RadioItem
                            key={value}
                            value={value}
                            textValue={label}
                            className="flex min-h-11.5 cursor-pointer items-center gap-[9px] rounded-[4px] p-[7px_8px] text-meta text-secondary-foreground [outline:none] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-disabled]]:pointer-events-none [&[data-disabled]]:cursor-not-allowed [&[data-disabled]]:text-muted-foreground [&[data-disabled]_.ui-components-translation-translate-text-modelIcon]:text-muted-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none]"
                            data-translation-model={value}
                            disabled={value === "chrome" && localDisabled}
                            onSelect={(event) => {
                              if (translationGuide.isSettingsGuided(contentId))
                                event.preventDefault();
                            }}
                          >
                            <Icon
                              size={15}
                              className="ui-components-translation-translate-text-modelIcon [flex:0_0_auto] text-primary [&[data-model='chrome']]:[color:#6650a5] [&[data-model='google']]:[color:#285ea8] [&[data-model='ollama']]:[color:#166b50]"
                              data-model={value}
                              aria-hidden="true"
                            />
                            <span className="grid min-w-0 gap-[3px] leading-[1.35]">
                              <span>{label}</span>
                              <span className="filter-match-count text-meta text-muted-foreground">
                                {hint}
                              </span>
                            </span>
                            <DropdownMenu.ItemIndicator className="ml-auto [flex:0_0_auto] text-primary">
                              <Check size={13} aria-hidden="true" />
                            </DropdownMenu.ItemIndicator>
                          </DropdownMenu.RadioItem>
                        ),
                      )}
                    </DropdownMenu.RadioGroup>
                  </DropdownMenu.SubContent>
                </DropdownMenu.Portal>
              </DropdownMenu.Sub>
              <DropdownMenu.Separator className="m-[2px_3px] h-[1px] bg-border" />
              <DropdownMenu.RadioGroup
                className="grid gap-[3px]"
                value={mode}
                onValueChange={(value) => {
                  if (isDisplayMode(value)) chooseMode(value);
                }}
              >
                <DropdownMenu.RadioItem
                  value="bilingual"
                  className="flex min-h-[33px] cursor-pointer items-center gap-2 rounded-[4px] bg-transparent p-[5px_7px] text-left text-meta whitespace-normal text-secondary-foreground [border:0] [&_svg]:[flex:0_0_auto] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
                  data-analytics-action="translation_mode_bilingual"
                  onSelect={(event) => {
                    if (translationGuide.isSettingsGuided(contentId))
                      event.preventDefault();
                  }}
                >
                  {mode === "bilingual" ? (
                    <Check size={13} aria-hidden="true" />
                  ) : (
                    <WholeWord size={13} aria-hidden="true" />
                  )}
                  <span className="grid gap-[3px]">
                    <span>{labels.bilingual}</span>
                    <span className="ui-components-translation-translate-text-guideHint filter-match-count hidden text-meta leading-[1.5] text-muted-foreground">
                      {locale === "zh"
                        ? "原文和译文一起看，方便对照"
                        : "Keep both versions for comparison"}
                    </span>
                  </span>
                </DropdownMenu.RadioItem>
                <DropdownMenu.RadioItem
                  value="replace"
                  className="flex min-h-[33px] cursor-pointer items-center gap-2 rounded-[4px] bg-transparent p-[5px_7px] text-left text-meta whitespace-normal text-secondary-foreground [border:0] [&_svg]:[flex:0_0_auto] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
                  data-analytics-action="translation_mode_replace"
                  onSelect={(event) => {
                    if (translationGuide.isSettingsGuided(contentId))
                      event.preventDefault();
                  }}
                >
                  {mode === "replace" ? (
                    <Check size={13} aria-hidden="true" />
                  ) : (
                    <Languages size={13} aria-hidden="true" />
                  )}
                  <span className="grid gap-[3px]">
                    <span>{labels.replace}</span>
                    <span className="ui-components-translation-translate-text-guideHint filter-match-count hidden text-meta leading-[1.5] text-muted-foreground">
                      {locale === "zh"
                        ? "在原处显示译文，阅读更连贯"
                        : "Read the translation in place"}
                    </span>
                  </span>
                </DropdownMenu.RadioItem>
              </DropdownMenu.RadioGroup>
              <TranslationSettingsGuide
                contentId={contentId}
                onDone={() => setMenuOpen(false)}
              />
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        {provider ? (
          <span
            className="ui-components-translation-translate-text-sourceBadge inline-flex max-w-full min-w-0 [flex:0_1_auto] items-center gap-1 overflow-hidden rounded-[999px] p-[2px_6px] text-meta leading-[1.4] font-medium whitespace-nowrap [color:#285ea8] [background:#eff5fc] [border:1px_solid_#d4e2f6] [&_>_svg]:[flex:0_0_auto] [&[data-source='kjch']]:[border-color:#d0e8dd] [&[data-source='kjch']]:[color:#166b50] [&[data-source='kjch']]:[background:#eff8f4] [&[data-source='local']]:[border-color:#e3daf3] [&[data-source='local']]:[color:#6650a5] [&[data-source='local']]:[background:#f5f2fb]"
            data-translation-provider={provider}
            data-source={providerKind}
            title={`${labels.provider}: ${providerLabel}`}
          >
            <ProviderIcon size={11} strokeWidth={1.8} aria-hidden="true" />
            <span className="sr-only">{labels.provider}: </span>
            <span className="min-w-0 overflow-hidden text-ellipsis">
              {providerLabel}
            </span>
          </span>
        ) : null}
        {status === "error" ? (
          <span
            className="filter-match-count ml-1 [display:inline-block] min-w-0 text-meta leading-[1.4] [color:#9b3c42] text-muted-foreground"
            role="status"
          >
            {model === "auto" ? labels.unavailable : labels.selectedUnavailable}
          </span>
        ) : null}
      </span>
    </Container>
  );
}
