"use client";

/**
 * WahO! SSLE V2 — compact roster, labelled schedule, sitewide announcements.
 * Production components and public SSLE lifecycle.
 * Matches existing React 19 / Tailwind 4 / Button / Input / Iconify / PageHeader.
 * No requests, questionnaire submission, or personal eligibility assumptions.
 */
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Iconify } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";
import { ssleSessionLabel } from "@/lib/calendar/ssle";
import { newYorkDate } from "@/lib/calendar/dates";
import {
  type SSLEMoment,
  type SSLEWindow,
  type SSLECourse,
  getSSLECatalogTermCode,
  type SSLEDataStatus,
  SSLE_OFFICIAL_ENTRY,
  SSLE_ROSTER_SOURCE,
  type SSLEPublication,
  type SSLECycle,
  type SSLELifecyclePolicy,
  type SSLELifecyclePhase,
  type SSLELifecycleNotice,
  type SSLELifecycleInput,
  SSLE_DAY,
  SSLEPolicy,
  getSSLECountdown,
  getSSLECourseNotice,
  type SSLEClassRow,
  buildSSLEClassRows,
} from "@/lib/calendar/ssle-lifecycle";
export const SSLEEnglish = React.createContext(false);

// ── Small, reusable presentation primitives ───────────────────────────────────
/** Production clock: minute/phase-boundary updates, never one roster render per second.
 * Pass the same initialNow on the server and the first client render. The optional
 * controlledNow is for tests and previews; it never advances itself. */
