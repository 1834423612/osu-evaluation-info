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
  LoaderCircle,
  Settings2,
  WholeWord,
} from "@/components/ui/icons";
import type { CommentLanguage } from "@/lib/translation/comment-language";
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
import { translationDisplayText } from "@/lib/translation/display-text";
import {
  TranslationModelIcon,
  TranslationSources,
} from "./translation-sources";
import { translationGuide } from "./translation-guide-store";
import { TranslationSettingsGuide } from "./translation-guide";
import { browserModel } from "./browser-model-store";
import { cn } from "@/lib/utils";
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
  commentSource,
}: {
  text: string;
  locale: Locale;
  className?: string;
  as?: "p" | "div";
  preview?: boolean;
  compact?: boolean;
  /** Comments require a click and target the UI language. */
  commentSource?: CommentLanguage;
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
  const automaticPreference = useSyncExternalStore(
    subscribeToMode,
    getStoredAuto,
    () => false,
  );
  const automatic = !commentSource && automaticPreference;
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [compactMenus, setCompactMenus] = useState(false);
  const modelTriggerRef = useRef<HTMLDivElement>(null);
  const modelGroupRef = useRef<HTMLDivElement>(null);
  function closeModelChoices() {
    setModelMenuOpen(false);
    modelTriggerRef.current?.focus();
  }
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(
    null,
  );
  const [translationState, setTranslationState] = useState<{
    key: string;
    value:
      | DisplayTranslation
      | { translation: string; provider: "sample"; glossaryVersion: null };
  } | null>(null);
  const [visible, setVisible] = useState(false);
  const pair = commentSource
    ? {
        sourceLanguage: locale === "zh" ? ("en" as const) : ("zh" as const),
        targetLanguage: locale === "zh" ? ("zh-CN" as const) : ("en" as const),
      }
    : translationLanguagePair(text);
  const localAvailability = useSyncExternalStore(
    browserModel.subscribe,
    () => browserModel.availability(pair),
    () => "checking",
  );
  const localDisabled =
    commentSource === "other" ||
    localAvailability === "checking" ||
    localAvailability === "unsupported" ||
    localAvailability === "unavailable";
  const model =
    !commentSource &&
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
      if (commentSource && !manual) return;
      if (
        !text.trim() ||
        text.length > MAX_TRANSLATION_LENGTH ||
        (commentSource === "other" && selectedModel === "chrome")
      ) {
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
        // Keep built-in demo comments usable offline without attributing a
        // saved example to a live provider. Explicit model choices still run.
        const sample =
          process.env.NEXT_PUBLIC_WAHO_SANDBOX === "1" &&
          commentSource &&
          selectedModel === "auto" &&
          !debugServiceControlled("translation")
            ? (
                await import("@/lib/development/translated-comments")
              ).exampleComment(text, pair.targetLanguage)
            : undefined;
        if (activeKeyRef.current !== requestKey) return;
        const result = sample
          ? {
              translation: sample,
              provider: "sample" as const,
              glossaryVersion: null,
            }
          : await requestTextTranslation(
              text,
              selectedModel,
              manual,
              {
                onQueued: () => setStatus("queued"),
                onStarted: () => setStatus("loading"),
                onDownload: () => setStatus("downloading"),
                canStart: () =>
                  activeKeyRef.current === requestKey &&
                  (manual ||
                    (isIntersectingRef.current && automaticRef.current)),
              },
              commentSource ? pair.targetLanguage : undefined,
              commentSource ? { kind: "student-review" } : undefined,
              commentSource === "other",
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
    [
      commentSource,
      contentId,
      locale,
      model,
      pair.sourceLanguage,
      pair.targetLanguage,
      setTranslationState,
      setVisible,
      text,
    ],
  );
  async function showCachedTranslation() {
    const requestKey = key;
    setStatusState({ key: requestKey, value: "loading" });
    const version =
      translationState?.key === requestKey &&
      translationState.value.provider === "sample"
        ? null
        : (await readTranslationGlossary(true)).version;
    if (activeKeyRef.current !== requestKey) return;
    if (
      translationState?.key !== requestKey ||
      translationState.value.glossaryVersion !== version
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
    closeModelChoices();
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
    if (!commentSource && (visible || status !== "idle" || value === "chrome"))
      void translate(true, value);
  }
  const labels =
    locale === "zh"
      ? {
          translate: commentSource ? "翻译为中文" : "翻译",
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
          translate: commentSource ? "Translate to English" : "Translate",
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
    },
    {
      value: "bilibili-35b",
      label: locale === "zh" ? "Bilibili 翻译 API" : "Bilibili Translation API",
      hint: "Index-Translate · 35B-A3B",
    },
    {
      value: "bilibili-9b",
      label: locale === "zh" ? "Bilibili 翻译 API" : "Bilibili Translation API",
      hint: "Index-Translate · 9B",
    },
    {
      value: "ollama",
      label: "kjch ai service",
      hint: "HY-MT1.5 · 1.8B",
    },
    {
      value: "google",
      label: labels.googleProvider,
      hint: labels.googleHint,
    },
  ] satisfies { value: TranslationModel; label: string; hint: string }[];
  const selectedBilibili = model.startsWith("bilibili-");
  const selectedModel = modelOptions.find((option) => option.value === model)!;
  const translatedResult =
    translationState?.key === key ? translationState.value : null;
  const translation = translatedResult
    ? translationDisplayText(translatedResult.translation, text)
    : null;
  const showingTranslation = visible && translation !== null;
  const provider = showingTranslation ? translatedResult?.provider : null;
  const [expandedText, setExpandedText] = useState<string | null>(null);
  const expanded = preview && expandedText === text;
  const [overflows, setOverflows] = useState(false);
  const lines = showingTranslation && mode === "bilingual" ? 1 : 2;
  useEffect(() => {
    if (!preview || !contentRef.current) return;
    const blocks = contentRef.current.querySelectorAll<HTMLElement>(
      ":scope > [data-translation-copy]",
    );
    const observer = new ResizeObserver(() => {
      setOverflows(
        Array.from(blocks).some((block) => {
          const lineHeight = parseFloat(getComputedStyle(block).lineHeight);
          return block.scrollHeight > lineHeight * lines + 1;
        }),
      );
    });
    blocks.forEach((block) => observer.observe(block));
    return () => observer.disconnect();
  }, [preview, text, translation, showingTranslation, mode, lines]);
  const lineClamp =
    preview && !expanded && (lines === 1 ? "line-clamp-1" : "line-clamp-2");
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
  const modelChoices = (
    <DropdownMenu.RadioGroup value={model} onValueChange={chooseModel}>
      {modelOptions.map(({ value, label, hint }) => (
        <DropdownMenu.RadioItem
          key={value}
          value={value}
          textValue={value.startsWith("bilibili-") ? label + " " + hint : label}
          className="flex min-h-11.5 cursor-pointer items-center gap-[9px] rounded-[4px] p-[7px_8px] text-meta text-secondary-foreground [outline:none] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-disabled]]:pointer-events-none [&[data-disabled]]:cursor-not-allowed [&[data-disabled]]:text-muted-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none]"
          data-translation-model={value}
          disabled={value === "chrome" && localDisabled}
          onSelect={(event) => {
            if (translationGuide.isSettingsGuided(contentId))
              event.preventDefault();
          }}
        >
          <TranslationModelIcon
            model={value}
            disabled={value === "chrome" && localDisabled}
          />
          <span className="grid min-w-0 gap-[3px] leading-[1.35]">
            <span
              className={
                value.startsWith("bilibili-") ? "text-[#a32f62]" : undefined
              }
            >
              {label}
            </span>
            <span className="filter-match-count text-meta text-muted-foreground">
              {hint}
            </span>
          </span>
          <DropdownMenu.ItemIndicator className="ml-auto [flex:0_0_auto] text-primary">
            <Check className="shrink-0" size={13} aria-hidden="true" />
          </DropdownMenu.ItemIndicator>
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
  return (
    <Container
      className={cn(
        className,
        "min-w-0",

        compact &&
          "max-w-full items-center gap-x-1 gap-y-0.5 [font-size:inherit]",
      )}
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
        <span
          dir={commentSource ? "auto" : undefined}
          id={contentId + "-original"}
          data-translation-copy
          className={cn(
            "min-w-0 wrap-anywhere whitespace-pre-wrap",
            compact ? "inline max-w-full [font-size:inherit]" : "block",
            lineClamp,
          )}
        >
          {text}
        </span>
      ) : null}
      {showingTranslation ? (
        <span
          id={contentId + "-translated"}
          data-translation-copy
          className={cn(
            "min-w-0 wrap-anywhere whitespace-pre-wrap",
            compact && mode === "replace"
              ? "inline max-w-full [font-size:inherit]"
              : "block",
            mode === "bilingual" &&
              "border-l-2 border-[var(--accent-border)] text-secondary-foreground",
            mode === "bilingual" &&
              (compact
                ? "mt-0.75 basis-full pl-1.25 [font-size:inherit]"
                : "mt-1.75 pl-2.25"),
            lineClamp,
          )}
          lang={pair.targetLanguage}
        >
          {translation}
        </span>
      ) : null}
      <span
        className={`group/translation-tools relative max-w-full min-w-0 flex-wrap items-center align-middle ${preview ? "w-fit" : ""} ${compact ? "mt-0 inline-flex w-auto gap-0" : "mt-1 flex gap-1"}`}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-[5px] border border-transparent bg-transparent text-meta leading-[1.3] text-muted-foreground hover:border-[var(--accent-border)] hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${compact ? "min-h-5.5 w-5.5 min-w-5.5 p-0.5 [@media_(pointer:_coarse)]:min-h-7 [@media_(pointer:_coarse)]:min-w-7" : "min-h-6.25 min-w-6.75 px-1.25 py-0.75 [@media_(pointer:_coarse)]:min-h-9 [@media_(pointer:_coarse)]:min-w-9"}`}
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
            <Languages className="shrink-0" size={13} aria-hidden="true" />
          )}
          <span
            className={
              compact
                ? "absolute size-px overflow-hidden [clip-path:inset(50%)]"
                : undefined
            }
          >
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
            if (open) {
              setPortalContainer(
                settingsRef.current?.closest<HTMLElement>('[role="dialog"]') ??
                  null,
              );
              setCompactMenus(window.matchMedia("(max-width: 600px)").matches);
              translationGuide.openSettings(contentId);
            } else translationGuide.closeSettings(contentId);
            if (!open) setModelMenuOpen(false);
            setMenuOpen(open);
          }}
        >
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-[5px] border border-transparent bg-transparent text-muted-foreground hover:border-[var(--accent-border)] hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-expanded:border-[var(--accent-border)] aria-expanded:bg-accent aria-expanded:text-accent-foreground data-[auto=true]:bg-accent data-[auto=true]:text-primary ${compact ? "min-h-5.5 w-5.5 min-w-5.5 p-0.5 [@media_(pointer:_coarse)]:min-h-7 [@media_(pointer:_coarse)]:min-w-7" : "min-h-6.25 w-6.75 min-w-6.75 p-0 [@media_(pointer:_coarse)]:min-h-9 [@media_(pointer:_coarse)]:min-w-9"}`}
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
              className="group/translation-menu grid max-h-[var(--radix-dropdown-menu-content-available-height)] w-max max-w-[min(270px,_calc(100vw_-_20px))] min-w-[min(238px,_calc(100vw_-_20px))] gap-0.75 overflow-y-auto rounded-md border border-border bg-white p-1.25 shadow-[0_8px_24px_color-mix(in_srgb,_var(--ink)_14%,_transparent)] data-[state=open]:origin-[var(--radix-dropdown-menu-content-transform-origin)] data-[state=open]:[animation:ui-components-translation-translate-text-menu-in_180ms_ease-out] motion-reduce:data-[state=open]:animate-none"
              aria-label={labels.settings}
              data-translation-popover
              align="start"
              side="bottom"
              sideOffset={6}
              collisionPadding={10}
              sticky="always"
              onPointerOutCapture={(event) => {
                // The compact submenu covers parent items. Crossing into it must
                // not let their synthetic mouse-leave handler refocus the parent.
                if (
                  compactMenus &&
                  event.relatedTarget instanceof Node &&
                  event.currentTarget.contains(event.target as Node) &&
                  modelGroupRef.current?.contains(event.relatedTarget)
                )
                  event.preventDefault();
              }}
              onClick={(event) => event.stopPropagation()}
            >
              {!commentSource && (
                <>
                  <TranslationSettingsGuide contentId={contentId} />
                  <DropdownMenu.CheckboxItem
                    className="flex min-h-[35px] cursor-pointer items-center justify-between gap-4 rounded-[4px] bg-transparent p-[6px_7px] text-control font-medium text-secondary-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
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
                      className="flex h-[17px] w-[29px] [flex:0_0_auto] items-center rounded-[999px] bg-secondary p-0.5 [border:1px_solid_var(--line)] [&[data-checked='true']]:border-primary [&[data-checked='true']]:bg-primary"
                      data-checked={automatic}
                    >
                      <span
                        className={`size-2.75 rounded-full bg-white shadow-[0_1px_3px_color-mix(in_srgb,_var(--ink)_20%,_transparent)] transition-transform duration-160 ease-[ease] motion-reduce:transition-none ${automatic ? "translate-x-2.75" : ""}`}
                      />
                    </span>
                  </DropdownMenu.CheckboxItem>
                  <span className="px-[7px] pb-1 text-[12px] leading-[18px] text-muted-foreground">
                    {labels.autoHint}
                  </span>
                  <DropdownMenu.CheckboxItem
                    className="flex min-h-[35px] cursor-pointer items-center justify-between gap-4 rounded-[4px] bg-transparent p-[6px_7px] text-control font-medium text-secondary-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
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
                      className="flex h-[17px] w-[29px] [flex:0_0_auto] items-center rounded-[999px] bg-secondary p-0.5 [border:1px_solid_var(--line)] [&[data-checked='true']]:border-primary [&[data-checked='true']]:bg-primary"
                      data-checked={automaticCloud}
                    >
                      <span
                        className={`size-2.75 rounded-full bg-white shadow-[0_1px_3px_color-mix(in_srgb,_var(--ink)_20%,_transparent)] transition-transform duration-160 ease-[ease] motion-reduce:transition-none ${automaticCloud ? "translate-x-2.75" : ""}`}
                      />
                    </span>
                  </DropdownMenu.CheckboxItem>
                  <span className="px-[7px] pb-1 text-[12px] leading-[18px] text-muted-foreground">
                    {labels.autoCloudHint}
                  </span>
                  <DropdownMenu.Separator className="m-[2px_3px] h-[1px] bg-border" />
                </>
              )}
              <DropdownMenu.Sub
                open={modelMenuOpen}
                onOpenChange={(open) => {
                  setModelMenuOpen(open);
                  if (open) void browserModel.check(pair, true);
                }}
              >
                <DropdownMenu.SubTrigger
                  ref={modelTriggerRef}
                  onKeyDown={(event) => {
                    if (["ArrowRight", "Enter", " "].includes(event.key)) {
                      requestAnimationFrame(() =>
                        modelGroupRef.current
                          ?.querySelector<HTMLElement>(
                            '[aria-checked="true"]:not([data-disabled])',
                          )
                          ?.focus({ preventScroll: true }),
                      );
                    }
                  }}
                  className="flex min-h-[33px] cursor-pointer items-center gap-2 gap-[7px] rounded-[4px] bg-transparent p-[5px_7px] text-left text-meta whitespace-normal text-secondary-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none] [&[data-state='open']]:bg-accent [&[data-state='open']]:text-accent-foreground [&[data-state='open']]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
                >
                  <TranslationModelIcon
                    model={model}
                    disabled={model === "chrome" && localDisabled}
                  />
                  <span className="shrink-0">{labels.model}</span>
                  <span
                    className={cn(
                      "ml-auto min-w-0 text-right text-meta wrap-anywhere text-muted-foreground",
                      selectedBilibili && "text-[#a32f62]",
                    )}
                  >
                    {selectedBilibili
                      ? selectedModel.hint
                      : selectedModel.label}
                  </span>
                  <ChevronRight
                    size={12}
                    className="shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </DropdownMenu.SubTrigger>
                <DropdownMenu.Portal container={portalContainer}>
                  <DropdownMenu.SubContent
                    ref={modelGroupRef}
                    aria-label={labels.model}
                    data-translation-popover
                    data-translation-model-menu
                    sideOffset={compactMenus ? -218 : 6}
                    alignOffset={-5}
                    collisionPadding={10}
                    sticky="always"
                    className="grid max-h-[var(--radix-dropdown-menu-content-available-height)] w-[min(250px,calc(100vw-20px))] gap-1 overflow-y-auto rounded-md border border-border bg-card p-1.5 shadow-popover"
                    onEscapeKeyDown={(event) => {
                      event.preventDefault();
                      closeModelChoices();
                    }}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {compactMenus && (
                      <DropdownMenu.Item
                        className="flex min-h-10 items-center gap-2 rounded px-2 text-control text-muted-foreground data-highlighted:bg-muted"
                        onSelect={(event) => {
                          event.preventDefault();
                          closeModelChoices();
                        }}
                      >
                        <ChevronRight
                          size={14}
                          className="rotate-180"
                          aria-hidden="true"
                        />
                        {locale === "zh" ? "返回设置" : "Back to settings"}
                      </DropdownMenu.Item>
                    )}
                    {modelChoices}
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
                  className="flex min-h-[33px] cursor-pointer items-center gap-2 rounded-[4px] bg-transparent p-[5px_7px] text-left text-meta whitespace-normal text-secondary-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
                  data-analytics-action="translation_mode_bilingual"
                  onSelect={(event) => {
                    if (translationGuide.isSettingsGuided(contentId))
                      event.preventDefault();
                  }}
                >
                  {mode === "bilingual" ? (
                    <Check className="shrink-0" size={13} aria-hidden="true" />
                  ) : (
                    <WholeWord
                      className="shrink-0"
                      size={13}
                      aria-hidden="true"
                    />
                  )}
                  <span className="grid gap-[3px]">
                    <span>{labels.bilingual}</span>
                    <span className="filter-match-count hidden text-meta leading-[1.5] text-muted-foreground group-has-[[data-translation-settings-guide]]/translation-menu:block">
                      {locale === "zh"
                        ? "原文和译文一起看，方便对照"
                        : "Keep both versions for comparison"}
                    </span>
                  </span>
                </DropdownMenu.RadioItem>
                <DropdownMenu.RadioItem
                  value="replace"
                  className="flex min-h-[33px] cursor-pointer items-center gap-2 rounded-[4px] bg-transparent p-[5px_7px] text-left text-meta whitespace-normal text-secondary-foreground [border:0] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-accent [&:hover]:text-accent-foreground [&[data-highlighted]]:bg-accent [&[data-highlighted]]:text-accent-foreground [&[data-highlighted]]:[outline:none] [&[data-state='checked']]:bg-accent [&[data-state='checked']]:text-accent-foreground [&[data-state='checked']]:[outline:none] [@media_(pointer:_coarse)]:min-h-10.5"
                  data-analytics-action="translation_mode_replace"
                  onSelect={(event) => {
                    if (translationGuide.isSettingsGuided(contentId))
                      event.preventDefault();
                  }}
                >
                  {mode === "replace" ? (
                    <Check className="shrink-0" size={13} aria-hidden="true" />
                  ) : (
                    <Languages
                      className="shrink-0"
                      size={13}
                      aria-hidden="true"
                    />
                  )}
                  <span className="grid gap-[3px]">
                    <span>{labels.replace}</span>
                    <span className="filter-match-count hidden text-meta leading-[1.5] text-muted-foreground group-has-[[data-translation-settings-guide]]/translation-menu:block">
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
        {preview && overflows ? (
          <button
            type="button"
            className="min-h-7 rounded-sm px-1 text-meta font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            aria-expanded={expanded}
            aria-controls={[
              (!showingTranslation || mode === "bilingual") &&
                contentId + "-original",
              showingTranslation && contentId + "-translated",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={() => setExpandedText(expanded ? null : text)}
          >
            {locale === "zh"
              ? expanded
                ? "收起简介"
                : "展开简介"
              : expanded
                ? "Show less"
                : "Show more"}
          </button>
        ) : null}
        {provider === "sample" ? (
          <span
            className="text-meta font-medium text-[#166b50]"
            data-translation-provider="sample"
          >
            {locale === "zh" ? "DEV · 样例译文" : "DEV · Sample translation"}
          </span>
        ) : provider && !compact ? (
          <TranslationSources providers={[provider]} locale={locale} />
        ) : null}
        {status === "error" ? (
          <span
            className="filter-match-count ml-1 [display:inline-block] min-w-0 text-meta leading-[1.4] [color:#9b3c42] text-muted-foreground"
            role="status"
          >
            {model === "auto" ? labels.unavailable : labels.selectedUnavailable}
          </span>
        ) : null}
        {locale === "zh" && !compact && !commentSource ? (
          // Reserve space only on the guided toolbar. Long labels can wrap
          // without the hint covering the next line or the course ratings.
          <span
            aria-hidden="true"
            data-translation-guide-space
            className="ml-1 hidden h-7 w-37 max-w-full shrink-0 group-has-[[data-translation-guide-target]]/translation-tools:block [@media_(pointer:_coarse)]:h-11"
          />
        ) : null}
      </span>
    </Container>
  );
}
