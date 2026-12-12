"use client";
import * as React from "react";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { ssleSessionLabel } from "@/lib/calendar/ssle";
import { newYorkDate } from "@/lib/calendar/dates";
import {
  SSLE_OFFICIAL_ENTRY,
  type SSLELifecycleNotice,
  getSSLECountdown,
} from "@/lib/calendar/ssle-lifecycle";
import {
  SSLEEnglish,
  formatSurveyDate,
  formatSurveyMoment,
  SSLEAction,
  SSLEIconButton,
  surveyPhaseIcon,
} from "./primitives";

/** A second ticker belongs only here. The roster never rerenders once per second. */
export function SSLECountdownDisplay({
  notice,
  now,
  onBoundary,
  frozen = false,
  sessionLabel,
}: {
  notice: SSLELifecycleNotice;
  now: Date;
  onBoundary?: () => void;
  frozen?: boolean;
  sessionLabel?: string;
}) {
  const en = React.useContext(SSLEEnglish);
  const stamp = now.getTime();
  const [tickTime, setTickTime] = React.useState({ stamp, elapsed: 0 });
  const elapsed = tickTime.stamp === stamp ? tickTime.elapsed : 0;
  const expiredRef = React.useRef(false);
  React.useEffect(() => {
    expiredRef.current = false;
    if (frozen || notice.countdown?.precision !== "instant") return;
    const base = Date.now();
    const tick = () => {
      if (!document.hidden) setTickTime({ stamp, elapsed: Date.now() - base });
    };
    const reset = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(reset);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [stamp, notice.dismissKey, notice.countdown?.precision, frozen]);
  const countdown = notice.target
    ? getSSLECountdown(
        notice.target,
        new Date(stamp + (frozen ? 0 : elapsed)),
        {
          closingMinuteInclusive:
            notice.phase === "open" || notice.phase === "closing",
        },
      )
    : null;
  React.useEffect(() => {
    if (countdown?.expired && !expiredRef.current) {
      expiredRef.current = true;
      onBoundary?.();
    }
  }, [countdown?.expired, onBoundary]);
  if (!countdown || countdown.precision === "unknown") return null;
  const targetLabel =
    notice.phase === "before-open"
      ? en
        ? "opens"
        : "开放"
      : ["open", "closing"].includes(notice.phase)
        ? en
          ? "closes"
          : "截止"
        : en
          ? "reports"
          : "报告发布";
  const scopedLabel = sessionLabel
    ? en
      ? `${sessionLabel} opens in`
      : `${sessionLabel} 开放倒计时`
    : undefined;
  if (countdown.precision === "date")
    return (
      <span
        data-ssle-countdown
        className="inline-flex flex-wrap items-baseline gap-x-1 gap-y-0.5 leading-none tabular-nums sm:gap-1.5"
      >
        {scopedLabel && (
          <span className="text-[0.6875rem] font-semibold sm:text-meta">
            {scopedLabel}
          </span>
        )}
        <strong className="text-[1.125rem] leading-none font-semibold sm:text-card-title">
          {countdown.calendarDays === 0
            ? en
              ? "Today"
              : "今天"
            : countdown.calendarDays! < 0
              ? en
                ? "Date reached"
                : "已到日期"
              : en
                ? `${countdown.calendarDays} days`
                : `${countdown.calendarDays} 天`}
        </strong>
        {!scopedLabel && countdown.calendarDays! > 0 && (
          <span className="text-[0.6875rem] sm:text-meta">
            {en ? "until " : "后"}
            {targetLabel}
          </span>
        )}
      </span>
    );
  const pad = (n: number | null) => String(n ?? 0).padStart(2, "0");
  return (
    <span
      data-ssle-countdown
      role="timer"
      aria-label={
        en
          ? `${scopedLabel ?? targetLabel} · ${countdown.days} days ${countdown.hours} hours ${countdown.minutes} minutes`
          : `${scopedLabel ?? `距${targetLabel}`} ${countdown.days} 天 ${countdown.hours} 小时 ${countdown.minutes} 分钟`
      }
      className="inline-flex flex-wrap items-baseline gap-x-1 gap-y-0.5 leading-none tabular-nums sm:gap-1.5"
    >
      <span className="text-[0.6875rem] sm:text-meta">
        {scopedLabel ??
          (en
            ? `${targetLabel === "opens" ? "Opens" : targetLabel === "closes" ? "Closes" : "Reports"} in`
            : `距${targetLabel}`)}
      </span>
      {Boolean(countdown.days) && (
        <>
          <strong className="text-[1.125rem] leading-none font-semibold sm:text-card-title">
            {countdown.days}
          </strong>
          <span className="text-[0.6875rem] sm:text-meta">
            {en ? "d" : "天"}
          </span>
        </>
      )}
      <strong className="text-[1.125rem] leading-none font-semibold tracking-tight sm:text-card-title">
        {pad(countdown.hours)}
        <span className="opacity-80 sm:mx-0.5">:</span>
        {pad(countdown.minutes)}
        <span className="opacity-80 sm:mx-0.5">:</span>
        {pad(countdown.seconds)}
      </strong>
    </span>
  );
}

export type SSLEBannerProps = {
  notice: SSLELifecycleNotice;
  now: Date;
  frozen?: boolean;
  dismissedKey?: string | null;
  onDismiss?: (key: string) => void;
  onNavigate?: (action: SSLELifecycleNotice["action"]) => void;
  onBoundary?: () => void;
  scheduleHref?: string;
  ratingsHref?: string;
};
/** Mount once above AppShell navigation. Persist dismissal by dismissKey, never globally. */
export function SSLEGlobalBanner({
  notice,
  now,
  dismissedKey,
  frozen,
  onDismiss,
  onNavigate,
  onBoundary,
  scheduleHref = "/ssle",
  ratingsHref = "/ssle?status=updated",
}: SSLEBannerProps) {
  const en = React.useContext(SSLEEnglish);
  if (!notice.visible || dismissedKey === notice.dismissKey) return null;
  const opening = notice.phase === "open";
  const updating = notice.phase === "updated";
  const style =
    notice.phase === "closing"
      ? "bg-[#ffe5ad] text-[#482d17]"
      : updating
        ? "bg-[#d9eed7] text-[#204937]"
        : opening
          ? "bg-[#196354] text-white"
          : notice.phase === "before-open"
            ? "bg-[#424c81] text-white"
            : "bg-[#275368] text-white";
  const actionText =
    notice.action === "survey"
      ? en
        ? "Take survey"
        : "前往评价"
      : updating
        ? en
          ? "View ratings"
          : "查看新评价"
        : en
          ? "View schedule"
          : "查看日程";
  const target =
    notice.action === "survey"
      ? SSLE_OFFICIAL_ENTRY
      : updating
        ? ratingsHref
        : scheduleHref;
  const sessions = notice.sessions ?? [];
  const active = sessions.filter(
    (s) => s.phase === "open" || s.phase === "closing",
  );
  const next = sessions.find((s) => s.phase === "before-open");
  const sessionName = (name: string) =>
    ssleSessionLabel(name, en ? "en" : "zh");
  const allOpen = active.length > 1 && active.length === sessions.length;
  const nextOpening =
    active.length &&
    next &&
    (notice.phase !== "closing" ||
      next.window.opens.date < (notice.target?.date ?? ""));
  const clockNotice: SSLELifecycleNotice =
    nextOpening && next
      ? {
          ...notice,
          phase: "before-open",
          target: next.window.opens,
          countdown: getSSLECountdown(next.window.opens, now),
          dismissKey: notice.dismissKey + "/next",
        }
      : notice;
  const scope = allOpen
    ? en
      ? "All participating courses"
      : "全部参与课程"
    : active.length
      ? active.map((s) => sessionName(s.window.session)).join(en ? " & " : "、")
      : null;
  const closing = active.every((s) => s.phase === "closing");
  const title = scope
    ? en
      ? `${scope} · SSLE ${closing ? "closing soon" : "open"}`
      : `${scope} SSLE ${closing ? "即将截止" : "已开放"}`
    : next
      ? `${sessionName(next.window.session)} · ${notice.title}`
      : notice.title;
  const separateDeadlines =
    allOpen &&
    new Set(
      active.map((s) =>
        [
          s.window.closes.date,
          s.window.closes.time,
          s.window.closes.timeZoneLabel,
        ].join("/"),
      ),
    ).size > 1;
  const subline = updating
    ? en
      ? `Updated ${formatSurveyDate(newYorkDate(new Date(notice.updatedAt!)))} · ${notice.updatedCourseCount ?? 0} courses`
      : `${formatSurveyDate(newYorkDate(new Date(notice.updatedAt!)))} 更新 · ${notice.updatedCourseCount ?? 0} 门课程`
    : notice.target
      ? `${notice.phase === "before-open" ? (en ? "Opens" : "开放") : separateDeadlines ? (en ? "First deadline" : "最早截止") : ["open", "closing"].includes(notice.phase) ? (en ? "Closes" : "截止") : en ? "Official reports" : "官方报告"} ${formatSurveyMoment(notice.target, en)}`
      : notice.description;
  const action = (
    <SSLEAction
      asChild
      variant="ghost"
      className="h-auto min-h-9 shrink-0 gap-1 rounded-none px-1 text-control font-semibold text-inherit underline decoration-current/40 underline-offset-4 hover:bg-transparent hover:text-inherit hover:decoration-current max-sm:min-h-8 max-sm:text-meta max-sm:[&_svg]:size-3.5"
    >
      <a
        href={target}
        target={notice.action === "survey" ? "_blank" : undefined}
        rel={notice.action === "survey" ? "noopener noreferrer" : undefined}
        onClick={
          notice.action !== "survey" && onNavigate
            ? (e) => {
                e.preventDefault();
                onNavigate(notice.action);
              }
            : undefined
        }
      >
        {actionText}
        <Iconify
          icon={
            notice.action === "survey"
              ? "lucide:arrow-up-right"
              : "lucide:arrow-right"
          }
          size={15}
        />
      </a>
    </SSLEAction>
  );
  return (
    <aside
      data-ssle-global-banner
      data-phase={notice.phase}
      aria-label={en ? "SSLE announcement" : "SSLE 重要日程"}
      className={cn("relative px-4 py-1 sm:px-6", style)}
    >
      <div className="mx-auto grid max-w-[1416px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 sm:flex sm:gap-4">
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2 sm:flex-1 sm:gap-3">
          <Iconify
            icon={surveyPhaseIcon(notice.phase)}
            size={22}
            className="size-5 shrink-0 sm:size-[22px]"
          />
          <div className="min-w-0 py-0.5 lg:flex lg:flex-wrap lg:items-baseline lg:gap-x-3">
            <p className="m-0 text-meta leading-tight font-semibold sm:text-control">
              {title}
            </p>
            <p className="m-0 mt-0.5 text-[0.75rem] leading-tight sm:text-meta lg:mt-0 lg:border-l lg:border-current/30 lg:pl-3">
              {subline}
            </p>
          </div>
          {nextOpening ? action : null}
        </div>
        {onDismiss && (
          <SSLEIconButton
            label={en ? "Dismiss this SSLE notice" : "关闭本次 SSLE 提醒"}
            onClick={() => onDismiss(notice.dismissKey)}
            className="col-start-2 row-start-1 -mr-1 size-9! justify-self-end bg-transparent text-inherit hover:bg-current/10 sm:order-last"
          >
            <Iconify icon="lucide:x" size={16} />
          </SSLEIconButton>
        )}
        <div
          className={cn(
            "col-span-2 row-start-2 flex min-w-0 items-center justify-between gap-2",
            nextOpening
              ? "border-t border-current/20 py-1 sm:ml-auto sm:border-t-0 sm:border-l sm:pl-3"
              : "pl-7 sm:contents",
          )}
        >
          <div
            className={cn(
              "min-w-0",
              nextOpening
                ? "flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1"
                : "sm:mx-2",
            )}
          >
            {nextOpening && next ? (
              <span className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-muted-foreground sm:text-meta">
                <Iconify icon="lucide:calendar-clock" size={14} />
                {formatSurveyMoment(next.window.opens, en)}
              </span>
            ) : null}
            {updating ? (
              <span className="inline-flex items-center gap-1 text-meta font-medium sm:text-control">
                <Iconify icon="lucide:check" size={17} />
                {en ? "New ratings available" : "新评价数据已上线"}
              </span>
            ) : (
              <SSLECountdownDisplay
                sessionLabel={
                  nextOpening && next
                    ? sessionName(next.window.session)
                    : undefined
                }
                notice={clockNotice}
                frozen={frozen}
                now={now}
                onBoundary={onBoundary}
              />
            )}
          </div>
          {!nextOpening && action}
        </div>
      </div>
    </aside>
  );
}
