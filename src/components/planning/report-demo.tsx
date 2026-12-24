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
  type ReportKind,
} from "@/lib/planning/export-steps";
import { ReportPreview } from "./report-preview";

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
      <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-2 text-card-title font-semibold">
          <span className="text-muted-foreground">
            {t("Export", "导出演示")}
          </span>
          <span className="border-l border-border pl-2">
            {reportNames[kind]}
          </span>
        </h3>
        {formats.length > 1 ? (
          <div
            role="group"
            aria-label={t("PDF layout", "PDF 版式")}
            className="inline-flex shrink-0 rounded-md bg-muted p-0.5 text-meta"
          >
            {formats.map((name) => (
              <button
                type="button"
                key={name}
                data-demo-format={name}
                className="min-h-8 cursor-pointer rounded px-2 text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-xs"
                aria-pressed={format === name}
                onClick={() => {
                  if (format !== name) {
                    show(0);
                    setFormat(name);
                  }
                }}
              >
                {name}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-meta text-muted-foreground">
            {kind === "student" ? "Plan your Path" : "Track Progress"}
          </span>
        )}
      </div>
      <ReportPreview
        chapter={line.chapters[index]}
        kind={kind}
        format={format}
        position={position}
        still={still}
      />
      <div
        className="mt-3 flex min-h-[5.25rem] items-start gap-2.5"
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
              <p className="mt-1 text-control text-pretty text-muted-foreground">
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
