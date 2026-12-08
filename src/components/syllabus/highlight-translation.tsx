"use client";
import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  requestTextTranslation,
  readTranslationGlossary,
} from "@/lib/translation/text-client";
import { ScheduleTimeline } from "./schedule-timeline";
import { useSyllabusModel } from "./use-syllabus-model";
import {
  translateSyllabus,
  translateSyllabusLines,
} from "@/lib/syllabus/translation";
import { TranslationSources } from "@/components/translation/translation-sources";
import type {
  TranslationContext,
  TranslationModel,
  TranslationProvider,
} from "@/lib/translation/service";
import { translationLanguagePair } from "@/lib/translation/service";
import { cleanOfficialSyllabusHtml } from "@/lib/syllabus/official-render";
import {
  scheduleTranslationLines,
  syllabusSectionBody,
  type SyllabusSchedule,
} from "@/lib/syllabus/insights";
import type { SyllabusSection } from "@/lib/syllabus/content";
import type { SyllabusDocument } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
export function HighlightTranslation({
  document,
  model: preferredModel,
  section,
  locale,
  schedule,
  actionSlot,
}: {
  document: SyllabusDocument;
  model: TranslationModel;
  section: SyllabusSection;
  locale: Locale;
  schedule: SyllabusSchedule | null;
  actionSlot: HTMLDivElement | null;
}) {
  const [providers, setProviders] = useState<TranslationProvider[]>([]);
  const [html, setHtml] = useState("");
  const [translations, setTranslations] = useState<
    ReadonlyMap<string, string> | undefined
  >();
  const translated = Boolean(html || translations);
  const target = translationLanguagePair(section.text).targetLanguage;
  const { model, prepare, localDisabled } = useSyllabusModel(
    preferredModel,
    target,
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const contentId = useId();
  const [glossaryVersion, setGlossaryVersion] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      job.current?.abort();
      job.current = null;
    },
    [],
  );
  async function translate() {
    if (busy) return;
    if (translated && visible) {
      setVisible(false);
      return;
    }
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setFailed(false);
    try {
      const glossary = await readTranslationGlossary(true);
      if (controller.signal.aborted) return;
      if (translated && glossaryVersion === glossary.version) {
        setVisible(true);
        return;
      }
      if (
        !(await prepare(locale, trigger.current, controller.signal)) ||
        controller.signal.aborted
      )
        return;
      const used = new Set<TranslationProvider>();
      async function translateLine(
        source: string,
        context: TranslationContext,
      ) {
        const result = await requestTextTranslation(
          source,
          model,
          true,
          { canStart: () => !controller.signal.aborted },
          target,
          context,
        );
        if (result.glossaryVersion !== glossary.version)
          throw Error("Academic glossary changed during translation.");
        used.add(result.provider);
        return result.translation;
      }
      if (schedule?.items.length) {
        const lines = scheduleTranslationLines(schedule);
        const results = lines.length
          ? await translateSyllabusLines(document, lines, translateLine, {
              signal: controller.signal,
            })
          : [];
        if (!controller.signal.aborted)
          setTranslations(
            new Map(lines.map((line, index) => [line, results[index]])),
          );
      } else {
        const result = await translateSyllabus(
          {
            ...document,
            components: [
              {
                id: section.id,
                type: "text",
                order: 0,
                locale: "en-US",
                html: section.html,
              },
            ],
          },
          translateLine,
          { mode: "bilingual", target, signal: controller.signal },
        );
        if (!controller.signal.aborted)
          setHtml(
            cleanOfficialSyllabusHtml(
              syllabusSectionBody(result.components[0].html),
            ),
          );
      }
      if (!controller.signal.aborted) {
        setProviders([...used]);
        setVisible(true);
        setGlossaryVersion(glossary.version);
      }
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true);
        controller.abort();
      }
    } finally {
      if (job.current === controller) setBusy(false);
    }
  }
  return (
    <>
      {actionSlot &&
        createPortal(
          <Button
            ref={trigger}
            type="button"
            size="xs"
            variant="outline"
            className="w-fit text-meta text-primary"
            disabled={busy || (model === "chrome" && localDisabled)}
            aria-controls={contentId}
            aria-pressed={visible}
            onClick={() => void translate()}
          >
            {busy ? (
              <Iconify
                iconify="lucide:loader-circle"
                size={13}
                className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
              />
            ) : (
              <Iconify iconify="lucide:languages" size={13} />
            )}
            {text(
              locale,
              busy
                ? "Translating…"
                : visible
                  ? "Show original"
                  : translated
                    ? "Show translation"
                    : "Translate this section",
              busy
                ? "正在翻译…"
                : visible
                  ? "查看原文"
                  : translated
                    ? "查看译文"
                    : "翻译此分区",
            )}
          </Button>,
          actionSlot,
        )}
      {(visible || failed) && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground">
          {visible ? (
            <small>
              {text(
                locale,
                "Bilingual · machine translation",
                "双语对照 · 机器翻译",
              )}
            </small>
          ) : null}
          {visible ? (
            <TranslationSources providers={providers} locale={locale} />
          ) : null}
          {failed ? (
            <small role="status">
              {text(
                locale,
                "Translation unavailable. Try again.",
                "翻译暂不可用，请重试。",
              )}
            </small>
          ) : null}
        </div>
      )}
      <div id={contentId}>
        {schedule?.items.length ? (
          <ScheduleTimeline
            schedule={schedule}
            locale={locale}
            translations={visible ? translations : undefined}
            target={target}
          />
        ) : (
          <div
            className="text-control leading-[1.8] wrap-anywhere text-secondary-foreground [&_:is(td,_th)]:p-[6px_8px] [&_:is(td,_th)]:[border:1px_solid_var(--line)] [&_:is(ul,_ol)]:pl-5 [&_:is(ul,_ol)]:[list-style:revert] [&_a]:text-primary [&_a]:underline [&_p]:m-[0_0_9px] [&_table]:block [&_table]:max-w-full [&_table]:[border-collapse:collapse] [&_table]:overflow-x-auto"
            dangerouslySetInnerHTML={{
              __html: visible ? html : syllabusSectionBody(section.html),
            }}
          />
        )}
      </div>
    </>
  );
}
