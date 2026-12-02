"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  requestTextTranslation,
  readTranslationGlossary,
} from "@/lib/translation/text-client";
import { translateSyllabus } from "@/lib/syllabus/translation";
import { TranslationSources } from "@/components/translation/translation-sources";
import type { TranslationModel, TranslationProvider } from "@/lib/translation/service";
import { translationLanguagePair } from "@/lib/translation/service";
import { cleanOfficialSyllabusHtml } from "@/lib/syllabus/official-render";
import { syllabusSectionBody } from "@/lib/syllabus/insights";
import type { SyllabusSection } from "@/lib/syllabus/content";
import type { SyllabusDocument } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
export function HighlightTranslation({
  document,
  model,
  section,
  locale,
  children,
}: {
  document: SyllabusDocument;
  model: TranslationModel;
  section: SyllabusSection;
  locale: Locale;
  children: ReactNode;
}) {
  const [providers, setProviders] = useState<TranslationProvider[]>([]);
  const [html, setHtml] = useState("");
  const [glossaryVersion, setGlossaryVersion] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  async function translate() {
    if (busy) return;
    if (html && visible) {
      setVisible(false);
      return;
    }
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setFailed(false);
    const target = translationLanguagePair(section.text).targetLanguage;
    try {
      const glossary = await readTranslationGlossary(true);
      if (controller.signal.aborted) return;
      if (html && glossaryVersion === glossary.version) {
        setVisible(true);
        return;
      }
      const used = new Set<TranslationProvider>();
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
        async (source, context) => {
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
        },
        { mode: "bilingual", target, signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setProviders([...used]);
        setHtml(
          cleanOfficialSyllabusHtml(
            syllabusSectionBody(result.components[0].html),
          ),
        );
        setVisible(true);
        setGlossaryVersion(glossary.version);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <div className="sticky -top-3.5 z-[1] mb-[5px] flex flex-wrap items-center gap-2 py-[3px_8px] [background:var(--subtle-surface)] [&_small]:text-meta [&_small]:text-muted-foreground">
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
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
                : html
                  ? "Show translation"
                  : "Translate this section",
            busy
              ? "正在翻译…"
              : visible
                ? "查看原文"
                : html
                  ? "查看译文"
                  : "翻译此分区",
          )}
        </Button>
        {visible ? (
          <small>
            {text(
              locale,
              "Bilingual · machine translation",
              "双语对照 · 机器翻译",
            )}
          </small>
        ) : null}
        {visible ? <TranslationSources providers={providers} locale={locale} /> : null}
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
      {visible ? (
        <div
          className="text-control leading-[1.8] wrap-anywhere text-secondary-foreground [&_:is(td,_th)]:p-[6px_8px] [&_:is(td,_th)]:[border:1px_solid_var(--line)] [&_:is(ul,_ol)]:pl-5 [&_:is(ul,_ol)]:[list-style:revert] [&_a]:text-primary [&_a]:underline [&_p]:m-[0_0_9px] [&_table]:block [&_table]:max-w-full [&_table]:[border-collapse:collapse] [&_table]:overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        children
      )}
    </>
  );
}
