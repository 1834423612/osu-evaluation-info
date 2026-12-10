"use client";

import { useState } from "react";
import {
  SSLEDirectoryProvider,
  useSSLEDirectory,
  useSSLESchedule,
} from "@/components/ssle/provider";
import { usePreviewClock } from "@/components/ssle/use-preview-clock";
import { ssleTermLabel } from "@/lib/calendar/ssle";
import { newYorkDate, newYorkTime } from "@/lib/calendar/dates";
import {
  getSSLEMomentInstant,
  SSLE_DAY,
  type SSLEMoment,
} from "@/lib/calendar/ssle-lifecycle";
import { ssleSessionLabel } from "@/lib/calendar/ssle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SSLEPreviewSection() {
  const { enabled, preview } = usePreviewClock();
  const { locale } = useSSLESchedule();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState<string>();
  if (!enabled) return null;
  return (
    <details
      data-ssle-preview
      className="rounded-lg border border-border bg-muted/40 px-3 py-2"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold text-foreground">
        {locale === "en" ? "SSLE preview" : "SSLE 状态预览"}
        {preview && " · " + newYorkDate(new Date(preview.stamp))}
      </summary>
      {open && (
        <SSLEDirectoryProvider term={term}>
          <PreviewFields onTerm={setTerm} />
        </SSLEDirectoryProvider>
      )}
    </details>
  );
}
function PreviewFields({ onTerm }: { onTerm: (term: string) => void }) {
  const { now, terms, term, courses, lifecycle } = useSSLEDirectory()!;
  const { locale, preview, setPreview } = useSSLESchedule();
  const en = locale === "en",
    cycle = lifecycle.cycle;
  const courseId = courses.find((c) =>
    c.sections.some((s) => s.evidence === "verified"),
  )?.id;
  if (!now) return null;
  const presets: { label: string; value: NonNullable<typeof preview> }[] = [];
  function add(
    label: string,
    moment: SSLEMoment,
    offset: number,
    published = false,
  ) {
    const stamp =
      (getSSLEMomentInstant(moment) ??
        Date.parse(newYorkTime(moment.date, 720))) + offset;
    presets.push({
      label,
      value: {
        stamp,
        preset: cycle.termCode + "/" + presets.length,
        ...(published ? { term: cycle.termCode, course: courseId } : {}),
      },
    });
  }
  for (const window of cycle.windows) {
    const session = ssleSessionLabel(window.session, en ? "en" : "zh");
    add(
      session + (en ? " · Before opening" : " · 即将开放"),
      window.opens,
      -SSLE_DAY,
    );
    add(
      session + (en ? " · Open" : " · 开放中"),
      window.opens,
      window.opens.time ? 60000 : SSLE_DAY,
    );
    add(
      session + (en ? " · Closing" : " · 即将截止"),
      window.closes,
      -SSLE_DAY,
    );
  }
  if (cycle.reportsAt) {
    const lastClose = [...cycle.windows].sort((a, b) =>
      b.closes.date.localeCompare(a.closes.date),
    )[0]?.closes;
    if (
      lastClose &&
      Date.parse(cycle.reportsAt.date) - Date.parse(lastClose.date) >
        4 * SSLE_DAY
    )
      add(en ? "Awaiting reports" : "等待报告", lastClose, SSLE_DAY);
    add(en ? "Reports soon" : "报告即将发布", cycle.reportsAt, -SSLE_DAY);
    add(en ? "Report day" : "报告发布日", cycle.reportsAt, 0);
    if (courseId)
      add(
        en
          ? "Ratings updated (one sample course)"
          : "评价已更新（模拟一门课程）",
        cycle.reportsAt,
        SSLE_DAY,
        true,
      );
    add(en ? "After the cycle" : "本轮结束", cycle.reportsAt, 15 * SSLE_DAY);
  }
  const index = presets.findIndex(
    ({ value }) =>
      value.preset === preview?.preset && value.stamp === preview?.stamp,
  );
  return (
    <div className="mt-2 grid gap-2 text-meta text-foreground">
      <label className="grid gap-1">
        {en ? "Survey term" : "调查学期"}
        <select
          className="h-8 rounded-md border border-border bg-background px-2"
          value={term}
          onChange={(e) => onTerm(e.target.value)}
        >
          {terms.map((t) => (
            <option key={t} value={t}>
              {ssleTermLabel(t, locale)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        {en ? "Preview phase" : "预览阶段"}
        <select
          className="h-9 max-w-full rounded-md border border-border bg-background px-2"
          value={index < 0 ? (preview ? "date" : "live") : String(index)}
          onChange={(event) =>
            setPreview(presets[Number(event.target.value)]?.value ?? null)
          }
        >
          <option value="live">{en ? "Live time" : "真实时间"}</option>
          {preview && index < 0 && (
            <option value="date">{en ? "Custom date" : "自选日期"}</option>
          )}
          {presets.map(({ label }, i) => (
            <option key={label} value={i}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        {en ? "Date (noon Eastern)" : "自选日期（美东中午）"}
        <Input
          type="date"
          value={newYorkDate(now)}
          onChange={(event) => {
            const date = event.target.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(date))
              setPreview({ stamp: Date.parse(newYorkTime(date, 720)) });
          }}
        />
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!preview}
        onClick={() => setPreview(null)}
      >
        {en ? "Restore live time" : "恢复真实时间"}
      </Button>
    </div>
  );
}
