"use client";
import { useSyllabusModel } from "./use-syllabus-model";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useEffect, useId, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { useTranslationPreferences } from "@/components/translation/translate-text";
import {
  TranslationModelIcon,
  TranslationSources,
} from "@/components/translation/translation-sources";
import type {
  TranslationModel,
  TranslationProvider,
} from "@/lib/translation/service";
import {
  type DisplayTranslation,
  requestTextTranslation,
  readTranslationGlossary,
} from "@/lib/translation/text-client";
import {
  translateSyllabus,
  type SyllabusTranslationMode,
} from "@/lib/syllabus/translation";
import type { SyllabusDocument } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
export function SyllabusTranslation({
  document,
  onDocument,
  locale,
}: {
  document: SyllabusDocument;
  onDocument: (document: SyllabusDocument | null) => void;
  locale: Locale;
}) {
  const controlsId = useId();
  const [expanded, setExpanded] = useState(false);
  const { model: preferredModel } = useTranslationPreferences();
  const [modelOverride, setModelOverride] = useState<TranslationModel | null>(
    null,
  );
  const [mode, setMode] = useState<SyllabusTranslationMode>("bilingual"),
    [target, setTarget] = useState<"zh-CN" | "en">("zh-CN"),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState({ done: 0, total: 0 }),
    [notice, setNotice] = useState(""),
    [active, setActive] = useState(false),
    [completed, setCompleted] = useState<{
      providers: TranslationProvider[];
      mode: SyllabusTranslationMode;
      target: "en" | "zh-CN";
    } | null>(null);
  const { model, availability, localDisabled, prepare } = useSyllabusModel(
    modelOverride ?? preferredModel,
    target,
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const localHint =
    availability === "checking"
      ? text(locale, "Checking browser support…", "正在检查浏览器支持…")
      : availability === "unsupported"
        ? text(
            locale,
            "This browser does not support on-device translation.",
            "当前浏览器不支持本机翻译。",
          )
        : availability === "unavailable"
          ? text(
              locale,
              "This browser has no model for this language pair.",
              "当前浏览器没有适用于此语言组合的模型。",
            )
          : availability === "downloadable" || availability === "downloading"
            ? text(locale, "Model download required", "需要下载本机模型")
            : "";
  const controller = useRef<AbortController | null>(null),
    cache = useRef(new Map<string, DisplayTranslation>());
  useDraftGuard(busy);
  useEffect(() => () => controller.current?.abort(), []);
  async function run() {
    if (busy) return;
    const job = new AbortController();
    controller.current = job;
    setBusy(true);
    setNotice("");
    setProgress({ done: 0, total: 0 });
    try {
      if (
        !(await prepare(locale, trigger.current, job.signal)) ||
        job.signal.aborted
      )
        return;
      const glossary = await readTranslationGlossary(true);
      const used = new Set<TranslationProvider>();
      const result = await translateSyllabus(
        document,
        async (source, context) => {
          const key = JSON.stringify([
            glossary.version,
            model,
            target,
            context,
            source,
          ]);
          const previous = cache.current.get(key);
          if (previous) {
            used.add(previous.provider);
            return previous.translation;
          }
          const result = await requestTextTranslation(
            source,
            model,
            true,
            { canStart: () => !job.signal.aborted },
            target,
            context,
          );
          if (result.glossaryVersion !== glossary.version)
            throw Error("Academic glossary changed during translation.");
          used.add(result.provider);
          cache.current.set(key, result);
          while (cache.current.size > 600)
            cache.current.delete(cache.current.keys().next().value!);
          return result.translation;
        },
        {
          mode,
          target,
          signal: job.signal,
          onProgress: (done, total) => setProgress({ done, total }),
        },
      );
      if (!job.signal.aborted) {
        onDocument(result);
        setActive(true);
        setCompleted({ mode, target, providers: [...used] });
      }
    } catch {
      if (!job.signal.aborted)
        setNotice(
          text(
            locale,
            "Translation stopped. Completed paragraphs are cached; retry to continue.",
            "翻译中断，已完成段落已缓存，可重试继续。",
          ),
        );
      job.abort();
    } finally {
      if (controller.current === job) setBusy(false);
    }
  }
  return (
    <section className="my-4 min-w-0 rounded-lg border border-border bg-card text-control [&_p]:mt-2 [&_p]:text-meta [&_p]:leading-relaxed [&_p]:text-muted-foreground">
      <button
        type="button"
        ref={trigger}
        className="grid w-full cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-x-2 rounded-[inherit] px-3 py-2.5 text-left text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:flex"
        aria-describedby={controlsId + "-summary"}
        aria-label={text(
          locale,
          expanded
            ? "Collapse syllabus translation"
            : "Expand syllabus translation",
          expanded ? "收起大纲翻译" : "展开大纲翻译",
        )}
        aria-expanded={expanded}
        aria-controls={controlsId}
        onClick={() => setExpanded((value) => !value)}
      >
        <Iconify iconify="lucide:languages" size={16} className="row-span-2" />
        <strong className="text-control">
          {text(locale, "Syllabus translation", "大纲翻译")}
        </strong>
        <small
          id={controlsId + "-summary"}
          className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-center gap-1 text-meta text-muted-foreground sm:ml-auto"
        >
          {busy
            ? `${progress.done}/${progress.total}`
            : active
              ? text(locale, "Translation active", "译文已开启")
              : expanded
                ? text(
                    locale,
                    "Machine translation · confirm against the source",
                    "机器翻译 · 请核对原文",
                  )
                : text(
                    locale,
                    "Translate document & PDF on demand",
                    "按需翻译全文与 PDF",
                  )}
          {active && completed && !busy ? (
            <TranslationSources
              providers={completed.providers}
              locale={locale}
            />
          ) : null}
        </small>
        <Iconify
          iconify="lucide:chevron-down"
          size={16}
          className="col-start-3 row-span-2 row-start-1 shrink-0 transition-transform data-[expanded=true]:rotate-180 motion-reduce:transition-none"
          data-expanded={expanded}
        />
      </button>
      <div
        id={controlsId}
        hidden={!expanded}
        className="border-t border-border px-3 pb-3"
      >
        <div className="mt-[13px] flex flex-wrap items-end gap-[9px] max-[600px]:[&_>_button]:[flex:1] [&_label]:grid [&_label]:min-w-27.5 [&_label]:[flex:1] [&_label]:gap-[5px] [&_label]:text-meta [&_label]:text-muted-foreground">
          <label>
            {text(locale, "Translation service", "翻译服务")}
            <ChoiceSelect
              aria-label={text(locale, "Translation service", "翻译服务")}
              aria-describedby={
                localDisabled ? controlsId + "-availability" : undefined
              }
              disabled={busy}
              value={model}
              optionIcon={(id) => (
                <TranslationModelIcon
                  model={id as TranslationModel}
                  disabled={id === "chrome" && localDisabled}
                />
              )}
              onValueChange={(value) =>
                setModelOverride(value as TranslationModel)
              }
            >
              <option value="auto">
                {text(locale, "Automatic", "自动选择")}
              </option>
              <option value="chrome" disabled={localDisabled}>
                {text(locale, "Chrome on-device model", "Chrome 本机模型")}
                {localHint ? " · " + localHint : ""}
              </option>
              <option value="bilibili-35b">
                {text(locale, "Bilibili Translation API", "Bilibili 翻译 API")}{" "}
                · Index-Translate · 35B-A3B
              </option>
              <option value="bilibili-9b">
                {text(locale, "Bilibili Translation API", "Bilibili 翻译 API")}{" "}
                · Index-Translate · 9B
              </option>
              <option value="ollama">kjch ai service</option>
              <option value="google">Google</option>
            </ChoiceSelect>
          </label>
          <label>
            {text(locale, "Language", "目标语言")}
            <ChoiceSelect
              aria-label={text(locale, "Target language", "目标语言")}
              value={target}
              disabled={busy}
              onValueChange={(value) => setTarget(value as "zh-CN" | "en")}
            >
              <option value="zh-CN">简体中文</option>
              <option value="en">English</option>
            </ChoiceSelect>
          </label>
          <label>
            {text(locale, "Display & PDF", "显示与 PDF")}
            <ChoiceSelect
              aria-label={text(locale, "Display & PDF", "显示与 PDF")}
              value={mode}
              disabled={busy}
              onValueChange={(value) =>
                setMode(value as SyllabusTranslationMode)
              }
            >
              <option value="bilingual">
                {text(locale, "Bilingual", "双语对照")}
              </option>
              <option value="replace">
                {text(locale, "Replace original", "替换原文")}
              </option>
            </ChoiceSelect>
          </label>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || (model === "chrome" && localDisabled)}
            onClick={() => void run()}
          >
            {busy ? (
              <Iconify
                iconify="lucide:loader-circle"
                size={14}
                className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
              />
            ) : (
              <Iconify iconify="lucide:languages" size={14} />
            )}{" "}
            {text(
              locale,
              busy ? "Translating…" : "Translate document",
              busy ? "正在翻译…" : "翻译全文",
            )}
          </Button>
          {busy ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                controller.current?.abort();
                setBusy(false);
              }}
            >
              <Iconify iconify="lucide:x" size={14} />
              {text(locale, "Cancel", "取消")}
            </Button>
          ) : active ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onDocument(null);
                setActive(false);
              }}
            >
              {text(locale, "Show original", "查看原文")}
            </Button>
          ) : null}
        </div>
        {localDisabled && <p id={controlsId + "-availability"}>{localHint}</p>}
        {busy ? (
          <div className="course-credits preview-summary-label helper-text mt-3 flex items-center gap-2.5 text-meta text-muted-foreground [&_progress]:h-[5px] [&_progress]:[flex:1] [&_progress]:[accent-color:var(--primary)]">
            <progress value={progress.done} max={progress.total || 1} />
            <span>
              {progress.done}/{progress.total}
            </span>
          </div>
        ) : null}
        {notice ? <p role="status">{notice}</p> : null}
        {active ? (
          <p>
            <strong>
              {text(locale, "Current version: ", "当前译文：")}
              {completed?.target === "en" ? "English" : "简体中文"} ·{" "}
              {text(
                locale,
                completed?.mode === "replace" ? "Replacement" : "Bilingual",
                completed?.mode === "replace" ? "替换原文" : "双语对照",
              )}
            </strong>
            {" · "}
            {text(
              locale,
              "Preview and PDF use this translated version. Change the mode and translate again to switch output.",
              "下方预览与 PDF 下载均使用此译文；切换模式后再次翻译即可更新。",
            )}
          </p>
        ) : null}
      </div>
    </section>
  );
}
