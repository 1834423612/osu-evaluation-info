"use client";
import * as React from "react";
import { ssleSessionLabel } from "@/lib/calendar/ssle";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import {
  type SSLECourse,
  type SSLEDataStatus,
  SSLE_ROSTER_SOURCE,
  type SSLELifecycleInput,
  getSSLECourseNotice,
  type SSLEClassRow,
} from "@/lib/calendar/ssle-lifecycle";
import {
  SSLEEnglish,
  formatSurveyDate,
  formatSurveyMoment,
  SSLEAction,
  SSLEIconButton,
  SSLEStatusLabel,
} from "./primitives";

export function getClassNotice(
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
          getClassNotice(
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
    <div className="overflow-hidden border-y border-border">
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
        <thead className="bg-[#2d2639] text-meta font-medium text-[#fffaf2] max-lg:hidden">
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
                    onClick={() => setExpanded(shown ? null : row.id)}
                    className={cn(
                      "group relative cursor-pointer align-middle transition-colors focus-within:bg-card hover:bg-card max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto_36px] max-lg:items-center max-lg:gap-x-1 max-lg:px-1 max-lg:py-2.5",
                      shown &&
                        "bg-[#fff1ca] focus-within:bg-[#fff1ca] hover:bg-[#fff1ca] dark:bg-[#39303c] dark:focus-within:bg-[#39303c] dark:hover:bg-[#39303c]",
                    )}
                  >
                    <th
                      scope="row"
                      className="min-w-0 px-3 py-2.5 leading-snug font-normal max-lg:col-start-1 max-lg:row-start-1 max-lg:p-0"
                    >
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <span className="min-w-0 font-mono font-bold wrap-anywhere text-primary">
                          {course.subject} {course.catalogNumber}
                        </span>
                        <span className="truncate text-meta text-muted-foreground">
                          {course.campusLabel}
                        </span>
                      </span>
                      <span
                        className="block truncate text-control font-medium text-foreground"
                        data-tooltip={course.title}
                      >
                        {course.catalogMatched === false
                          ? en
                            ? "Title unavailable"
                            : "课程名称暂缺"
                          : course.title}
                      </span>
                    </th>
                    <td className="min-w-0 px-2 py-1 text-meta max-lg:col-span-3 max-lg:col-start-1 max-lg:row-start-2 max-lg:mt-0.5 max-lg:flex max-lg:flex-wrap max-lg:items-baseline max-lg:gap-x-2 max-lg:p-0">
                      <span className="font-medium tabular-nums">
                        #{section.classNumber}
                      </span>
                      <span className="text-muted-foreground lg:block">
                        {section.component} {section.section}
                      </span>
                      {names[0] && (
                        <span className="min-w-0 wrap-anywhere text-muted-foreground lg:hidden">
                          {names[0]}
                          {names.length > 1 ? ` +${names.length - 1}` : ""}
                        </span>
                      )}
                      <span className="whitespace-nowrap text-muted-foreground tabular-nums lg:hidden">
                        {section.window
                          ? en
                            ? `Closes ${formatSurveyDate(section.window.closes.date)}`
                            : `${formatSurveyDate(section.window.closes.date)} 截止`
                          : en
                            ? "Dates unverified"
                            : "时间待核实"}
                      </span>
                    </td>
                    <td className="min-w-0 px-2 py-1 text-meta max-lg:hidden">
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
                    <td className="px-2 py-1 text-meta tabular-nums max-lg:hidden">
                      {section.window ? (
                        <>
                          <span className="block whitespace-nowrap">
                            {formatSurveyDate(section.window.opens.date)}
                            <span className="px-1.5 text-muted-foreground">
                              —
                            </span>
                            {formatSurveyDate(section.window.closes.date)}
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
                    <td className="px-2 py-1 max-lg:col-start-2 max-lg:row-start-1 max-lg:p-0">
                      <SSLEStatusLabel notice={notice} />
                    </td>
                    <td className="py-1 pr-2 max-lg:col-start-3 max-lg:row-start-1 max-lg:p-0">
                      <SSLEIconButton
                        className="size-9 pointer-coarse:size-9"
                        label={
                          en
                            ? `${shown ? "Collapse" : "Expand"} ${course.subject} ${course.catalogNumber} class ${section.classNumber}`
                            : `${shown ? "收起" : "展开"} ${course.subject} ${course.catalogNumber} 班次 ${section.classNumber}`
                        }
                        aria-expanded={shown}
                        aria-controls={detailId}
                        onClick={(event) => {
                          event.stopPropagation();
                          setExpanded(shown ? null : row.id);
                        }}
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
                    <tr className="bg-card max-lg:block">
                      <td colSpan={6} className="py-1 max-lg:block">
                        <div
                          id={detailId}
                          className="grid min-w-0 gap-x-5 gap-y-2 border-l-[3px] border-primary p-3 text-meta sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                        >
                          <div className="min-w-0">
                            <p className="m-0 text-control font-semibold">
                              {course.title}
                            </p>
                            <p className="m-0 mt-1 flex items-baseline gap-1.5 text-muted-foreground">
                              <Iconify
                                icon="lucide:users"
                                size={14}
                                className="shrink-0 self-center"
                              />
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
                              {formatSurveyMoment(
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
                              {formatSurveyMoment(
                                section.window?.closes ?? null,
                                en,
                              )}
                            </dd>
                            <dt className="text-muted-foreground">
                              {en ? "Session" : "学段"}
                            </dt>
                            <dd className="m-0">
                              {section.window
                                ? ssleSessionLabel(
                                    section.window.session,
                                    en ? "en" : "zh",
                                  )
                                : en
                                  ? "Unverified"
                                  : "待核实"}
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
