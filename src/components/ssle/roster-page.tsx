"use client";
import * as React from "react";
import { Input } from "@/components/ui/input";
import { Iconify } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import {
  type SSLECourse,
  type SSLEDataStatus,
  SSLE_OFFICIAL_ENTRY,
  SSLE_ROSTER_SOURCE,
  type SSLELifecycleInput,
  type SSLEClassRow,
  buildSSLEClassRows,
} from "@/lib/calendar/ssle-lifecycle";
import {
  SSLEEnglish,
  SSLEAction,
  SSLEIconButton,
  SSLESelect,
} from "./primitives";
import { getClassNotice, SSLECourseTable } from "./class-table";
import { calendarSession, calendarPrimary } from "./schedule-events";
import { SSLEMilestones } from "./milestones";
import { SSLECalendar } from "./month-calendar";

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

function matchesRosterQuery(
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
  const phase = getClassNotice(row, lifecycle, now).phase;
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
  const activeWindow = calendarPrimary(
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
              matchesRosterQuery(item.row, query, item.text, lifecycle, now),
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
        className="mb-4 rounded-xl border border-border bg-card p-3 sm:p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 flex flex-wrap items-center gap-x-2 text-card-title font-semibold">
            <Iconify
              icon="lucide:calendar-days"
              size={16}
              className="text-primary"
            />
            {en ? "Key dates" : "关键日期"}
            <span className="text-meta font-normal text-muted-foreground">
              {activeWindow
                ? calendarSession(activeWindow.session, en)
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
      <section
        aria-labelledby="ssle-roster-heading"
        className="rounded-xl border border-border bg-card p-2 sm:p-4"
      >
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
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
        <div className="mb-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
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
