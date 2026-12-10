"use client";

import { useSyncExternalStore } from "react";
import { debugTools } from "@/lib/debug/client";
import { newYorkDate, newYorkTime } from "@/lib/calendar/dates";
import {
  getSSLEMomentInstant,
  SSLE_DAY,
  type SSLECycle,
  type SSLEMoment,
} from "@/lib/calendar/ssle-lifecycle";
import { ssleSessionLabel } from "@/lib/calendar/ssle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Preview = {
  stamp: number;
  preset?: string;
  term?: string;
  course?: string;
};
const key = "ssle:dev-preview";
let current: Preview | null = null;
let restored = false;
const listeners = new Set<() => void>();
function readPreview() {
  if (!restored) {
    restored = true;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (
        saved &&
        Number.isFinite(new Date(saved.stamp).getTime()) &&
        typeof saved.stamp === "number"
      )
        current = saved;
    } catch {}
  }
  return current;
}
function setPreview(value: Preview | null) {
  current = value;
  restored = true;
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {}
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const debugAuthorized = () =>
  debugTools.getSnapshot().authorized &&
  debugTools.getSnapshot().expiresAt > Date.now();
export function usePreviewClock() {
  const authorized = useSyncExternalStore(
    debugTools.subscribe,
    debugAuthorized,
    () => false,
  );
  const enabled = process.env.NODE_ENV === "development" || authorized;
  const value = useSyncExternalStore(subscribe, readPreview, () => null);
  return { enabled, preview: enabled ? value : null, setPreview };
}

export function SSLEPreviewControls({
  cycle,
  courseId,
  now,
  preview,
  en,
}: {
  cycle: SSLECycle;
  courseId?: string;
  now: Date;
  preview: Preview | null;
  en: boolean;
}) {
  const presets: { label: string; value: Preview }[] = [];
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
    <details
      className="mx-auto w-full max-w-[1320px] px-3 pt-3 text-control sm:px-6"
      data-ssle-preview
    >
      <summary className="w-fit cursor-pointer font-medium">
        {en ? "Developer tools · SSLE preview" : "开发工具 · SSLE 状态预览"}
      </summary>
      <div className="mt-2 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3">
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
    </details>
  );
}
