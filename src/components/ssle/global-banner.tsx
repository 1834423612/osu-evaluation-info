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
  SSLEStatusLabel,
} from "./primitives";

/** A second ticker belongs only here. The roster never rerenders once per second. */
export function SSLECountdownDisplay({
  notice,
  now,
  onBoundary,
  frozen = false,
}: {
  notice: SSLELifecycleNotice;
  now: Date;
  onBoundary?: () => void;
  frozen?: boolean;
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
  if (countdown.precision === "date")
    return (
      <span
        data-ssle-countdown
        className="inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums"
      >
        <strong className="text-section-title font-semibold">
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
        {countdown.calendarDays! > 0 && (
          <span className="text-meta">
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
          ? `${countdown.days} days ${countdown.hours} hours ${countdown.minutes} minutes until survey ${targetLabel}`
          : `距${targetLabel} ${countdown.days} 天 ${countdown.hours} 小时 ${countdown.minutes} 分钟`
      }
      className="inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums"
    >
      <span className="text-meta">
        {en
          ? `${targetLabel === "opens" ? "Opens" : targetLabel === "closes" ? "Closes" : "Reports"} in`
          : `距${targetLabel}`}
      </span>
      {Boolean(countdown.days) && (
        <>
          <strong className="text-section-title font-semibold">
            {countdown.days}
          </strong>
          <span className="text-meta">{en ? "d" : "天"}</span>
        </>
      )}
      <strong className="text-section-title font-semibold tracking-tight">
        {pad(countdown.hours)}
        <span className="mx-0.5 opacity-80">:</span>
        {pad(countdown.minutes)}
        <span className="mx-0.5 opacity-80">:</span>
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
      ? "bg-[light-dark(#ffdc65,#f4c852)] text-[#382b10]"
      : updating
        ? "bg-[light-dark(#bcf18e,#a5db7b)] text-[#233c19]"
        : opening
          ? "bg-[light-dark(#087b68,#146d5e)] text-[#ffffff]"
          : notice.phase === "before-open"
            ? "bg-[light-dark(#2b5bdf,#315bc7)] text-[#ffffff]"
            : "bg-[light-dark(#155b91,#174e7a)] text-[#ffffff]";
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
  const subline = updating
    ? en
      ? `Updated ${formatSurveyDate(newYorkDate(new Date(notice.updatedAt!)))} · ${notice.updatedCourseCount ?? 0} courses`
      : `${formatSurveyDate(newYorkDate(new Date(notice.updatedAt!)))} 更新 · ${notice.updatedCourseCount ?? 0} 门课程`
    : notice.target
      ? `${notice.phase === "before-open" ? (en ? "Opens" : "开放") : ["open", "closing"].includes(notice.phase) ? (en ? "Closes" : "截止") : en ? "Official reports" : "官方报告"} ${formatSurveyMoment(notice.target, en)}`
      : notice.description;
  return (
    <aside
      data-ssle-global-banner
      data-phase={notice.phase}
      aria-label={en ? "SSLE announcement" : "SSLE 重要日程"}
      className={cn("relative px-3 py-2.5 sm:px-6", style)}
    >
      <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:flex sm:gap-4">
        <Iconify
          icon={surveyPhaseIcon(notice.phase)}
          size={22}
          className="hidden shrink-0 sm:block"
        />
        <div className="min-w-0 flex-1">
          <p className="m-0 text-control leading-snug font-semibold">
            {notice.title}
          </p>
          <p className="m-0 mt-0.5 text-meta opacity-90">{subline}</p>
        </div>
        {onDismiss && (
          <SSLEIconButton
            label={en ? "Dismiss this SSLE notice" : "关闭本次 SSLE 提醒"}
            onClick={() => onDismiss(notice.dismissKey)}
            className="col-start-2 row-start-1 bg-transparent text-inherit hover:bg-current/10 sm:order-last"
          >
            <Iconify icon="lucide:x" size={16} />
          </SSLEIconButton>
        )}
        <div className="col-span-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:contents">
          <div className="sm:mx-2">
            {updating ? (
              <span className="inline-flex items-center gap-1.5 text-control font-medium">
                <Iconify icon="lucide:check" size={17} />
                {en ? "New ratings available" : "新评价数据已上线"}
              </span>
            ) : (
              <SSLECountdownDisplay
                notice={notice}
                frozen={frozen}
                now={now}
                onBoundary={onBoundary}
              />
            )}
          </div>
          <SSLEAction
            asChild
            variant="ghost"
            className="h-8 shrink-0 border border-current/25 bg-current/0 px-3 text-inherit hover:bg-current/10 hover:text-inherit"
          >
            <a
              href={target}
              target={notice.action === "survey" ? "_blank" : undefined}
              rel={
                notice.action === "survey" ? "noopener noreferrer" : undefined
              }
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
        </div>
      </div>
      {notice.sessions && (
        <ul className="mx-auto mt-2 grid max-w-[1320px] gap-1.5 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
          {notice.sessions.map(({ window, phase }) => (
            <li
              key={window.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-current/20 px-3 py-1.5 text-meta"
            >
              <strong>
                {ssleSessionLabel(window.session, en ? "en" : "zh")}
              </strong>
              <SSLEStatusLabel notice={{ ...notice, phase }} />
              <span className="sm:ml-auto">
                {formatSurveyMoment(window.opens, en)} –{" "}
                {formatSurveyMoment(window.closes, en)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
