"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { useTranslationPreferences } from "@/components/translation/translate-text";
import type { TranslationModel } from "@/lib/translation/service";
import {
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
  const model = modelOverride ?? preferredModel;
  const [mode, setMode] = useState<SyllabusTranslationMode>("bilingual"),
    [target, setTarget] = useState<"zh-CN" | "en">("zh-CN"),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState({ done: 0, total: 0 }),
    [notice, setNotice] = useState(""),
    [active, setActive] = useState(false),
    [completed, setCompleted] = useState<{
      mode: SyllabusTranslationMode;
      target: "en" | "zh-CN";
    } | null>(null);
  const controller = useRef<AbortController | null>(null),
    cache = useRef(new Map<string, string>());
  useDraftGuard(busy);
  useEffect(() => () => controller.current?.abort(), []);
  async function run() {
    if (busy) return;
    const job = new AbortController();
    controller.current = job;
    setBusy(true);
    setNotice("");
    try {
      const glossary = await readTranslationGlossary(true);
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
          if (previous) return previous;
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
          cache.current.set(key, result.translation);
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
        setCompleted({ mode, target });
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
    <section className="m-[16px_0] rounded-[13px] bg-card p-[15px] [border:1px_solid_var(--line)] [&_p]:m-[10px_0_0] [&_p]:text-meta [&_p]:leading-[1.7] [&_p]:text-muted-foreground">
      <div className="flex flex-wrap items-center gap-2 text-primary [&_small]:ml-auto [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:text-control [@media_(max-width:_600px)]:grid [@media_(max-width:_600px)]:grid-cols-[16px_minmax(0,_1fr)_32px] [@media_(max-width:_600px)]:gap-[4px_8px] [@media_(max-width:_600px)]:[&_>_button]:col-[3] [@media_(max-width:_600px)]:[&_>_button]:row-[1_/_3] [@media_(max-width:_600px)]:[&_>_svg]:col-[1] [@media_(max-width:_600px)]:[&_>_svg]:row-[1_/_3] [@media_(max-width:_600px)]:[&_>_svg]:mt-0.5 [@media_(max-width:_600px)]:[&_>_svg]:self-start [@media_(max-width:_600px)]:[&_small]:col-[2] [@media_(max-width:_600px)]:[&_small]:row-[2] [@media_(max-width:_600px)]:[&_small]:ml-0 [@media_(max-width:_600px)]:[&_strong]:col-[2] [@media_(max-width:_600px)]:[&_strong]:row-[1]">
        <Iconify iconify="lucide:languages" size={16} />
        <strong>{text(locale, "Syllabus translation", "大纲翻译")}</strong>
        <small>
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
        </small>
        <Button
          size="icon-sm"
          variant="ghost"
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
          <Iconify
            iconify="lucide:chevron-down"
            size={16}
            className="[transition:transform_160ms_ease] [&[data-expanded='true']]:[transform:rotate(180deg)]"
            data-expanded={expanded}
          />
        </Button>
      </div>
      <div id={controlsId} hidden={!expanded}>
        <div className="mt-[13px] flex flex-wrap items-end gap-[9px] [&_label]:grid [&_label]:min-w-27.5 [&_label]:[flex:1] [&_label]:gap-[5px] [&_label]:text-meta [&_label]:text-muted-foreground [&_select]:h-8.5 [&_select]:w-full [&_select]:min-w-0 [&_select]:rounded-[8px] [&_select]:bg-card [&_select]:p-[5px_8px] [&_select]:text-meta [&_select]:text-foreground [&_select]:[border:1px_solid_var(--line)] [@media_(max-width:_600px)]:[&_>_button]:[flex:1]">
          <label>
            {text(locale, "Translation service", "翻译服务")}
            <select
              disabled={busy}
              value={model}
              onChange={(e) =>
                setModelOverride(e.target.value as TranslationModel)
              }
            >
              <option value="auto">
                {text(locale, "Automatic", "自动选择")}
              </option>
              <option value="chrome">
                {text(locale, "Browser model", "浏览器模型")}
              </option>
              <option value="bilibili-35b">
                Bilibili · Index-Translate-35B-A3B
              </option>
              <option value="bilibili-9b">Bilibili · Index-Translate-9B</option>
              <option value="ollama">kjch ai service</option>
              <option value="google">Google</option>
            </select>
          </label>
          <label>
            {text(locale, "Language", "目标语言")}
            <select
              value={target}
              disabled={busy}
              onChange={(e) => setTarget(e.target.value as "zh-CN" | "en")}
            >
              <option value="zh-CN">简体中文</option>
              <option value="en">English</option>
            </select>
          </label>
          <label>
            {text(locale, "Display & PDF", "显示与 PDF")}
            <select
              value={mode}
              disabled={busy}
              onChange={(e) =>
                setMode(e.target.value as SyllabusTranslationMode)
              }
            >
              <option value="bilingual">
                {text(locale, "Bilingual", "双语对照")}
              </option>
              <option value="replace">
                {text(locale, "Replace original", "替换原文")}
              </option>
            </select>
          </label>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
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
