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
          <span className="text-[0.8125rem] font-semibold sm:text-meta">
            {scopedLabel}
          </span>
        )}
        <strong className="text-[1.0625rem] leading-none font-semibold sm:text-card-title">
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
          <span className="text-[0.8125rem] sm:text-meta">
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
      <span className="text-[0.8125rem] sm:text-meta">
        {scopedLabel ??
          (en
            ? `${targetLabel === "opens" ? "Opens" : targetLabel === "closes" ? "Closes" : "Reports"} in`
            : `距${targetLabel}`)}
      </span>
      {Boolean(countdown.days) && (
        <>
          <strong className="text-[1.0625rem] leading-none font-semibold sm:text-card-title">
            {countdown.days}
          </strong>
          <span className="text-[0.8125rem] sm:text-meta">
            {en ? "d" : "天"}
          </span>
        </>
      )}
      <strong className="text-[1.0625rem] leading-none font-semibold tracking-tight sm:text-card-title">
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
function PublicationConfetti({ revision }: { revision: string }) {
  const layer = React.useRef<HTMLSpanElement>(null);
  React.useEffect(() => {
    const root = layer.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    // Defer until mount settles, including Strict Mode and restored dismissals.
    let active = true;
    const key = "ssle:celebrated";
    const celebrate = () => {
      if (!active) return;
      try {
        if (localStorage.getItem(key) === revision) return;
        localStorage.setItem(key, revision);
      } catch {
        return;
      }
      const colors = ["#b42342", "#197568", "#ee9113", "#5761ab"];
      const distance = root.clientHeight + 20;
      for (let i = 0; i < 32; i++) {
        const piece = document.createElement("i");
        piece.className = "absolute -top-3 h-2.5 w-1.5";
        piece.style.backgroundColor = colors[i % colors.length];
        piece.style.left = ((i + Math.random()) * 100) / 32 + "%";
        root.appendChild(piece);
        const fall = piece.animate(
          [
            { transform: "translate(0, 0) rotate(0deg)" },
            {
              transform: `translate(${Math.random() * 80 - 40}px, ${distance}px) rotate(540deg)`,
            },
          ],
          {
            duration: 900 + Math.random() * 600,
            delay: Math.random() * 400,
            easing: "ease-in",
          },
        );
        fall.onfinish = () => piece.remove();
      }
    };
    const frame = requestAnimationFrame(() => {
      // Serialize the read and write across tabs. Skip the decoration on
      // browsers without Web Locks or where storage access is blocked.
      void navigator.locks?.request(key, celebrate).catch(() => {});
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      root.replaceChildren();
    };
  }, [revision]);
  return (
    <span
      ref={layer}
      aria-hidden="true"
      data-ssle-confetti
      className="pointer-events-none absolute inset-0 overflow-hidden"
    />
  );
}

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
    notice.phase === "delayed"
      ? "bg-[#ffe2be] text-[#572e12]"
      : notice.phase === "closing"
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
  const release = notice.phase === "release-day";
  const pending = notice.phase === "delayed" || notice.phase === "syncing";
  const simple = release || updating || pending;
  const detail =
    release && notice.target
      ? (en ? "Today · " : "今天 · ") + formatSurveyMoment(notice.target, en)
      : subline;
  const action = (
    <SSLEAction
      asChild
      variant="ghost"
      className="h-9 min-h-9 shrink-0 gap-1 rounded-lg border border-current/25 bg-current/5 px-2.5 text-meta font-semibold text-inherit hover:bg-current/10 hover:text-inherit max-sm:px-2 max-sm:text-[0.8125rem] max-sm:[&_svg]:size-3.5"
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
        {simple ? (
          <>
            <span className="sm:hidden" aria-hidden>
              {updating ? (en ? "Ratings" : "新评价") : en ? "Dates" : "日程"}
            </span>
            <span className="max-sm:sr-only">{actionText}</span>
          </>
        ) : (
          actionText
        )}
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
      className={cn("relative px-3 py-2 sm:px-6", style)}
    >
      <div
        className={cn(
          "mx-auto grid max-w-[1416px] items-center gap-x-2 gap-y-1.5 md:flex md:gap-4",
          simple && !pending
            ? "grid-cols-[minmax(0,1fr)_auto_auto]"
            : "grid-cols-[minmax(0,1fr)_auto]",
        )}
      >
        <div
          className={cn(
            "col-start-1 row-start-1 flex min-w-0 items-center gap-2.5 md:flex-1",
            pending && "max-md:row-span-2 max-md:row-start-1",
          )}
        >
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-full bg-current/10",
              pending ? "max-md:hidden" : "max-[360px]:hidden",
            )}
          >
            {notice.phase === "delayed" ? (
              <span
                aria-hidden
                className="size-3.5 rounded-full bg-orange-600"
              />
            ) : (
              <Iconify icon={surveyPhaseIcon(notice.phase)} size={18} />
            )}
          </span>
          <div className="min-w-0 lg:flex lg:flex-wrap lg:items-baseline lg:gap-x-3">
            <p className="m-0 text-control leading-snug font-semibold text-balance">
              {notice.phase === "delayed" && (
                <span
                  aria-hidden
                  className="mr-1.5 inline-block size-2.5 rounded-full bg-orange-600 md:hidden"
                />
              )}
              {title}
            </p>
            <p className="m-0 mt-0.5 text-[0.8125rem] leading-snug text-pretty tabular-nums lg:mt-0 lg:border-l lg:border-current/30 lg:pl-3">
              {detail}
            </p>
          </div>
        </div>
        {!simple && (
          <div className="col-start-1 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] min-[361px]:pl-[42px] md:max-w-[44%] md:pl-0">
            {nextOpening && next ? (
              <span className="inline-flex flex-wrap items-center gap-1 font-medium">
                <Iconify icon="lucide:calendar-clock" size={14} />
                {formatSurveyMoment(next.window.opens, en)}
              </span>
            ) : null}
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
          </div>
        )}
        <div
          className={cn(
            "col-start-2 flex justify-end",
            simple && !pending ? "row-start-1" : "row-start-2",
            pending && "max-md:self-end",
          )}
        >
          {action}
        </div>
        {onDismiss && (
          <SSLEIconButton
            label={en ? "Dismiss this SSLE notice" : "关闭本次 SSLE 提醒"}
            onClick={() => onDismiss(notice.dismissKey)}
            className={cn(
              "row-start-1 -mr-1 size-9! justify-self-end rounded-full bg-transparent text-inherit hover:bg-current/10",
              simple && !pending ? "col-start-3" : "col-start-2",
              pending && "max-md:self-start",
            )}
          >
            <Iconify icon="lucide:x" size={17} />
          </SSLEIconButton>
        )}
      </div>
      {updating && !frozen && notice.publicationRevision && (
        <PublicationConfetti revision={notice.dismissKey} />
      )}
    </aside>
  );
}
