"use client";
import * as React from "react";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { newYorkDate } from "@/lib/calendar/dates";
import {
  type SSLECourse,
  SSLE_OFFICIAL_ENTRY,
  type SSLELifecycleNotice,
  type SSLELifecycleInput,
  getSSLECourseNotice,
} from "@/lib/calendar/ssle-lifecycle";
import {
  SSLEEnglish,
  formatSurveyDate,
  formatSurveyMoment,
  SSLEAction,
  surveyToneClass,
} from "./primitives";

/** Corner geometry contract: reserve 88px in the header; actions must sit below it.
 * Report dates use a horizontal flag along the upper right edge.
 * No ribbon/space is rendered for quiet, unknown or expired updates. */
export function SSLECourseRibbon({
  notice,
  className,
}: {
  notice: SSLELifecycleNotice;
  className?: string;
}) {
  const en = React.useContext(SSLEEnglish);
  if (!notice.visible || notice.phase === "quiet" || notice.phase === "unknown")
    return null;
  const scheduled = [
    "awaiting-release",
    "release-soon",
    "release-day",
  ].includes(notice.phase);
  const palette =
    notice.phase === "closing"
      ? "bg-[light-dark(#ffdb62,#efc552)] text-[#3c2a0d]"
      : notice.phase === "updated"
        ? "bg-[light-dark(#b6e981,#a1cd79)] text-[#29401c]"
        : notice.phase === "open"
          ? "bg-[light-dark(#137965,#217c69)] text-white"
          : "bg-[light-dark(#2f5dab,#2d5086)] text-white";
  if (scheduled)
    return (
      <span
        data-ssle-ribbon
        data-ribbon-shape="flag"
        className={cn(
          "pointer-events-none absolute top-0 right-0 z-[1] inline-flex items-center gap-1 rounded-tr-[inherit] py-0.5 pr-2.5 pl-3.5 text-[0.6875rem] leading-tight font-semibold whitespace-nowrap [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,5px_50%)] sm:text-xs",
          palette,
          className,
        )}
      >
        <Iconify icon="lucide:calendar-days" size={13} />
        <span>{notice.compactLabel}</span>
      </span>
    );
  const label =
    notice.phase === "updated"
      ? notice.compactLabel.replace(" SSLE ", " · ")
      : notice.phase === "before-open"
        ? en
          ? "SSLE SOON"
          : "SSLE 即将开放"
        : notice.phase === "closing"
          ? en
            ? "SSLE CLOSING"
            : "SSLE 即将截止"
          : "SSLE OPEN";
  return (
    <span
      data-ssle-ribbon
      data-ribbon-shape="corner"
      aria-label={notice.compactLabel}
      className={cn(
        "pointer-events-none absolute top-0 right-0 z-[1] size-[88px] overflow-hidden rounded-tr-[inherit]",
        className,
      )}
    >
      <span
        className={cn(
          "absolute top-[24px] -right-[34px] flex h-[23px] w-[144px] rotate-45 items-center justify-center text-[11px] font-semibold tracking-[0.015em]",
          palette,
        )}
      >
        {label}
      </span>
    </span>
  );
}

/** A thin in-flow notice for the existing course drawer; never wraps the whole tab in a card. */
export function SSLECourseNoticeStrip({
  course,
  lifecycle,
  now,
  onSchedule,
}: {
  course: SSLECourse;
  lifecycle: SSLELifecycleInput;
  now: Date;
  onSchedule?: () => void;
}) {
  const en = React.useContext(SSLEEnglish);
  const notice = getSSLECourseNotice(course, lifecycle, now);
  if (!notice.visible) return null;
  const active = notice.phase === "open" || notice.phase === "closing";
  const detail = active
    ? en
      ? `Survey open for ${notice.openSections} / ${notice.totalSections} ${notice.totalSections === 1 ? "section" : "sections"}`
      : `${notice.openSections} / ${notice.totalSections} 个班次问卷开放`
    : notice.phase === "updated"
      ? en
        ? `Updated ${formatSurveyDate(newYorkDate(new Date(notice.updatedAt!)))}`
        : `${formatSurveyDate(newYorkDate(new Date(notice.updatedAt!)))} 已更新`
      : notice.description;
  return (
    <div
      data-ssle-course-notice
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-l-[3px] border-current px-3 py-1.5 text-meta",
        surveyToneClass(notice.phase),
      )}
    >
      <div className="flex min-w-0 flex-auto flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <strong className="font-semibold">
            {notice.phase === "open" ? "SSLE" : notice.compactLabel}
          </strong>
          <span className="tabular-nums">{detail}</span>
        </div>
        {active && (
          <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
            <Iconify icon="lucide:clock" size={14} />
            {en
              ? `Closes ${formatSurveyMoment(notice.target, en)}`
              : `${formatSurveyMoment(notice.target, en)} 截止`}
          </span>
        )}
      </div>
      {(notice.action === "survey" || onSchedule) && (
        <div className="-mx-1.5 flex items-center gap-2">
          {notice.action === "survey" && (
            <SSLEAction
              asChild
              variant="ghost"
              className="bg-transparent px-1.5 font-semibold text-inherit underline underline-offset-4 hover:bg-current/10 hover:text-inherit"
            >
              <a
                href={SSLE_OFFICIAL_ENTRY}
                target="_blank"
                rel="noopener noreferrer"
              >
                {en ? "Take survey" : "前往评价"}
              </a>
            </SSLEAction>
          )}
          {onSchedule && (
            <SSLEAction
              variant="ghost"
              onClick={onSchedule}
              className="bg-transparent px-1.5 text-inherit hover:bg-current/10 hover:text-inherit"
            >
              {en ? "Schedule" : "日程"}
              <Iconify icon="lucide:arrow-right" size={14} />
            </SSLEAction>
          )}
        </div>
      )}
    </div>
  );
}