export function useSSLEClock(
  lifecycle: SSLELifecycleInput,
  options: {
    policy?: Partial<SSLELifecyclePolicy>;
    initialNow?: Date;
    controlledNow?: Date;
  } = {},
) {
  const [current, setCurrent] = React.useState<Date | null>(
    () => options.controlledNow ?? options.initialNow ?? null,
  );
  const controlledStamp = options.controlledNow?.getTime();
  const updatedDays = SSLEPolicy(options.policy).updatedDays;
  // A primitive signature is intentional: callers may construct arrays inline.
  const boundarySignature = (lifecycle.publications ?? [])
    .flatMap((publication) => {
      const at = Date.parse(publication.publishedAt);
      return Number.isFinite(at) ? [at, at + updatedDays * SSLE_DAY] : [];
    })
    .sort((a, b) => a - b)
    .join(",");
  const publicationBoundaries = React.useMemo(
    () => (boundarySignature ? boundarySignature.split(",").map(Number) : []),
    [boundarySignature],
  );
  const refresh = React.useCallback(() => {
    if (controlledStamp === undefined) setCurrent(new Date());
  }, [controlledStamp]);
  React.useEffect(() => {
    if (controlledStamp !== undefined) return;
    let timer: number | undefined;
    const tick = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (document.hidden) return;
      const time = Date.now();
      setCurrent(new Date(time));
      const nextMinute = (Math.floor(time / 60_000) + 1) * 60_000;
      const nextBoundary =
        publicationBoundaries.find((at) => at > time) ?? nextMinute;
      timer = window.setTimeout(
        tick,
        Math.max(40, Math.min(nextMinute, nextBoundary) - time + 20),
      );
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [controlledStamp, publicationBoundaries]);
  return { now: options.controlledNow ?? current, refresh };
}

export function SSLEFormatDate(date: string, year = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "待公布";
  return `${year ? date.slice(0, 4) + "/" : ""}${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}
function SSLEMomentLabel(moment: SSLEMoment | null, en = false) {
  if (!moment) return en ? "To be announced" : "待公布";
  return `${SSLEFormatDate(moment.date)}${moment.time ? ` ${moment.time} ${moment.timeZoneLabel || "ET"}` : en ? " · time unlisted" : " · 时刻未公布"}`;
}
function SSLEAction({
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
function SSLEIconButton({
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
function SSLESelect({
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
          "h-8 max-w-full min-w-0 appearance-none rounded-md border border-border bg-card py-1 pr-8 pl-2.5 text-control text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:text-base",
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
function SSLEToneClass(phase: SSLELifecyclePhase) {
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
function SSLEPhaseIcon(phase: SSLELifecyclePhase) {
  if (phase === "updated") return "lucide:circle-check";
  if (phase === "closing") return "lucide:clock3";
  if (phase === "open") return "lucide:circle-check";
  if (phase === "before-open") return "lucide:calendar-clock";
  if (phase === "unknown") return "lucide:circle-help";
  return "lucide:calendar-days";
}
function SSLEPhaseLabel(phase: SSLELifecyclePhase, en = false) {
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
        SSLEToneClass(notice.phase),
        className,
      )}
    >
      <Iconify icon={SSLEPhaseIcon(notice.phase)} size={13} />
      {SSLEPhaseLabel(notice.phase, en)}
    </span>
  );
}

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
      ? `Updated ${SSLEFormatDate(newYorkDate(new Date(notice.updatedAt!)))} · ${notice.updatedCourseCount ?? 0} courses`
      : `${SSLEFormatDate(newYorkDate(new Date(notice.updatedAt!)))} 更新 · ${notice.updatedCourseCount ?? 0} 门课程`
    : notice.target
      ? `${notice.phase === "before-open" ? (en ? "Opens" : "开放") : ["open", "closing"].includes(notice.phase) ? (en ? "Closes" : "截止") : en ? "Official reports" : "官方报告"} ${SSLEMomentLabel(notice.target, en)}`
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
          icon={SSLEPhaseIcon(notice.phase)}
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
                {SSLEMomentLabel(window.opens, en)} –{" "}
                {SSLEMomentLabel(window.closes, en)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

/** Corner geometry contract: reserve 88px in the header; actions must sit below it.
 * Scheduled release text uses an in-flow folded flag so its date stays readable.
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
          "inline-flex max-w-full items-center gap-1.5 self-start py-1.5 pr-3 pl-5 text-meta font-semibold [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,8px_50%)]",
          palette,
          className,
        )}
      >
        <Iconify icon="lucide:calendar-days" size={13} />
        <span>{notice.compactLabel.replace(" SSLE ", " · ")}</span>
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
  const detail =
    notice.phase === "open" || notice.phase === "closing"
      ? en
        ? `${notice.openSections} / ${notice.totalSections} sections open · closes ${SSLEMomentLabel(notice.target, en)}`
        : `${notice.openSections} / ${notice.totalSections} 个班次开放 · ${SSLEMomentLabel(notice.target, en)} 截止`
      : notice.phase === "updated"
        ? en
          ? `Updated ${SSLEFormatDate(newYorkDate(new Date(notice.updatedAt!)))}`
          : `${SSLEFormatDate(newYorkDate(new Date(notice.updatedAt!)))} 已更新`
        : notice.description;
  return (
    <div
      data-ssle-course-notice
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md px-3 py-2 text-meta",
        SSLEToneClass(notice.phase),
      )}
    >
      <div className="min-w-0">
        <span className="mr-2 font-semibold">{notice.compactLabel}</span>
        <span>{detail}</span>
      </div>
      {notice.action === "survey" && (
        <SSLEAction asChild variant="ghost">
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
          className="h-7 bg-transparent px-1.5 text-inherit hover:bg-current/10 hover:text-inherit"
        >
          {en ? "Schedule" : "日程"}
          <Iconify icon="lucide:arrow-right" size={14} />
        </SSLEAction>
      )}
    </div>
  );
}

export type SSLEListQuery = {
  search: string;
  campus: string;
  status: "all" | "open" | "upcoming" | "updated" | "closed";
  page: number;
  pageSize: number;
  sort: "course" | "deadline";
};
export const SSLE_DEFAULT_QUERY: Readonly<SSLEListQuery> = {
  search: "",
  campus: "all",
  status: "all",
  page: 1,
  pageSize: 15,
  sort: "course",
};
/** Optional controlled server paging. `rows` and all counts MUST share the current query/snapshot. */
export type SSLERemoteList = {
  rows: readonly SSLEClassRow[];
  totalRows: number;
  totalCourses?: number;
  query: SSLEListQuery;
  /** Identity of the response currently held in rows/counts, even during another request. */
  termCode: string;
  responseQuery: SSLEListQuery;
  snapshotId?: string;
  onQueryChange: (query: SSLEListQuery) => void;
  campusOptions: readonly { code: string; label: string }[];
};
function SSLERowNotice(
  row: SSLEClassRow,
  lifecycle: SSLELifecycleInput,
  now: Date,
) {
  return getSSLECourseNotice(
    { ...row.course, sections: [row.section] },
    lifecycle,
    now,
  );
}
type SSLETableProps = {
  rows: readonly SSLEClassRow[];
  lifecycle: SSLELifecycleInput;
  now: Date;
  onOpenCourse?: (course: SSLECourse) => void;
  dataStatus?: SSLEDataStatus;
  onRetry?: () => void;
};
/** Responsive semantic table. Only the current page enters this component. */
export const SSLECourseTable = React.memo(function SSLECourseTable({
  rows,
  lifecycle,
  now,
  onOpenCourse,
  dataStatus = "ready",
  onRetry,
}: SSLETableProps) {
  const en = React.useContext(SSLEEnglish);
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const notices = React.useMemo(
    () =>
      new Map(
        rows.map((row) => [
          row.id,
          SSLERowNotice(
            dataStatus === "stale"
              ? { ...row, section: { ...row.section, evidence: "stale" } }
              : row,
            lifecycle,
            now,
          ),
        ]),
      ),
    [rows, lifecycle, now, dataStatus],
  );
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <table className="w-full table-fixed border-collapse text-left text-control max-lg:block">
        <caption className="sr-only">
          {en
            ? "Participating SSLE classes. Expand a class for all instructors and dates."
            : "SSLE 参与班次名单。同班次的多位教师合并显示，展开可查看全部教师和时间。"}
        </caption>
        <colgroup className="max-lg:hidden">
          <col />
          <col className="w-[13%]" />
          <col className="w-[19%]" />
          <col className="w-[18%]" />
          <col className="w-[12%]" />
          <col className="w-14" />
        </colgroup>
        <thead className="bg-muted/70 text-meta font-medium text-muted-foreground max-lg:hidden">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              {en ? "Course" : "课程"}
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              {en ? "Class" : "班次"}
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              {en ? "Instructor" : "教师"}
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              {en ? "Survey dates" : "评价日期"}
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              {en ? "Status" : "状态"}
            </th>
            <th scope="col">
              <span className="sr-only">{en ? "Details" : "详情"}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border max-lg:block">
          {dataStatus === "loading" ? (
            <tr>
              <td
                colSpan={6}
                className="p-8 text-center text-muted-foreground"
                role="status"
              >
                {en ? "Loading participating classes…" : "正在读取参与名单…"}
              </td>
            </tr>
          ) : dataStatus === "error" ? (
            <tr>
              <td colSpan={6} className="p-6">
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-center gap-3 text-control"
                >
                  <Iconify icon="lucide:cloud-off" size={20} />
                  <span>
                    {en ? "Class roster unavailable" : "参与名单暂时无法加载"}
                  </span>
                  {onRetry && (
                    <SSLEAction variant="outline" onClick={onRetry}>
                      {en ? "Retry" : "重试"}
                    </SSLEAction>
                  )}
                  <a
                    href={SSLE_ROSTER_SOURCE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-4"
                  >
                    {en ? "Official list" : "查看官方名单"}
                  </a>
                </div>
              </td>
            </tr>
          ) : !rows.length ? (
            <tr>
              <td colSpan={6} className="p-8 text-center">
                <div className="flex items-center justify-center gap-2 text-muted-foreground">
                  <Iconify icon="lucide:search-x" size={19} />
                  {en ? "No matching classes" : "没有符合条件的班次"}
                </div>
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const { course, section } = row,
                notice = notices.get(row.id)!;
              const shown = expanded === row.id;
              const detailId = `ssle-class-${encodeURIComponent(row.id)}`;
              const names = section.instructors;
              return (
                <React.Fragment key={row.id}>
                  <tr
                    data-ssle-row
                    className={cn(
                      "group relative align-middle transition-colors hover:bg-muted/40 max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto_44px] max-lg:items-center max-lg:gap-x-2 max-lg:px-3 max-lg:py-2",
                      shown && "bg-muted/50",
                    )}
                  >
                    <th
                      scope="row"
                      className="min-w-0 px-3 py-1.5 leading-5 font-normal max-lg:col-start-1 max-lg:row-start-1 max-lg:p-0"
                    >
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className="shrink-0 font-semibold text-foreground">
                          {course.subject} {course.catalogNumber}
                        </span>
                        <span className="truncate text-meta text-muted-foreground">
                          {course.campusLabel}
                        </span>
                      </span>
                      <span
                        className="block truncate text-meta text-muted-foreground"
                        data-tooltip={course.title}
                      >
                        {course.catalogMatched === false
                          ? en
                            ? "Title unavailable"
                            : "课程名称暂缺"
                          : course.title}
                      </span>
                    </th>
                    <td className="min-w-0 px-2 py-1.5 text-meta max-lg:col-span-3 max-lg:col-start-1 max-lg:row-start-2 max-lg:mt-1 max-lg:p-0">
                      <span className="font-medium tabular-nums">
                        #{section.classNumber}
                      </span>
                      <span className="ml-2 text-muted-foreground lg:ml-0 lg:block">
                        {section.component} {section.section}
                      </span>
                      <span className="ml-2 text-muted-foreground lg:hidden">
                        {names[0]}
                        {names.length > 1 ? ` +${names.length - 1}` : ""} ·{" "}
                        {section.window
                          ? en
                            ? `Closes ${SSLEFormatDate(section.window.closes.date)}`
                            : `${SSLEFormatDate(section.window.closes.date)} 截止`
                          : en
                            ? "Dates unverified"
                            : "时间待核实"}
                      </span>
                    </td>
                    <td className="min-w-0 px-2 py-1.5 text-meta max-lg:hidden">
                      <span
                        className="block truncate"
                        data-tooltip={names.join(" · ")}
                      >
                        {names[0] ||
                          (en ? "Instructor unlisted" : "教师待公布")}
                      </span>
                      {names.length > 1 && (
                        <span className="text-muted-foreground">
                          {en ? "+" : "另 "}
                          {names.length - 1}
                          {en ? " more" : " 位教师"}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-meta tabular-nums max-lg:hidden">
                      {section.window ? (
                        <>
                          <span className="block whitespace-nowrap">
                            {SSLEFormatDate(section.window.opens.date)}
                            <span className="px-1.5 text-muted-foreground">
                              —
                            </span>
                            {SSLEFormatDate(section.window.closes.date)}
                          </span>
                          <span className="block text-muted-foreground">
                            {section.window.closes.time
                              ? en
                                ? `${section.window.closes.time} ${section.window.closes.timeZoneLabel || "ET"} deadline`
                                : `${section.window.closes.time} ${section.window.closes.timeZoneLabel || "ET"} 截止`
                              : en
                                ? "Time unlisted"
                                : "具体时刻待公布"}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          {en ? "Dates unverified" : "开放时间待核实"}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 max-lg:col-start-2 max-lg:row-start-1 max-lg:p-0">
                      <SSLEStatusLabel notice={notice} />
                    </td>
                    <td className="py-1 pr-2 max-lg:col-start-3 max-lg:row-start-1 max-lg:p-0">
                      <SSLEIconButton
                        label={
                          en
                            ? `${shown ? (en ? "Collapse" : "收起") : en ? "Expand" : "展开"} ${course.subject} ${course.catalogNumber} class ${section.classNumber}`
                            : `${shown ? (en ? "Collapse" : "收起") : en ? "Expand" : "展开"} ${course.subject} ${course.catalogNumber} 班次 ${section.classNumber}`
                        }
                        aria-expanded={shown}
                        aria-controls={detailId}
                        onClick={() => setExpanded(shown ? null : row.id)}
                      >
                        <Iconify
                          icon={
                            shown ? "lucide:chevron-up" : "lucide:chevron-down"
                          }
                          size={16}
                        />
                      </SSLEIconButton>
                    </td>
                  </tr>
                  {shown && (
                    <tr className="bg-muted/40 max-lg:block">
                      <td colSpan={6} className="px-4 py-3 max-lg:block">
                        <div
                          id={detailId}
                          className="grid gap-x-6 gap-y-3 text-meta sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                        >
                          <div className="min-w-0">
                            <p className="m-0 text-control font-semibold">
                              {course.title}
                            </p>
                            <p className="m-0 mt-1 text-muted-foreground">
                              {names.join(" · ") ||
                                (en ? "Instructor unlisted" : "教师尚未公布")}
                            </p>
                            {section.rosterNotes?.map((note) => (
                              <p
                                className="m-0 mt-1 text-muted-foreground"
                                key={note}
                              >
                                {note}
                              </p>
                            ))}
                          </div>
                          <dl className="grid grid-cols-[auto_1fr] content-start gap-x-3 gap-y-1">
                            <dt className="text-muted-foreground">
                              {en ? "Opens" : "开放"}
                            </dt>
                            <dd className="m-0">
                              {SSLEMomentLabel(
                                section.window?.opens ??
                                  (section.activationDate
                                    ? {
                                        date: section.activationDate,
                                        time: null,
                                        timeZoneLabel: null,
                                      }
                                    : null),
                                en,
                              )}
                            </dd>
                            <dt className="text-muted-foreground">
                              {en ? "Closes" : "截止"}
                            </dt>
                            <dd className="m-0">
                              {SSLEMomentLabel(
                                section.window?.closes ?? null,
                                en,
                              )}
                            </dd>
                            <dt className="text-muted-foreground">
                              {en ? "Session" : "学段"}
                            </dt>
                            <dd className="m-0">
                              {section.window?.session ??
                                (en ? "Unverified" : "待核实")}
                            </dd>
                          </dl>
                          <div className="flex flex-wrap items-start gap-2">
                            {course.catalogMatched === false ? (
                              <SSLEAction asChild variant="outline">
                                <a
                                  href={`/?${new URLSearchParams({ q: `${course.subject} ${course.catalogNumber}`, term: course.termCode, campus: course.campusCode.toLowerCase() })}`}
                                >
                                  {en ? "Catalog search" : "目录搜索"}
                                  <Iconify icon="lucide:search" size={14} />
                                </a>
                              </SSLEAction>
                            ) : (
                              onOpenCourse && (
                                <SSLEAction
                                  variant="outline"
                                  onClick={() => onOpenCourse(course)}
                                >
                                  {en ? "Course details" : "课程详情"}
                                  <Iconify
                                    icon="lucide:arrow-right"
                                    size={14}
                                  />
                                </SSLEAction>
                              )
                            )}
                            <SSLEAction asChild variant="ghost">
                              <a
                                href={SSLE_ROSTER_SOURCE}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {en ? "Official record" : "官方记录"}
                                <Iconify
                                  icon="lucide:arrow-up-right"
                                  size={14}
                                />
                              </a>
                            </SSLEAction>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
});

function SSLEQueryMatches(
  row: SSLEClassRow,
  query: SSLEListQuery,
  text: string,
  lifecycle: SSLELifecycleInput,
  now: Date,
) {
  if (query.search && !text.includes(query.search.trim().toLocaleLowerCase()))
    return false;
  if (query.campus !== "all" && row.course.campusCode !== query.campus)
    return false;
  if (query.status === "all") return true;
  const phase = SSLERowNotice(row, lifecycle, now).phase;
  if (query.status === "open") return phase === "open" || phase === "closing";
  if (query.status === "upcoming") return phase === "before-open";
  if (query.status === "updated") return phase === "updated";
  return ["quiet", "awaiting-release", "release-soon", "release-day"].includes(
    phase,
  );
}

export type SSLEPageProps = {
  courses?: readonly SSLECourse[];
  lifecycle: SSLELifecycleInput;
  now: Date;
  dataStatus?: SSLEDataStatus;
  accurateAsOf?: string | null;
  remote?: SSLERemoteList;
  onRetry?: () => void;
  onOpenCourse?: (course: SSLECourse) => void;
  termControl?: React.ReactNode;
  initialQuery?: Partial<SSLEListQuery>;
  onExportCalendar?: () => void;
};
/** Production page: pass `remote` for the existing paged API, or a complete courses snapshot.
 * Banner belongs in AppShell. No API path or authentication flow is invented here. */
export function SSLEPage({
  courses = [],
  lifecycle,
  now,
  dataStatus = "ready",
  accurateAsOf,
  remote,
  onRetry,
  onOpenCourse,
  termControl,
  initialQuery,
  onExportCalendar,
}: SSLEPageProps) {
  const en = React.useContext(SSLEEnglish);
  const [localQuery, setLocalQuery] = React.useState<SSLEListQuery>({
    ...SSLE_DEFAULT_QUERY,
    ...initialQuery,
  });
  const [showCalendar, setShowCalendar] = React.useState(false);
  const [chosenId, chooseId] = React.useState("");
  const activeWindow = SSLECalPrimary(
    lifecycle.cycle,
    lifecycle.cycle.windows.find((w) => w.id === chosenId),
  );
  const [calendarDate, setCalendarDate] = React.useState<string | undefined>();
  const query = remote?.query ?? localQuery;
  const changeQuery = (patch: Partial<SSLEListQuery>) => {
    const next = { ...query, ...patch, page: patch.page ?? 1 };
    if (remote) remote.onQueryChange(next);
    else setLocalQuery(next);
  };
  const rowIndex = React.useMemo(
    () =>
      remote
        ? []
        : buildSSLEClassRows(
            courses.filter(
              (course) => course.termCode === lifecycle.cycle.termCode,
            ),
          ).map((original) => {
            const row =
              dataStatus === "stale"
                ? {
                    ...original,
                    section: {
                      ...original.section,
                      evidence: "stale" as const,
                    },
                  }
                : original;
            return {
              row,
              text: `${row.course.subject} ${row.course.catalogNumber} ${row.course.title} ${row.section.classNumber} ${row.section.instructors.join(" ")}`.toLocaleLowerCase(),
            };
          }),
    [courses, remote, lifecycle.cycle.termCode, dataStatus],
  );
  const campusOptions = React.useMemo(
    () =>
      remote?.campusOptions ?? [
        ...new Map(
          courses
            .filter((course) => course.termCode === lifecycle.cycle.termCode)
            .map((course) => [
              course.campusCode,
              { code: course.campusCode, label: course.campusLabel },
            ]),
        ).values(),
      ],
    [courses, remote?.campusOptions, lifecycle.cycle.termCode],
  );
  const filtered = React.useMemo(
    () =>
      remote
        ? []
        : rowIndex
            .filter((item) =>
              SSLEQueryMatches(item.row, query, item.text, lifecycle, now),
            )
            .map((item) => item.row)
            .sort((a, b) =>
              query.sort === "deadline"
                ? (a.section.window?.closes.date ?? "9999").localeCompare(
                    b.section.window?.closes.date ?? "9999",
                  ) || a.course.subject.localeCompare(b.course.subject)
                : `${a.course.subject} ${a.course.catalogNumber}`.localeCompare(
                    `${b.course.subject} ${b.course.catalogNumber}`,
                    "en",
                    { numeric: true },
                  ) ||
                  a.section.classNumber.localeCompare(
                    b.section.classNumber,
                    "en",
                    { numeric: true },
                  ),
            ),
    [rowIndex, query, lifecycle, now, remote],
  );
  const responseMatches =
    !remote ||
    (remote.termCode === lifecycle.cycle.termCode &&
      (
        ["search", "campus", "status", "page", "pageSize", "sort"] as const
      ).every((key) => remote.query[key] === remote.responseQuery[key]));
  const totalRows = remote?.totalRows ?? filtered.length;
  const totalCourses =
    remote?.totalCourses ??
    (remote ? null : new Set(filtered.map((row) => row.course.id)).size);
  const rawCount = remote
    ? null
    : filtered.reduce((sum, row) => sum + (row.section.rosterRowCount ?? 1), 0);
  const pages = Math.max(1, Math.ceil(totalRows / query.pageSize));
  const remoteOutOfRange = Boolean(
    remote && responseMatches && dataStatus === "ready" && query.page > pages,
  );
  const effectiveStatus: SSLEDataStatus =
    dataStatus === "error"
      ? "error"
      : !responseMatches || remoteOutOfRange
        ? "loading"
        : dataStatus;
  const page = remote ? query.page : Math.min(Math.max(1, query.page), pages);
  React.useEffect(() => {
    if (remote && remoteOutOfRange)
      remote.onQueryChange({ ...remote.query, page: pages });
  }, [remoteOutOfRange, pages, remote]);
  const rows = React.useMemo(
    () =>
      remote?.rows ??
      filtered.slice((page - 1) * query.pageSize, page * query.pageSize),
    [remote?.rows, filtered, page, query.pageSize],
  );
  const countAvailable =
    effectiveStatus !== "loading" && effectiveStatus !== "error";
  const hasFilter =
    query.search || query.campus !== "all" || query.status !== "all";
  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-ssle-workspace
      className="mx-auto w-full max-w-[1320px] px-3 py-5 sm:px-6 sm:py-6"
    >
      <PageHeader
        className="mb-3 sm:mb-4"
        title={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            SSLE
            <span className="text-control font-normal tracking-normal text-muted-foreground">
              {en
                ? "Survey of Student Learning Experience"
                : "学生学习体验调查"}
            </span>
          </span>
        }
        actions={
          <>
            {termControl ?? (
              <span className="mr-1 text-control font-medium">
                {lifecycle.cycle.termLabel}
              </span>
            )}
            <SSLEAction asChild variant="outline">
              <a
                href={SSLE_OFFICIAL_ENTRY}
                target="_blank"
                rel="noopener noreferrer"
              >
                {en ? "Take survey" : "前往评价"}
                <Iconify icon="lucide:arrow-up-right" size={15} />
              </a>
            </SSLEAction>
          </>
        }
      />
      <section
        aria-label={en ? "SSLE schedule" : "SSLE 评价日程"}
        className="mb-5 border-b border-border pb-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-control font-semibold">
            {en ? "Key dates" : "关键日期"}
            <span className="ml-2 text-meta font-normal text-muted-foreground">
              {activeWindow
                ? SSLECalSession(activeWindow.session, en)
                : lifecycle.cycle.termLabel}
              {en ? " · Eastern time" : " · 美东时间"}
            </span>
          </h2>
          <div className="flex items-center gap-1">
            {onExportCalendar && (
              <SSLEAction
                variant="ghost"
                onClick={onExportCalendar}
                disabled={lifecycle.calendarFreshness !== "current"}
                className="text-muted-foreground"
              >
                <Iconify icon="lucide:download" size={14} />
                {en ? "Export dates" : "导出日程"}
              </SSLEAction>
            )}
            <SSLEAction
              variant={showCalendar ? "secondary" : "ghost"}
              disabled={lifecycle.calendarFreshness === "unavailable"}
              aria-expanded={showCalendar}
              aria-controls="ssle-labelled-calendar"
              onClick={() => setShowCalendar((value) => !value)}
            >
              <Iconify icon="lucide:calendar-days" size={15} />
              {showCalendar
                ? en
                  ? "Hide calendar"
                  : "收起月历"
                : en
                  ? "Show calendar"
                  : "展开月历"}
              <Iconify
                icon={
                  showCalendar ? "lucide:chevron-up" : "lucide:chevron-down"
                }
                size={14}
              />
            </SSLEAction>
          </div>
        </div>
        {lifecycle.calendarFreshness !== "current" && (
          <p
            role="status"
            className="mb-2 text-meta text-[light-dark(#83591f,#e9c27c)]"
          >
            {lifecycle.calendarFreshness === "stale"
              ? en
                ? "Previous schedule · awaiting confirmation"
                : "上次日程 · 等待核实更新"
              : en
                ? "Official schedule unavailable"
                : "官方日程暂时不可用"}
          </p>
        )}
        {lifecycle.calendarFreshness !== "unavailable" && (
          <SSLEMilestones
            cycle={lifecycle.cycle}
            now={now}
            publications={lifecycle.publications}
            activeWindow={activeWindow}
            selectedDate={calendarDate}
            onSelectDate={(date) => {
              setCalendarDate(date);
              setShowCalendar(true);
            }}
          />
        )}
        {showCalendar && lifecycle.calendarFreshness !== "unavailable" && (
          <div id="ssle-labelled-calendar" className="mt-4">
            <SSLECalendar
              cycle={lifecycle.cycle}
              now={now}
              publications={lifecycle.publications}
              activeWindow={activeWindow}
              selectedDate={calendarDate}
              onSelectDate={setCalendarDate}
              onWindowChange={(w) => chooseId(w.id)}
            />
          </div>
        )}
      </section>
      <section aria-labelledby="ssle-roster-heading">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2
              id="ssle-roster-heading"
              className="m-0 text-card-title font-semibold"
            >
              {en ? "Participating classes" : "参与名单"}
            </h2>
            <p
              aria-live="polite"
              className="m-0 text-meta text-muted-foreground"
            >
              {countAvailable ? (
                <>
                  {totalRows.toLocaleString()}
                  {en ? " classes" : " 个班次"}
                  {totalCourses !== null &&
                    (en
                      ? ` · ${totalCourses.toLocaleString()} courses`
                      : ` · ${totalCourses.toLocaleString()} 门课程`)}
                  {rawCount !== null &&
                    (en
                      ? ` · ${rawCount.toLocaleString()} source rows`
                      : ` · ${rawCount.toLocaleString()} 条原始记录`)}
                  {hasFilter ? (en ? " matching filters" : "符合筛选") : ""}
                </>
              ) : en ? (
                "Checking roster"
              ) : (
                "正在核对名单"
              )}
            </p>
          </div>
          <SSLESelect
            label={en ? "Roster order" : "名单排序"}
            value={query.sort}
            onChange={(e) =>
              changeQuery({ sort: e.target.value as SSLEListQuery["sort"] })
            }
          >
            <option value="course">{en ? "Course code" : "按课号"}</option>
            <option value="deadline">{en ? "Deadline" : "按截止日期"}</option>
          </SSLESelect>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative col-span-2 min-w-0 sm:max-w-[340px] sm:flex-[1_1_240px]">
            <Iconify
              icon="lucide:search"
              size={16}
              className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label={en ? "Search participating classes" : "搜索参与名单"}
              value={query.search}
              onChange={(e) => changeQuery({ search: e.target.value })}
              placeholder={
                en ? "Course, class or instructor" : "课程、班次或教师"
              }
              className="h-8 pl-8 text-control max-sm:pl-8 pointer-coarse:min-h-11 pointer-coarse:text-base"
            />
          </div>
          <SSLESelect
            label={en ? "Filter campus" : "筛选校区"}
            className="[&>select]:w-full sm:[&>select]:w-auto"
            value={query.campus}
            onChange={(e) => changeQuery({ campus: e.target.value })}
          >
            <option value="all">{en ? "All campuses" : "全部校区"}</option>
            {campusOptions.map((campus) => (
              <option key={campus.code} value={campus.code}>
                {campus.label}
              </option>
            ))}
          </SSLESelect>
          <SSLESelect
            label={en ? "Filter SSLE status" : "筛选 SSLE 状态"}
            className="[&>select]:w-full sm:[&>select]:w-auto"
            value={query.status}
            onChange={(e) =>
              changeQuery({ status: e.target.value as SSLEListQuery["status"] })
            }
          >
            <option value="all">{en ? "All statuses" : "全部状态"}</option>
            <option value="open">{en ? "Open" : "开放中"}</option>
            <option value="upcoming">{en ? "Upcoming" : "即将开放"}</option>
            <option value="updated">
              {en ? "Ratings updated" : "评价已更新"}
            </option>
            <option value="closed">
              {en ? "Ended / awaiting reports" : "已结束 / 待发布"}
            </option>
          </SSLESelect>
          {hasFilter && (
            <SSLEAction
              variant="ghost"
              onClick={() =>
                changeQuery({ search: "", campus: "all", status: "all" })
              }
              className="justify-self-start px-2 text-muted-foreground"
            >
              {en ? "Clear filters" : "清除筛选"}
            </SSLEAction>
          )}
        </div>
        {dataStatus === "stale" && (
          <p
            role="status"
            className="mb-2 flex flex-wrap items-center gap-2 text-meta text-[light-dark(#83591f,#e9c27c)]"
          >
            <Iconify icon="lucide:clock3" size={14} />
            {en
              ? "Previous roster. Open status needs confirmation."
              : "正在显示上次名单，开放状态需要重新核实。"}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="underline underline-offset-4"
              >
                {en ? "Refresh" : "重新获取"}
              </button>
            )}
          </p>
        )}
        <SSLECourseTable
          rows={rows}
          lifecycle={lifecycle}
          now={now}
          onOpenCourse={onOpenCourse}
          dataStatus={effectiveStatus}
          onRetry={onRetry}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-meta">
          <span className="text-muted-foreground">
            {countAvailable && totalRows
              ? en
                ? `${((page - 1) * query.pageSize + 1).toLocaleString()}–${Math.min(page * query.pageSize, totalRows).toLocaleString()} / ${totalRows.toLocaleString()} classes`
                : `${((page - 1) * query.pageSize + 1).toLocaleString()}–${Math.min(page * query.pageSize, totalRows).toLocaleString()} / ${totalRows.toLocaleString()} 个班次`
              : "—"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <SSLESelect
              label={en ? "Classes per page" : "每页班次数"}
              value={query.pageSize}
              disabled={!countAvailable}
              onChange={(e) =>
                changeQuery({ pageSize: Number(e.target.value) })
              }
            >
              {[15, 25, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                  {en ? " per page" : " 条 / 页"}
                </option>
              ))}
            </SSLESelect>
            <SSLEIconButton
              label={en ? "Previous" : "上一页"}
              disabled={!countAvailable || page <= 1}
              onClick={() => changeQuery({ page: page - 1 })}
            >
              <Iconify icon="lucide:chevron-left" size={16} />
            </SSLEIconButton>
            <span className="min-w-10 text-center tabular-nums">
              {countAvailable ? `${page} / ${pages}` : "…"}
            </span>
            <SSLEIconButton
              label={en ? "Next" : "下一页"}
              disabled={!countAvailable || page >= pages}
              onClick={() => changeQuery({ page: page + 1 })}
            >
              <Iconify icon="lucide:chevron-right" size={16} />
            </SSLEIconButton>
          </div>
        </div>
        <footer className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border pt-3 text-meta text-muted-foreground">
          <span>
            {en ? "Official class roster" : "官方参与名单"}
            {accurateAsOf
              ? en
                ? ` · as of ${accurateAsOf}`
                : ` · 更新于 ${accurateAsOf}`
              : ""}
          </span>
          <a
            className="inline-flex min-h-8 items-center gap-1 hover:text-foreground pointer-coarse:min-h-11"
            href={SSLE_ROSTER_SOURCE}
            target="_blank"
            rel="noopener noreferrer"
          >
            {en ? "Official records" : "核对官方记录"}
            <Iconify icon="lucide:arrow-up-right" size={13} />
          </a>
          <p className="m-0 w-full">
            {en
              ? "Sign in to SSLE to see the surveys available to you."
              : "个人可填问卷以登录 SSLE 后显示的内容为准。"}
          </p>
        </footer>
      </section>
    </main>
  );
}

/** SSLE date rail and labelled month calendar. No network requests or global CSS. */
type SSLECalEvent = {
  id: string;
  date: string;
  kind: "opens" | "closes" | "reports" | "updated";
  label: string;
  detail: string;
  time: string | null;
  zone: string | null;
  sourceUrl: string | null;
};
type SSLECalendarProps = {
  cycle: SSLECycle;
  now: Date;
  publications?: readonly SSLEPublication[];
  activeWindow?: SSLEWindow | null;
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  onMonthChange?: (month: string) => void;
  onWindowChange?: (window: SSLEWindow) => void;
};
function SSLECalValidDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
function SSLECalToday(now: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
function SSLECalDate(date: string, year = false, en = false) {
  if (!SSLECalValidDate(date)) return en ? "Date pending" : "日期待定";
  const [y, m, d] = date.split("-");
  return en
    ? `${year ? (en ? `${y}/` : `${y}年 `) : ""}${Number(m)}/${Number(d)}`
    : `${year ? (en ? `${y}/` : `${y}年 `) : ""}${Number(m)}月${Number(d)}日`;
}
function SSLECalShortDate(date: string) {
  if (!SSLECalValidDate(date)) return "—";
  return `${date.slice(5, 7)}.${date.slice(8, 10)}`;
}
function SSLECalSession(session: string, en = false) {
  if (
    /^(?:regular academic (?:term|session)|full (?:(?:autumn|spring|summer) )?term)$/i.test(
      session.trim(),
    )
  )
    return en ? "Full term" : "全学期";
  return session.replace(
    /(\d+)[ -]week session (\d+)/i,
    en ? "$1-week session $2" : "$1 周时段 $2",
  );
}
function SSLECalWindows(cycle: SSLECycle) {
  return cycle.windows.filter(
    (window) =>
      getSSLECatalogTermCode(window.term) === cycle.termCode &&
      SSLECalValidDate(window.opens.date) &&
      SSLECalValidDate(window.closes.date) &&
      window.opens.date <= window.closes.date,
  );
}
function SSLECalPrimary(cycle: SSLECycle, preferred?: SSLEWindow | null) {
  const windows = SSLECalWindows(cycle);
  return (
    (preferred && windows.find((window) => window.id === preferred.id)) ||
    windows.find((window) =>
      /^(?:regular academic (?:term|session)|full (?:(?:autumn|spring|summer) )?term)$/i.test(
        window.session.trim(),
      ),
    ) ||
    windows[windows.length - 1] ||
    null
  );
}
function SSLECalPublication(
  cycle: SSLECycle,
  now: Date,
  publications: readonly SSLEPublication[],
) {
  return [...publications]
    .filter((publication) => {
      if (
        publication.termCode !== cycle.termCode ||
        publication.freshness !== "current" ||
        !publication.revision.trim() ||
        !publication.courseIds.length ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
          publication.publishedAt,
        )
      )
        return false;
      const time = Date.parse(publication.publishedAt);
      if (
        !Number.isFinite(time) ||
        time > now.getTime() ||
        !SSLECalValidDate(publication.publishedAt.slice(0, 10))
      )
        return false;
      try {
        return new URL(publication.sourceUrl).protocol === "https:";
      } catch {
        return false;
      }
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0];
}
function SSLECalEvents(
  cycle: SSLECycle,
  window: SSLEWindow | null,
  now: Date,
  publications: readonly SSLEPublication[] = [],
): SSLECalEvent[] {
  const en = cycle.locale === "en";
  const events: SSLECalEvent[] = [];
  if (window) {
    events.push({
      id: `${window.id}:opens`,
      date: window.opens.date,
      kind: "opens",
      label: en ? "Surveys open" : "问卷开放",
      detail: SSLECalSession(window.session, en),
      time: window.opens.time,
      zone: window.opens.timeZoneLabel,
      sourceUrl: window.sourceUrl,
    });
    events.push({
      id: `${window.id}:closes`,
      date: window.closes.date,
      kind: "closes",
      label: en ? "Surveys close" : "问卷截止",
      detail: SSLECalSession(window.session, en),
      time: window.closes.time,
      zone: window.closes.timeZoneLabel,
      sourceUrl: window.sourceUrl,
    });
  }
  if (cycle.reportsAt && SSLECalValidDate(cycle.reportsAt.date))
    events.push({
      id: `${cycle.termCode}:reports`,
      date: cycle.reportsAt.date,
      kind: "reports",
      label: en ? "Official reports" : "官方报告",
      detail: en
        ? "Reports for instructors and departments"
        : "向教师与部门提供报告",
      time: cycle.reportsAt.time,
      zone: cycle.reportsAt.timeZoneLabel,
      sourceUrl: cycle.reportsSourceUrl,
    });
  const publication = SSLECalPublication(cycle, now, publications);
  if (publication) {
    const time = new Date(publication.publishedAt);
    events.push({
      id: `${cycle.termCode}:updated:${publication.revision}`,
      date: SSLECalToday(time),
      kind: "updated",
      label: en ? "Site ratings updated" : "本站评价更新",
      detail: en
        ? `Evaluations published for ${new Set(publication.courseIds).size} courses`
        : `${new Set(publication.courseIds).size} 门课程的评价已发布`,
      time: new Intl.DateTimeFormat("en-GB", {
        timeZone: "America/New_York",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(time),
      zone: "ET",
      sourceUrl: publication.sourceUrl,
    });
  }
  return events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.time ?? "").localeCompare(b.time ?? ""),
  );
}
function SSLECalEventIcon(kind: SSLECalEvent["kind"]) {
  return kind === "opens"
    ? "lucide:message-square-text"
    : kind === "closes"
      ? "lucide:clock3"
      : kind === "reports"
        ? "lucide:file-chart-column"
        : "lucide:circle-check";
}
function SSLECalEventWord(kind: SSLECalEvent["kind"], en = false) {
  return kind === "opens"
    ? en
      ? "Open"
      : "开放"
    : kind === "closes"
      ? en
        ? "Close"
        : "截止"
      : kind === "reports"
        ? en
          ? "Report"
          : "报告"
        : en
          ? "Update"
          : "更新";
}

/** A compact three-stage date rail; each date can open the corresponding month. */
export function SSLEMilestones({
  cycle,
  now,
  publications = [],
  activeWindow,
  selectedDate,
  onSelectDate,
}: SSLECalendarProps) {
  const en = React.useContext(SSLEEnglish);
  const window = SSLECalPrimary(cycle, activeWindow);
  const today = SSLECalToday(now);
  const events = SSLECalEvents(cycle, window, now, publications);
  const stages = ["opens", "closes", "reports"] as const;
  const publication = events.find((event) => event.kind === "updated");
  return (
    <section
      aria-label={
        en
          ? `${cycle.termLabel} SSLE key dates`
          : `${cycle.termLabel} SSLE 关键日期`
      }
      className="min-w-0"
    >
      <ol className="grid grid-cols-3 divide-x divide-border">
        {stages.map((kind, index) => {
          const event = events.find((item) => item.kind === kind);
          const eventToday = event?.date === today;
          const selected = event?.date === selectedDate;
          const label =
            kind === "opens"
              ? en
                ? "Surveys open"
                : "问卷开放"
              : kind === "closes"
                ? en
                  ? "Surveys close"
                  : "问卷截止"
                : en
                  ? "Official reports"
                  : "官方报告";
          const content = (
            <>
              <span
                className={cn(
                  "mb-1 inline-flex items-center gap-1.5 text-meta",
                  kind === "opens"
                    ? "text-success"
                    : kind === "closes"
                      ? "text-primary"
                      : "text-[light-dark(#315b9d,#b2cafa)]",
                )}
              >
                <Iconify
                  icon={SSLECalEventIcon(kind)}
                  size={14}
                  className="hidden sm:block"
                />
                {label}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-1.5 text-[1.125rem] leading-7 font-semibold tracking-tight tabular-nums sm:text-[1.375rem]">
                {event
                  ? SSLECalShortDate(event.date)
                  : en
                    ? "Pending"
                    : "待公布"}
                {eventToday && (
                  <span className="text-meta font-medium tracking-normal text-primary">
                    {en ? "Today" : "今天"}
                  </span>
                )}
              </span>
              <span className="mt-0.5 text-meta leading-5 text-muted-foreground">
                {event?.time
                  ? `${event.time} ${event.zone || "ET"}`
                  : event
                    ? en
                      ? "Time unlisted"
                      : "时间未公布"
                    : ""}
              </span>
            </>
          );
          return (
            <li
              key={kind}
              className={cn(
                "min-w-0",
                index === 0
                  ? "pr-2 sm:pr-5"
                  : index === 2
                    ? "pl-2 sm:pl-5"
                    : "px-2 sm:px-5",
              )}
            >
              {event && onSelectDate ? (
                <button
                  type="button"
                  aria-label={
                    en
                      ? `${label}, ${SSLECalDate(event.date, true, en)}${event.time ? ` ${event.time} ${event.zone || "ET"}` : ""}, view in calendar`
                      : `${label}，${SSLECalDate(event.date, true, en)}${event.time ? ` ${event.time} ${event.zone || "ET"}` : ""}，在月历中查看`
                  }
                  aria-pressed={selected}
                  onClick={() => onSelectDate(event.date)}
                  className={cn(
                    "flex min-h-[72px] w-full flex-col items-start rounded-md text-left hover:bg-muted/60",
                    selected && "bg-muted/60",
                  )}
                >
                  {content}
                </button>
              ) : (
                <div className="flex min-h-[72px] flex-col items-start">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {publication && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-2.5 text-meta">
          <span className="inline-flex items-center gap-1 text-[light-dark(#315221,#c6ecaa)]">
            <Iconify icon="lucide:circle-check" size={14} />
            {en ? "Site ratings updated" : "本站评价已更新"}
          </span>
          <span className="text-muted-foreground">
            {SSLECalDate(publication.date, false, en)} · {publication.detail}
          </span>
        </div>
      )}
    </section>
  );
}

/** Full-width readable month grid, with text labels and a continuous response-window band. */
export function SSLECalendar({
  cycle,
  now,
  publications = [],
  activeWindow,
  selectedDate,
  onSelectDate,
  onMonthChange,
  onWindowChange,
}: SSLECalendarProps) {
  const en = React.useContext(SSLEEnglish);
  const today = SSLECalToday(now);
  const primary = SSLECalPrimary(cycle, activeWindow);
  const [windowId, setWindowId] = React.useState(primary?.id ?? "");
  const windows = SSLECalWindows(cycle);
  const chosenWindow =
    activeWindow ?? windows.find((window) => window.id === windowId) ?? primary;
  const events = SSLECalEvents(cycle, chosenWindow, now, publications);
  const initialDate =
    selectedDate && SSLECalValidDate(selectedDate)
      ? selectedDate
      : (events.find((event) => event.date >= today)?.date ?? today);
  const [month, setMonth] = React.useState(initialDate.slice(0, 7));
  const [previousSelection, setPreviousSelection] =
    React.useState(selectedDate);
  if (previousSelection !== selectedDate) {
    setPreviousSelection(selectedDate);
    if (selectedDate && SSLECalValidDate(selectedDate))
      setMonth(selectedDate.slice(0, 7));
  }
  const [localSelected, setLocalSelected] = React.useState(initialDate);
  const selected =
    selectedDate && SSLECalValidDate(selectedDate)
      ? selectedDate
      : localSelected;
  const detailsId = React.useId();
  const [year, monthNumber] = month.split("-").map(Number);
  const offset =
    (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const selectedEvents = events.filter((event) => event.date === selected);
  const selectedInWindow = Boolean(
    chosenWindow &&
    selected >= chosenWindow.opens.date &&
    selected <= chosenWindow.closes.date,
  );
  function chooseDate(date: string) {
    setLocalSelected(date);
    onSelectDate?.(date);
  }
  function moveMonth(next: string) {
    setMonth(next);
    onMonthChange?.(next);
  }
  function shiftMonth(delta: number) {
    moveMonth(
      new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
        .toISOString()
        .slice(0, 7),
    );
  }
  function chooseWindow(id: string) {
    const window = windows.find((item) => item.id === id);
    setWindowId(id);
    if (window) {
      onWindowChange?.(window);
      chooseDate(window.opens.date);
      moveMonth(window.opens.date.slice(0, 7));
    }
  }
  return (
    <section
      data-ssle-calendar
      aria-label={
        en ? `${cycle.termLabel} SSLE calendar` : `${cycle.termLabel} SSLE 月历`
      }
      className="min-w-0 border-y border-border bg-card py-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-card-title">
            {year}
            {en ? " / " : "年 "}
            {monthNumber}
            {en ? "" : "月"}
          </h3>
          {windows.length > 1 && (
            <label className="min-w-0">
              <span className="sr-only">
                {en ? "Survey session" : "月历中的 SSLE 开放时段"}
              </span>
              <select
                aria-label={en ? "Survey session" : "月历中的 SSLE 开放时段"}
                value={chosenWindow?.id ?? ""}
                onChange={(event) => chooseWindow(event.target.value)}
                className="min-h-8 max-w-full rounded-md border border-border bg-card px-2 text-meta text-foreground pointer-coarse:min-h-11"
              >
                {windows.map((window) => (
                  <option key={window.id} value={window.id}>
                    {SSLECalSession(window.session, en)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={en ? "Previous month" : "上个月"}
            onClick={() => shiftMonth(-1)}
            className="pointer-coarse:size-11"
          >
            <Iconify icon="lucide:chevron-left" size={17} />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              moveMonth(today.slice(0, 7));
              chooseDate(today);
            }}
            className="px-2 text-meta pointer-coarse:min-h-11"
          >
            {en ? "Today" : "今天"}
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={en ? "Next month" : "下个月"}
            onClick={() => shiftMonth(1)}
            className="pointer-coarse:size-11"
          >
            <Iconify icon="lucide:chevron-right" size={17} />
          </Button>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-meta text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-5 bg-success-soft ring-1 ring-success/20 ring-inset"
          />
          {en ? "Survey window" : "填答时段"}
        </span>
        <span>
          {chosenWindow
            ? `${SSLECalDate(chosenWindow.opens.date, false, en)} — ${SSLECalDate(chosenWindow.closes.date, false, en)}`
            : en
              ? "Eastern time"
              : "美东时间"}
        </span>
      </div>
      <div className="grid grid-cols-7 text-center text-meta text-muted-foreground">
        {[
          en ? "Mon" : "周一",
          en ? "Tue" : "周二",
          en ? "Wed" : "周三",
          en ? "Thu" : "周四",
          en ? "Fri" : "周五",
          en ? "Sat" : "周六",
          en ? "Sun" : "周日",
        ].map((day) => (
          <div key={day} className="border-b border-border py-2">
            {day}
          </div>
        ))}
      </div>
      <div
        className="grid grid-cols-7"
        role="group"
        aria-label={
          en
            ? `Dates for ${year}/${monthNumber}`
            : `${year}年${monthNumber}月日期`
        }
      >
        {Array.from({ length: cells }, (_, index) => {
          const day = index - offset + 1;
          if (day < 1 || day > daysInMonth)
            return (
              <div
                key={`blank-${index}`}
                aria-hidden="true"
                className="min-h-[58px] border-b border-border/60 bg-muted/25 sm:min-h-[68px]"
              />
            );
          const date = `${month}-${String(day).padStart(2, "0")}`;
          const inWindow = Boolean(
            chosenWindow &&
            date >= chosenWindow.opens.date &&
            date <= chosenWindow.closes.date,
          );
          const dayEvents = events.filter((event) => event.date === date);
          const dateSelected = selected === date;
          return (
            <button
              type="button"
              key={date}
              aria-label={`${SSLECalDate(date, true, en)}${date === today ? (en ? ", today" : "，今天") : ""}${inWindow ? (en ? ", survey window" : "，SSLE 填答时段") : ""}${dayEvents.map((event) => `，${event.label}${event.time ? ` ${event.time} ${event.zone || "ET"}` : ""}`).join("")}`}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={dateSelected}
              aria-describedby={dateSelected ? detailsId : undefined}
              onClick={() => chooseDate(date)}
              className={cn(
                "relative flex min-h-[58px] min-w-0 flex-col items-center gap-1 border-b border-border/60 px-0.5 py-1.5 text-control tabular-nums transition-colors hover:bg-muted sm:min-h-[68px] sm:px-1 sm:py-2",
                inWindow && "bg-success-soft hover:bg-success-soft",
                dateSelected && "z-[1] ring-2 ring-primary ring-inset",
              )}
            >
              <span
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-meta",
                  date === today &&
                    "bg-foreground font-semibold text-background",
                )}
              >
                {day}
              </span>
              {dayEvents.length > 0 && (
                <span className="flex max-w-full flex-wrap justify-center gap-0.5">
                  {[...new Set(dayEvents.map((event) => event.kind))].map(
                    (kind) => (
                      <span
                        key={kind}
                        className={cn(
                          "inline-flex max-w-full items-center justify-center rounded-sm px-1 text-meta leading-[18px] font-medium",
                          kind === "opens" &&
                            "bg-[light-dark(#d5f2e7,#21483b)] text-[light-dark(#08654d,#b9eed5)]",
                          kind === "closes" &&
                            "bg-[light-dark(#f9dce3,#4f2530)] text-[light-dark(#a51838,#ffb0c1)]",
                          kind === "reports" &&
                            "bg-[light-dark(#dfe9ff,#273c5b)] text-[light-dark(#315b9d,#b2cafa)]",
                          kind === "updated" &&
                            "bg-[light-dark(#dff4cd,#284329)] text-[light-dark(#315221,#c6ecaa)]",
                        )}
                      >
                        {SSLECalEventWord(kind, en)}
                      </span>
                    ),
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div
        id={detailsId}
        aria-live="polite"
        className="mt-3 grid min-w-0 gap-x-4 gap-y-2 border-l-2 border-primary pl-3 sm:grid-cols-[112px_minmax(0,1fr)]"
      >
        <p className="text-control font-medium tabular-nums">
          {SSLECalDate(selected, false, en)}
        </p>
        <div className="min-w-0 space-y-2">
          {selectedEvents.length ? (
            selectedEvents.map((event) => (
              <div
                key={event.id}
                className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-control font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <Iconify icon={SSLECalEventIcon(event.kind)} size={15} />
                      {event.label}
                    </span>
                    {event.time ? (
                      <span className="text-meta font-normal text-muted-foreground">
                        {event.time} {event.zone || "ET"}
                      </span>
                    ) : (
                      <span className="text-meta font-normal text-muted-foreground">
                        {en ? "Time unlisted" : "具体时间未公布"}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-meta text-muted-foreground">
                    {event.detail}
                  </p>
                </div>
                {event.sourceUrl?.startsWith("https://") && (
                  <a
                    href={event.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-8 items-center gap-1 text-meta text-primary hover:underline pointer-coarse:min-h-11"
                  >
                    {event.kind === "updated"
                      ? en
                        ? "View update"
                        : "查看更新"
                      : en
                        ? "Official schedule"
                        : "官方日程"}
                    <Iconify icon="lucide:arrow-up-right" size={14} />
                  </a>
                )}
              </div>
            ))
          ) : (
            <p className="text-control text-muted-foreground">
              {selectedInWindow
                ? en
                  ? `${chosenWindow ? SSLECalSession(chosenWindow.session, en) : en ? "Selected session" : "当前时段"} survey window`
                  : `${chosenWindow ? SSLECalSession(chosenWindow.session, en) : en ? "Selected session" : "当前时段"} SSLE 填答期间`
                : en
                  ? "No SSLE events on this date"
                  : "当天没有 SSLE 日程"}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
