"use client";
import { useMemo, useState } from "react";
import { makeTimeline } from "@/lib/planning/export-timeline";
import { usePlayback, ChapterFill } from "./report-playback";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

import {
  exportSteps,
  exportFormats,
  reportNames,
  type ExportFormat,
  type ReportKind,
} from "@/lib/planning/export-steps";
import { ReportPreview } from "./report-preview";

function AuditFormats({
  locale,
  formats,
  selected,
  onSelect,
}: {
  locale: Locale;
  formats: ExportFormat[];
  selected: ExportFormat;
  onSelect: (format: ExportFormat) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const info = {
    Expanded: {
      label: t("Rules & options", "要求与备选课"),
      note: t(
        "Check Include all constraints. Add Standard for declaration status.",
        "推荐勾选 Include all constraints。核对专业申报可再加同视图的 Standard。",
      ),
    },
    Standard: {
      label: t("Programs", "专业申报"),
      note: t(
        "Check declarations, exceptions and graduation clearance, if available.",
        "可核对申报状态，勾选成绩、例外及毕业审核详情（如有）。",
      ),
    },
    Compact: {
      label: t("Progress", "进度速览"),
      note: t(
        "A shorter course summary without the graduation clearance option.",
        "精简显示课程进度，无法勾选毕业审核详情。",
      ),
    },
  };
  return (
    <div className="@container mb-2 sm:mb-3">
      <div
        role="group"
        aria-label={t("Audit format", "审核报告格式")}
        className="flex rounded-lg bg-muted p-1 text-meta"
      >
        {formats.map((name) => {
          const isRecommended = name === "Expanded";
          return (
            <button
              type="button"
              key={name}
              data-demo-format={name}
              aria-pressed={selected === name}
              onClick={() => onSelect(name)}
              className="group flex min-h-12 flex-auto cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-muted-foreground hover:bg-card/60 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-card aria-pressed:shadow-xs @min-[22rem]:flex-1"
            >
              <span className="inline-flex items-center gap-0.5 font-semibold text-foreground group-aria-pressed:text-primary @min-[22rem]:gap-1 @min-[22rem]:text-control">
                {isRecommended && (
                  <Iconify
                    iconify="lucide:star"
                    size={14}
                    className="shrink-0 text-amber-800 [&_path]:fill-amber-300"
                  />
                )}
                {name}
                {isRecommended && (
                  <span className="sr-only">
                    {t(", recommended", "，推荐")}
                  </span>
                )}
              </span>
              <span>{info[name].label}</span>
            </button>
          );
        })}
      </div>
      <p
        data-format-note
        role="status"
        className="mt-2 text-meta text-pretty text-muted-foreground"
      >
        {info[selected].note}
      </p>
    </div>
  );
}

export function ReportDemo({
  kind,
  locale,
}: {
  kind: ReportKind;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const formats = exportFormats(kind);
  const [format, setFormat] = useState(formats[0]);
  const steps = useMemo(
    () => exportSteps(kind, locale, format),
    [kind, locale, format],
  );
  const line = useMemo(() => makeTimeline(steps), [steps]);
  const {
    position,
    playing,
    still,
    rate,
    setRate,
    index,
    seconds,
    ended,
    show,
    toggle,
    segment,
  } = usePlayback(line);
  const last = steps.length - 1;
  const timestamp = (s: number) =>
    Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  const buttonTitle = playing
    ? t("Pause", "暂停")
    : ended
      ? t("Replay", "重播")
      : still && index === 0
        ? t("Play", "播放")
        : t("Resume", "继续");
  return (
    <section
      data-export-demo={kind}
      data-floating-obstacle
      data-step={index + 1}
      data-playing={playing}
      aria-label={t("Export walkthrough", "导出演示")}
      className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-4"
    >
      <div className="mb-2 flex min-h-6 flex-wrap items-center justify-between gap-2 sm:mb-3 sm:min-h-8">
        <h3 className="flex min-w-0 items-center gap-2 text-card-title font-semibold">
          <span className="text-muted-foreground">
            {t("Export", "导出演示")}
          </span>
          <span className="border-l border-border pl-2">
            {reportNames[kind]}
          </span>
        </h3>
        {formats.length <= 1 && (
          <span className="text-meta text-muted-foreground">
            {kind === "student" ? "Plan your Path" : "Track Progress"}
          </span>
        )}
      </div>
      {formats.length > 1 && (
        <AuditFormats
          locale={locale}
          formats={formats}
          selected={format}
          onSelect={(name) => {
            if (format !== name) {
              show(0);
              setFormat(name);
            }
          }}
        />
      )}
      <ReportPreview
        chapter={line.chapters[index]}
        kind={kind}
        format={format}
        position={position}
        still={still}
      />
      <div
        className="mt-2 flex min-h-[5.25rem] items-start gap-2 sm:mt-3 sm:gap-2.5"
        aria-live={playing ? "off" : "polite"}
        aria-atomic
      >
        <span className="mt-0.5 shrink-0 rounded-md bg-accent px-2 py-0.5 text-meta font-semibold text-primary tabular-nums">
          {index + 1} / {steps.length}
        </span>
        <div className="grid min-w-0">
          {/* Reserve the tallest caption so controls never move while playing. */}
          {steps.map((item, i) => (
            <div
              key={item.frame}
              className="col-start-1 row-start-1 min-w-0"
              aria-hidden={index !== i}
              style={{ visibility: i === index ? "visible" : "hidden" }}
            >
              <h4 className="text-card-title font-semibold">{item.title}</h4>
              <p className="mt-1 text-meta text-pretty text-muted-foreground sm:text-control">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-1 border-t border-border pt-1 @max-[28rem]:pr-10 @min-[26rem]:gap-x-2.5 @min-[26rem]:pt-2">
        <Button
          size="sm"
          variant="secondary"
          data-demo-toggle
          className="w-20 bg-[#242033] px-1 text-white hover:bg-[#393451] @min-[26rem]:w-24"
          onClick={toggle}
        >
          <Iconify
            iconify={
              playing
                ? "lucide:pause"
                : ended
                  ? "lucide:rotate-ccw"
                  : "lucide:play"
            }
            size={16}
          />
          {buttonTitle}
        </Button>
        <span
          aria-hidden="true"
          className="mx-1 mr-auto text-meta text-muted-foreground tabular-nums @max-[23rem]:hidden"
        >
          {timestamp(seconds)}
          <span className="hidden @min-[29rem]:inline">
            {" "}
            / {timestamp(Math.floor(line.duration / 1000))}
          </span>
        </span>
        <div
          className="order-first flex min-w-0 basis-full @min-[38rem]:order-none @min-[38rem]:flex-1"
          role="group"
          title={t("Click a step or drag to seek", "点击选步，拖动定位")}
          aria-label={t("Steps", "演示步骤")}
        >
          {steps.map((item, i) => (
            <button
              key={item.frame}
              type="button"
              data-demo-step={i + 1}
              aria-current={i === index ? "step" : undefined}
              {...segment(i)}
              title={item.title}
              aria-label={
                t("Step " + (i + 1) + ", ", "第 " + (i + 1) + " 步，") +
                item.title
              }
              style={{
                flexGrow: line.chapters[i].end - line.chapters[i].start,
              }}
              className="group flex h-9 min-w-0 basis-0 cursor-pointer touch-pan-y items-center px-0.5"
            >
              <ChapterFill
                position={position}
                active={i === index}
                chapter={line.chapters[i]}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          data-demo-speed
          className="h-10 w-12 cursor-pointer rounded-md px-1 text-meta font-semibold tabular-nums hover:bg-muted @max-[23rem]:ml-auto @max-[23rem]:w-9"
          title={t("Playback speed", "播放速度")}
          aria-label={t("Playback speed, ", "播放速度，") + rate + "×"}
          onClick={() =>
            setRate(rate === 1 ? 1.5 : rate === 1.5 ? 2 : rate === 2 ? 0.75 : 1)
          }
        >
          {rate}×
        </button>
        <Button
          size="icon-sm"
          variant="ghost"
          className="size-10"
          aria-label={t("Previous step", "上一步")}
          data-demo-prev
          disabled={!index}
          onClick={() => show(index - 1)}
        >
          <Iconify iconify="lucide:chevron-left" />
        </Button>
        <Button
          size="icon-sm"
          variant="outline"
          className="size-10"
          aria-label={t("Next step", "下一步")}
          data-demo-next
          disabled={index === last}
          onClick={() => show(index + 1)}
        >
          <Iconify iconify="lucide:chevron-right" />
        </Button>
      </div>
    </section>
  );
}
