"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import {
  type SSLEMoment,
  type SSLELifecyclePhase,
  type SSLELifecycleNotice,
} from "@/lib/calendar/ssle-lifecycle";

export const SSLEEnglish = React.createContext(false);

export function formatSurveyDate(date: string, year = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "待公布";
  return `${year ? date.slice(0, 4) + "/" : ""}${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}
export function formatSurveyMoment(moment: SSLEMoment | null, en = false) {
  if (!moment) return en ? "To be announced" : "待公布";
  return `${formatSurveyDate(moment.date)}${moment.time ? ` ${moment.time} ${moment.timeZoneLabel || "ET"}` : en ? " · time unlisted" : " · 时刻未公布"}`;
}
export function SSLEAction({
  className,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      size="sm"
      {...props}
      className={cn(
        "h-8 min-h-8 px-3 text-control max-sm:h-9 max-sm:text-control pointer-coarse:min-h-11",
        (props.variant ?? "default") === "default" &&
          "text-[light-dark(#ffffff,#25191e)]",
        className,
      )}
    />
  );
}
export function SSLEIconButton({
  label,
  children,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      {...props}
      className={cn("size-8 shrink-0 pointer-coarse:size-11", className)}
    >
      {children}
    </Button>
  );
}
export function SSLESelect({
  label,
  className,
  children,
  ...props
}: React.ComponentProps<"select"> & { label: string }) {
  return (
    <label
      className={cn("relative inline-flex min-w-0 items-center", className)}
    >
      <span className="sr-only">{label}</span>
      <select
        {...props}
        className={cn(
          "min-h-10 max-w-full min-w-0 cursor-pointer appearance-none rounded-none border-0 border-b border-muted-foreground/60 bg-transparent py-1 pr-7 pl-1 text-control font-semibold text-foreground hover:border-primary hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:text-base",
          props.disabled && "opacity-50",
        )}
      >
        {children}
      </select>
      <Iconify
        icon="lucide:chevron-down"
        size={14}
        className="pointer-events-none absolute right-2"
      />
    </label>
  );
}
export function surveyToneClass(phase: SSLELifecyclePhase) {
  if (phase === "updated")
    return "bg-[light-dark(#dff4cd,#284329)] text-[light-dark(#315221,#c6ecaa)]";
  if (phase === "closing")
    return "bg-[light-dark(#fff0c0,#40351c)] text-[light-dark(#735114,#f9d77b)]";
  if (phase === "open")
    return "bg-[light-dark(#e1f3ed,#1c3831)] text-[light-dark(#12604d,#9ddac5)]";
  if (
    ["before-open", "release-soon", "release-day", "awaiting-release"].includes(
      phase,
    )
  )
    return "bg-[light-dark(#edf2ff,#22334d)] text-[light-dark(#2c5298,#b3ccfa)]";
  return "bg-muted text-muted-foreground";
}
export function surveyPhaseIcon(phase: SSLELifecyclePhase) {
  if (phase === "updated") return "lucide:circle-check";
  if (phase === "closing") return "lucide:clock3";
  if (phase === "open") return "lucide:circle-check";
  if (phase === "before-open") return "lucide:calendar-clock";
  if (phase === "unknown") return "lucide:circle-help";
  return "lucide:calendar-days";
}
function surveyPhaseLabel(phase: SSLELifecyclePhase, en = false) {
  return {
    "before-open": en ? "Upcoming" : "即将开放",
    open: en ? "Open" : "开放中",
    closing: en ? "Closing soon" : "即将截止",
    "awaiting-release": en ? "Awaiting reports" : "等待发布",
    "release-soon": en ? "Reports soon" : "即将发布",
    "release-day": en ? "Report day" : "官方发布日",
    updated: en ? "Updated" : "评价已更新",
    quiet: en ? "Ended" : "已结束",
    unknown: en ? "Unverified" : "时间待核实",
  }[phase];
}
/** Quiet labels inside tables; vivid backgrounds are reserved for global announcements. */
export function SSLEStatusLabel({
  notice,
  className,
}: {
  notice: SSLELifecycleNotice;
  className?: string;
}) {
  const en = React.useContext(SSLEEnglish);
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-meta font-medium whitespace-nowrap",
        surveyToneClass(notice.phase),
        className,
      )}
    >
      <Iconify icon={surveyPhaseIcon(notice.phase)} size={13} />
      {surveyPhaseLabel(notice.phase, en)}
    </span>
  );
}
