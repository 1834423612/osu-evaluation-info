"use client";
import { debugServiceControlled } from "@/lib/debug/services";
import { useEffect, useId, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { RmpFeedbackTag } from "./feedback-tag";
import { feedbackTagTone, type FeedbackTone } from "@/lib/rmp/insights";
import { text, type Locale } from "@/lib/i18n";
import {
  cloudFontSize,
  cloudWordAngle,
  packWordCloud,
} from "@/lib/rmp/word-cloud";
import {
  requestTextTranslation,
  readTranslationGlossary,
} from "@/lib/translation/text-client";
import { translationDisplayText } from "@/lib/translation/display-text";
import { TranslationSources } from "@/components/translation/translation-sources";
import {
  translationLanguagePair,
  type TranslationProvider,
} from "@/lib/translation/service";
import { useTranslationPreferences } from "@/components/translation/translate-text";
import { browserModel } from "@/components/translation/browser-model-store";
const toneLabels: Record<FeedbackTone, [string, string]> = {
  praise: ["Positive", "积极"],
  concern: ["Negative", "负面"],
  mixed: ["Mixed", "褒贬并存"],
  neutral: ["Neutral", "中立"],
};

export function RmpWordCloud({
  tags,
  locale,
  seed,
  profile = false,
}: {
  tags: {
    tag: string;
    count: number;
  }[];
  locale: Locale;
  seed: string;
  profile?: boolean;
}) {
  const tagsId = useId();
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const pending = useRef(false);
  const { model, automaticCloud } = useTranslationPreferences();
  const automaticRef = useRef(automaticCloud);
  useEffect(() => {
    automaticRef.current = automaticCloud;
  }, [automaticCloud]);
  const sourceKey = JSON.stringify(tags);
  const key = `${model}\0${sourceKey}`;
  const currentKey = useRef(key);
  const [state, setState] = useState<{
    key: string;
    words?: string[];
    providers?: TranslationProvider[];
    busy?: boolean;
    error?: boolean;
    visible?: boolean;
    automatic?: boolean;
    glossaryVersion?: string;
  } | null>(null);
  const [layout, setLayout] = useState<ReturnType<typeof packWordCloud> | null>(
    null,
  );
  const active =
    state?.key === key && (!state.automatic || automaticCloud) ? state : null;
  const translated = !!active?.visible && !!active.words;
  const labels = tags.map((item, index) =>
    translated
      ? translationDisplayText(active!.words![index], item.tag)
      : item.tag,
  );
  const tones = tags.map(({ tag }) => feedbackTagTone(tag));
  const mentions: Record<FeedbackTone, number> = {
    praise: 0,
    concern: 0,
    mixed: 0,
    neutral: 0,
  };
  tags.forEach(({ count }, index) => {
    mentions[tones[index]] += count;
  });
  const labelsKey = JSON.stringify(labels);
  const counts = tags.map((tag) => tag.count);
  const fontSize = (count: number) =>
    `calc(11px + ${cloudFontSize(count, counts) - 11}px * var(--cloud-scale, 1))`;
  useEffect(() => {
    currentKey.current = key;
    generation.current++;
    pending.current = false;
    return () => {
      currentKey.current = "";
    };
  }, [key]);
  useEffect(() => {
    const element = root.current,
      measurements = measure.current;
    if (!element || !measurements) return;
    let frame = 0;
    let mounted = true;
    const arrange = () => {
      if (!mounted) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const boxes = [...measurements.children].map((child, index) => {
          const bounds = child.getBoundingClientRect();
          return {
            id: `${seed}:${tags[index].tag}`,
            width: bounds.width,
            height: bounds.height,
            angle: cloudWordAngle(tags[index].tag, index),
          };
        });
        setLayout(packWordCloud(boxes, element.clientWidth));
      });
    };
    const observer = new ResizeObserver(arrange);
    observer.observe(element);
    observer.observe(measurements);
    arrange();
    void document.fonts.ready.then(arrange);
    return () => {
      mounted = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
    // The serialized inputs cover content changes without rerunning on identical tag arrays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labelsKey, sourceKey, seed, expanded]);
  async function translate(manual = true) {
    if (pending.current) {
      if (
        manual &&
        state?.key === key &&
        state.automatic &&
        !automaticRef.current
      ) {
        generation.current++;
        pending.current = false;
      } else return;
    }
    if (manual && active?.words && active.visible) {
      setState({ ...active, visible: false, automatic: false });
      return;
    }
    pending.current = true;
    const version = generation.current;
    const isCurrent = () =>
      version === generation.current &&
      currentKey.current === key &&
      (manual || automaticRef.current);
    setState({ key, busy: true, automatic: !manual });
    try {
      const glossary = await readTranslationGlossary(manual);
      if (!isCurrent()) return;
      if (active?.words && active.glossaryVersion === glossary.version) {
        // Reusing visible manual words preserves their explicit display.
        setState({
          ...active,
          visible: true,
          busy: false,
          automatic: !manual && (!active.visible || active.automatic === true),
        });
        return;
      }
      let chosen = model;
      const pairs = [
        ...new Map(
          tags.map((item) => {
            const pair = translationLanguagePair(item.tag);
            return [pair.targetLanguage, pair] as const;
          }),
        ).values(),
      ];
      if (chosen === "chrome" && !debugServiceControlled("translation")) {
        for (const pair of pairs) {
          await browserModel.check(pair, manual);
          const support = browserModel.availability(pair);
          if (!isCurrent()) return;
          if (support === "unsupported" || support === "unavailable") {
            chosen = "auto";
            break;
          }
          if (support !== "available") {
            if (
              !manual ||
              !(await browserModel.request(
                pair,
                locale,
                root.current?.closest<HTMLElement>('[role="dialog"]') ?? null,
              ))
            ) {
              if (isCurrent()) setState({ key });
              return;
            }
          }
        }
      }
      const results = await Promise.all(
        tags.map(async (item) => {
          // The shared client keeps each tag's identity; no delimiter or JSON parsing is needed.
          const result = await requestTextTranslation(
            item.tag,
            chosen,
            manual,
            { canStart: isCurrent },
          );
          if (result.glossaryVersion !== glossary.version)
            throw Error("Academic glossary changed during translation.");
          return result;
        }),
      );
      if (isCurrent())
        setState({
          key,
          words: results.map((result) => result.translation),
          providers: results.map((result) => result.provider),
          visible: true,
          automatic: !manual,
          glossaryVersion: glossary.version,
        });
    } catch {
      if (isCurrent()) {
        setState({ key, error: true });
        generation.current++;
        pending.current = false;
      }
    } finally {
      if (version === generation.current) pending.current = false;
    }
  }
  const translateRef = useRef(translate);
  useEffect(() => {
    translateRef.current = translate;
  });
  useEffect(() => {
    const element = root.current;
    if (!element || !automaticCloud) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        void translateRef.current(false);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [automaticCloud, key]);
  return (
    <div
      ref={root}
      className="relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 max-[640px]:[--cloud-scale:0.8] [&>p]:col-span-full [&>ul]:col-span-full"
      data-rmp-cloud
      data-translated={translated ? "true" : undefined}
    >
      <div className="filter-match-count flex items-center justify-between gap-2 text-meta text-muted-foreground [&_button]:inline-flex [&_button]:min-h-7.5 [&_button]:cursor-pointer [&_button]:items-center [&_button]:justify-center [&_button]:gap-1 [&_button]:rounded-[5px] [&_button]:p-[3px_5px] [&_button]:text-meta [&_button]:text-secondary-foreground [&_button]:[border:1px_solid_transparent] [&_button:disabled]:[cursor:progress] [&_button:disabled]:opacity-[0.65] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[2px] [&_button:hover]:bg-accent [&_button:hover]:text-primary">
        <span
          className={
            profile ? "text-control font-semibold text-[#145e55]" : undefined
          }
        >
          {expanded
            ? text(locale, "Bigger words · more mentions", "词越大，提及越多")
            : profile
              ? text(locale, "RMP tags", "原站标签")
              : text(locale, "Common feedback", "常见反馈")}
        </span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            void translate();
          }}
          disabled={active?.busy}
          aria-busy={!!active?.busy}
          data-rmp-cloud-translate
          data-analytics-action="rmp_cloud_translate"
          title={text(locale, "Translate tags in place", "词云统一原位翻译")}
        >
          {active?.busy ? (
            <Iconify
              iconify="lucide:loader-circle"
              size={12}
              className="[animation:ui-components-rmp-rmp-word-cloud-spin_900ms_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
            />
          ) : (
            <Iconify iconify="lucide:languages" size={12} />
          )}
          <span className="@max-[400px]/course:sr-only">
            {active?.busy
              ? text(locale, "Translating…", "翻译中…")
              : translated
                ? text(locale, "Show original", "显示原文")
                : active?.error
                  ? text(locale, "Retry translation", "重试翻译")
                  : text(locale, "Translate tags", "翻译词云")}
          </span>
        </button>
      </div>
      {translated && active?.providers ? (
        <div className="col-span-full flex flex-wrap gap-1">
          <TranslationSources providers={active.providers} locale={locale} />
        </div>
      ) : null}
      {expanded ? (
        <>
          <div
            ref={measure}
            className="pointer-events-none [visibility:hidden] absolute [inset:30px_0_auto] grid h-0 grid-cols-[minmax(0,_1fr)] [justify-items:start] overflow-hidden [&_>_span]:block [&_>_span]:w-[max-content] [&_>_span]:max-w-[min(360px,_calc(100%_-_18px))]"
            aria-hidden="true"
          >
            {tags.map((item, index) => (
              <RmpFeedbackTag
                key={item.tag}
                tag={item.tag}
                count={item.count}
                showCount={false}
                className="block text-center leading-[1.14] font-semibold whitespace-normal"
                style={{ fontSize: fontSize(item.count) }}
              >
                {labels[index]}
              </RmpFeedbackTag>
            ))}
          </div>
          <ul
            className="relative m-0 w-full overflow-clip p-0 [list-style:none] [transition:height_260ms_ease] [&_>_li]:absolute [&_>_li]:m-0 [&_>_li]:block [&_>_li]:[transform-origin:center] [&_>_li]:p-0 [&_>_li]:[transition:left_300ms_ease,_top_300ms_ease] [@media_(prefers-reduced-motion:_reduce)]:[transition:none] [@media_(prefers-reduced-motion:_reduce)]:[&_>_li]:[transition:none]"
            id={tagsId}
            style={{ height: layout?.height ?? 120 }}
            aria-label={text(
              locale,
              "Student review word cloud",
              "学生评价词云",
            )}
            aria-busy={!!active?.busy}
          >
            {tags.map((item, index) => {
              const box = layout?.words[index];
              return (
                <li
                  key={item.tag}
                  className="text-center [font-family:inherit] leading-[1.14] font-semibold wrap-anywhere whitespace-normal"
                  lang={
                    translated
                      ? translationLanguagePair(item.tag).targetLanguage
                      : undefined
                  }
                  title={`${item.tag} · ${item.count} ${text(locale, item.count === 1 ? "mention" : "mentions", "次提及")}`}
                  style={{
                    fontSize: fontSize(item.count),
                    left: box?.x,
                    top: box?.y,
                    width: box?.width,
                    visibility: box ? "visible" : "hidden",
                    transform: `translate(-50%, -50%) rotate(${box?.angle ?? 0}deg)`,
                  }}
                >
                  <RmpFeedbackTag
                    tag={item.tag}
                    count={item.count}
                    showCount={false}
                    className={
                      profile
                        ? "block border-transparent bg-transparent text-center text-[length:inherit] leading-[1.14] font-semibold whitespace-normal"
                        : "block text-center text-[length:inherit] leading-[1.14] font-semibold whitespace-normal"
                    }
                    data-cloud-word
                    data-original={item.tag}
                    lang={
                      translated
                        ? translationLanguagePair(item.tag).targetLanguage
                        : undefined
                    }
                  >
                    {labels[index]}
                    {profile && (
                      <span className="sr-only">
                        {" "}
                        · {text(locale, ...toneLabels[tones[index]])} ·{" "}
                        {item.count} {text(locale, "mentions", "次提及")}
                      </span>
                    )}
                  </RmpFeedbackTag>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <ul
          id={tagsId}
          aria-busy={!!active?.busy}
          className={
            profile
              ? "flex min-w-0 flex-wrap gap-x-3 gap-y-1 py-1 xl:grid"
              : "flex flex-wrap gap-1"
          }
          aria-label={text(locale, "Common student feedback", "学生常见反馈")}
        >
          {tags
            .map((item, index) => ({ item, index }))
            .sort((a, b) => b.item.count - a.item.count || a.index - b.index)
            .slice(0, 4)
            .map(({ item, index }) => (
              <li key={item.tag}>
                <RmpFeedbackTag
                  tag={item.tag}
                  count={item.count}
                  showCount={false}
                  className={
                    profile
                      ? "border-0 bg-transparent px-0 after:ml-1 after:font-semibold after:tabular-nums after:content-[attr(data-count)] xl:flex xl:justify-between xl:rounded-none xl:border-b xl:border-border xl:py-1.5"
                      : "after:font-semibold after:tabular-nums after:content-[attr(data-count)]"
                  }
                  aria-label={`${labels[index]} · ${text(locale, ...toneLabels[tones[index]])} · ${item.count} ${text(locale, "mentions", "次提及")}`}
                  data-cloud-word
                  data-original={item.tag}
                  title={`${item.tag} · ${item.count} ${text(locale, item.count === 1 ? "mention" : "mentions", "次提及")}`}
                  lang={
                    translated
                      ? translationLanguagePair(item.tag).targetLanguage
                      : undefined
                  }
                >
                  {labels[index]}
                </RmpFeedbackTag>
              </li>
            ))}
        </ul>
      )}
      {(!expanded || profile) && (
        <p
          className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-meta text-muted-foreground"
          data-feedback-mentions
          title={text(
            locale,
            "Mentions across the returned tags. One review can mention several tags.",
            "统计本组标签的提及次数，一条评价可以提及多个标签。",
          )}
        >
          <span>{text(locale, "Tag mentions", "标签提及")}</span>
          {(Object.keys(mentions) as FeedbackTone[])
            .filter((tone) => mentions[tone] > 0)
            .map((tone) => (
              <span
                key={tone}
                data-mention-tone={tone}
                className="whitespace-nowrap tabular-nums data-[mention-tone=concern]:text-rose-800 data-[mention-tone=mixed]:text-amber-800 data-[mention-tone=praise]:text-emerald-800"
              >
                {text(locale, ...toneLabels[tone])} {mentions[tone]}
              </span>
            ))}
        </p>
      )}
      <button
        type="button"
        aria-controls={tagsId}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="col-start-2 row-start-1 inline-flex min-h-7 items-center text-meta text-primary hover:underline"
      >
        {expanded
          ? text(locale, "Collapse word cloud", "收起词云")
          : text(locale, "Full word cloud", "完整词云")}
      </button>
      {active?.error ? (
        <p
          className="filter-match-count m-[3px_0_0] text-meta text-muted-foreground"
          role="status"
        >
          {text(
            locale,
            "Translation unavailable. Original tags are preserved.",
            "暂时无法翻译，已保留原文。",
          )}
        </p>
      ) : null}
    </div>
  );
}
