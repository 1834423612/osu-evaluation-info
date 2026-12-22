import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type {
  Timetable,
  TimetableCourse,
  TimetableSection,
} from "@/lib/calendar/timetable";
import {
  courseInk,
  clockTime,
  timeSlot,
  weekdayNames,
  type Week,
  type Block,
} from "@/lib/timetable/week";
import { newYorkDate } from "@/lib/calendar/dates";

type View = { table: Timetable; week: Week; locale: Locale; busyOnly: boolean };
function meetingPlace(
  m: TimetableSection,
  t: (a: string, b: string) => string,
) {
  return m.online ? t("Online", "线上") : m.location;
}
function tagColor([, color, backgroundColor]: string[]) {
  return { color, backgroundColor };
}
function courseTitle(table: Timetable, m: TimetableSection) {
  return table.courses.find((c) => c.code === m.code && c.campus === m.campus)
    ?.title;
}

export function WeeklySchedule(props: View) {
  const { table, week, locale, busyOnly } = props;
  const t = (a: string, b: string) => text(locale, a, b);
  const [detail, inspect] = useState<Block | null>(null);
  const today = newYorkDate(),
    names = weekdayNames(locale);
  const [list, setList] = useState(false);
  const blocks = week.meetings;
  const getLabel = (m: Block) => m.code || t("Busy", "忙碌");
  const min = week.start,
    end = week.end;
  const scale = (end - min > 780 ? 60 : 76) / 60;
  const rows = (end - min) / 60;
  const dayList = week.dates.slice(0, week.days);
  const onlyOnline = table.unscheduled.length > 0 && !table.meetings.length;
  const height = (end - min) * scale;
  const options = [
    { value: false, label: t("Week", "周表"), icon: "lucide:calendar-days" },
    { value: true, label: t("List", "按天"), icon: "lucide:list" },
  ];
  return (
    <section
      aria-label={t("Weekly schedule", "每周课表")}
      className="min-w-0 self-start overflow-hidden rounded-2xl border border-border bg-white shadow-[0_2px_6px_#40332507]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border px-3 py-2 sm:px-4">
        <div
          className="flex flex-wrap items-baseline gap-x-1.5 text-meta text-muted-foreground"
          aria-live="polite"
        >
          <strong className="text-control font-semibold text-foreground">
            {blocks.length}{" "}
            {busyOnly
              ? t("blocks", "段时间")
              : t(blocks.length === 1 ? "meeting" : "meetings", "次课")}
          </strong>
          <span className="max-[460px]:hidden">
            · {t("Eastern time", "美东时间")}
          </span>
          <span className="min-[461px]:hidden">· {t("ET", "美东")}</span>
        </div>
        <div
          role="group"
          aria-label={t("Layout", "显示方式")}
          className="flex rounded-lg bg-[#f4f1ec] p-0.5"
        >
          {options.map(({ value, label, icon }) => (
            <Button
              key={label}
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={list === value}
              onClick={() => setList(value)}
              className="h-8 gap-1 rounded-md px-2 text-meta text-muted-foreground aria-pressed:bg-white aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              <Iconify
                iconify={icon}
                size={15}
                className="max-[390px]:hidden"
              />
              {label}
            </Button>
          ))}
        </div>
      </div>
      {!blocks.length ? (
        <div className="mx-auto grid max-w-md justify-items-center gap-2 px-4 py-12 text-center">
          <Iconify
            iconify={
              onlyOnline ? "lucide:laptop-minimal" : "lucide:calendar-days"
            }
            size={35}
            className="text-teal-700"
          />
          <h2 className="font-semibold">
            {t("No timed classes this week", "本周没有定时课程")}
          </h2>
          <p className="text-control text-muted-foreground">
            {onlyOnline
              ? t(
                  "See online and unassigned sections in the course list.",
                  "线上和时间待定的班次已单独列出。",
                )
              : t(
                  "Check the next week or the term roster.",
                  "可切换其他周或查看学期课程。",
                )}
          </p>
        </div>
      ) : list ? (
        <div data-week-list className="grid divide-y divide-border">
          {dayList.map((d, day) => {
            const entries = blocks.filter((m) => m.day === day);
            return (
              <section
                key={d}
                className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-1 px-3 py-3 sm:grid-cols-[5rem_minmax(0,1fr)] sm:px-5"
              >
                <h3 className="grid content-start text-meta text-muted-foreground">
                  {names[day]}{" "}
                  <span className="text-card-title font-semibold text-foreground tabular-nums">
                    {+d.slice(-2)}
                  </span>
                </h3>
                <div className="grid min-w-0 gap-1.5">
                  {entries.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-left hover:brightness-95"
                      onClick={() => inspect(m)}
                      style={tagColor(courseInk(table, m.code, m.campus))}
                    >
                      <span className="text-meta font-semibold tabular-nums">
                        {timeSlot(m)}
                      </span>
                      <span className="text-control font-semibold">
                        {getLabel(m)}
                      </span>
                      <span className="min-w-0 text-meta wrap-anywhere">
                        {[courseTitle(table, m), meetingPlace(m, t)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </button>
                  ))}
                  {!entries.length && (
                    <span className="self-center text-meta text-muted-foreground">
                      {week.closed[day]
                        ? t("No classes · OSU", "学校停课")
                        : t("Free", "空闲")}
                    </span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="relative">
          <div
            data-week-grid
            className="grid min-w-0 grid-cols-[2.35rem_minmax(0,1fr)] overflow-x-auto overscroll-x-contain pb-3 sm:grid-cols-[3.5rem_minmax(0,1fr)]"
            style={{
              gridTemplateColumns:
                "clamp(35px,5vw,56px) repeat(" +
                week.days +
                ",minmax(" +
                (week.days === 7 ? 58 : 47) +
                "px,1fr))",
            }}
          >
            <div className="sticky left-0 z-10 grid border-b border-slate-200 bg-white text-center text-meta text-slate-500">
              <Iconify iconify="lucide:clock3" size={16} className="m-auto" />
            </div>
            {dayList.map((date, d) => (
              <div
                key={date}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 border-b border-slate-200 px-0.5 text-meta font-medium text-muted-foreground sm:flex-row sm:gap-2",
                  date === today && "bg-rose-50 text-primary",
                )}
              >
                {names[d]}
                <span
                  className={cn(
                    "grid size-6 place-items-center rounded-full text-control font-semibold text-foreground tabular-nums",
                    date === today && "bg-primary text-white",
                  )}
                >
                  {Number(date.slice(-2))}
                </span>
              </div>
            ))}
            <div
              className="sticky left-0 z-10 border-r border-slate-200 bg-white"
              style={{ height }}
            >
              {Array.from({ length: rows }, (_, i) => (
                <span
                  key={i}
                  className="absolute inset-x-0 pt-1 text-center text-[0.6875rem] text-slate-500 tabular-nums sm:text-meta"
                  style={{ top: i * 60 * scale }}
                >
                  {clockTime(min + i * 60)}
                </span>
              ))}
            </div>
            {dayList.map((date, d) => (
              <div
                key={date}
                data-day={date}
                className={cn(
                  "relative border-r border-slate-100 last:border-r-0",
                  date === today && "bg-[#fffaf8]",
                  week.closed[d] && "bg-[#f7f5f1]",
                )}
                style={{ height }}
              >
                {Array.from({ length: rows }, (_, i) => (
                  <div
                    key={i}
                    className="border-b border-slate-100"
                    style={{ height: 60 * scale }}
                  >
                    <div className="h-1/2 border-b border-dashed border-slate-100" />
                  </div>
                ))}
                {week.closed[d] && (
                  <span className="absolute inset-x-1 top-2 text-center text-meta font-medium text-stone-600">
                    {t("No classes", "停课")}
                  </span>
                )}
                {blocks
                  .filter((m) => m.day === d)
                  .map((m) => {
                    const ink = courseInk(table, m.code, m.campus),
                      h = (m.end - m.start) * scale;
                    const where = meetingPlace(m, t);
                    const label = [getLabel(m), names[d], timeSlot(m), where]
                      .filter(Boolean)
                      .join(" · ");
                    const tight = m.lanes > 1;
                    return (
                      <button
                        key={m.id}
                        data-meeting={m.code || "busy"}
                        type="button"
                        aria-label={label}
                        onClick={() => inspect(m)}
                        style={{
                          ...tagColor(ink),
                          borderColor: ink[0],
                          top: (m.start - min) * scale + 1,
                          left: "calc(" + (100 * m.lane) / m.lanes + "% + 1px)",
                          width: "calc(" + 100 / m.lanes + "% - 2px)",
                          height: Math.max(4, h - 2),
                        }}
                        className={cn(
                          "@container absolute flex cursor-pointer flex-col justify-center gap-0.5 overflow-hidden rounded-md border-l-[3px] px-0.5 text-left outline-offset-1 transition-[filter] hover:brightness-95 focus-visible:z-20 focus-visible:outline-2 sm:px-1.5 lg:rounded-lg lg:px-2",
                          tight && "sm:px-1 lg:px-1",
                        )}
                      >
                        {m.code && h >= 50 && (
                          <span className="w-full truncate text-center text-[0.6875rem] leading-tight font-semibold tracking-tight @min-[94px]:hidden">
                            {m.code.split(" ")[0]}
                          </span>
                        )}
                        {h >= 17 && (
                          <span className="block w-full truncate text-center text-[0.6875rem] leading-tight font-bold tracking-tight @min-[56px]:text-meta @min-[94px]:text-left @min-[94px]:text-control">
                            <span className="@min-[94px]:hidden">
                              {m.code?.split(" ").at(-1) || t("Busy", "忙")}
                            </span>
                            <span className="hidden @min-[94px]:inline">
                              {getLabel(m)}
                            </span>
                          </span>
                        )}
                        {h >= 37 && (
                          <span className="block w-full truncate text-center text-[0.6875rem] leading-tight tabular-nums @min-[94px]:text-left @min-[94px]:text-meta">
                            <span className="@min-[94px]:hidden">
                              {clockTime(m.start)}
                            </span>
                            <span className="hidden @min-[94px]:inline">
                              {timeSlot(m)}
                            </span>
                          </span>
                        )}
                        {where && h >= 58 && (
                          <span className="hidden w-full truncate text-meta leading-tight @min-[94px]:block">
                            {where}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      )}
      <WorkspaceDialog
        open={!!detail}
        onOpenChange={(v) => {
          if (!v) inspect(null);
        }}
        title={detail ? getLabel(detail) : t("Class", "课程")}
        description={
          detail
            ? [
                names[detail.day],
                detail.date,
                timeSlot(detail),
                t("Eastern time", "美东时间"),
              ].join(" · ")
            : ""
        }
        closeLabel={t("Close", "关闭")}
        detectFormChanges={false}
      >
        {detail && (
          <div className="space-y-3 text-control">
            <h3 className="text-card-title font-semibold">
              {courseTitle(table, detail)}
            </h3>
            {[
              meetingPlace(detail, t),
              [
                detail.campus,
                detail.component,
                detail.section,
                detail.classNumber && "#" + detail.classNumber,
              ]
                .filter(Boolean)
                .join(" · "),
              detail.instructors.join(", "),
              detail.session,
            ]
              .filter(Boolean)
              .map((x, i) => (
                <p key={i} className="wrap-anywhere">
                  {x}
                </p>
              ))}
            <Button
              variant="outline"
              className="w-full"
              onClick={() => inspect(null)}
            >
              {t("Done", "完成")}
            </Button>
          </div>
        )}
      </WorkspaceDialog>
    </section>
  );
}

export function TermRoster({
  table,
  locale,
  week,
  pickSections,
  canPick,
}: View & {
  pickSections?: (code: string, campus: string) => void;
  canPick?: (code: string, campus: string) => boolean;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const key = (r: TimetableSection | TimetableCourse) =>
    r.code + "|" + r.campus;
  const asyncOnline = table.unscheduled.filter((s) => s.online);
  const tba = table.unscheduled.filter((s) => !s.online);
  const missing = table.courses.filter(
    (c) => c.unresolved && !tba.some((s) => key(s) === key(c)),
  );
  const arranged = new Set(table.meetings.map(key));
  const timed = table.courses.filter((c) => arranged.has(key(c)));
  const creditTotal = table.courses.reduce((n, c) => n + (c.credits ?? 0), 0);
  const known = table.courses.every((c) => c.credits !== null);
  const sections = [
    {
      title: t("With meeting times", "定时上课"),
      rows: timed,
      icon: "lucide:clock3",
    },
    {
      title: t("Online · no fixed time", "线上 · 无固定时间"),
      rows: asyncOnline,
      icon: "lucide:laptop-minimal",
    },
    {
      title: t("Time to confirm", "时间待确认"),
      rows: [
        ...tba,
        ...missing,
        ...table.courses.filter(
          (c) =>
            !c.unresolved &&
            !arranged.has(key(c)) &&
            !table.unscheduled.some((s) => key(s) === key(c)),
        ),
      ],
      icon: "lucide:calendar-clock",
    },
  ];
  return (
    <aside className="grid min-w-0 content-start gap-3 rounded-2xl border border-border bg-white p-4 shadow-[0_2px_6px_#40332507] sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="text-card-title font-semibold">
          {t("Term courses", "学期课程")} · {table.courses.length}
        </h2>
        {creditTotal > 0 && (
          <span className="text-meta text-muted-foreground">
            {creditTotal}{" "}
            {known ? t("credits", "学分") : t("known credits", "已知学分")}
          </span>
        )}
      </div>
      {sections
        .filter((s) => s.rows.length)
        .map((s) => (
          <section
            key={s.title}
            className="min-w-0 border-t border-border pt-3"
          >
            <h3 className="mb-2 flex items-center gap-2 text-meta font-semibold text-muted-foreground">
              <Iconify iconify={s.icon} size={15} />
              {s.title}
            </h3>
            <ul className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {s.rows.map((row, idx) => {
                const course = table.courses.find((c) => key(c) === key(row));
                const pieces = "sections" in row ? row.sections : [row];
                const piecesLabels = [
                  ...new Set(
                    pieces
                      .map((p) =>
                        [
                          p.component,
                          p.section,
                          p.online ? t("Online", "线上") : "",
                        ]
                          .filter(Boolean)
                          .join(" "),
                      )
                      .filter(Boolean),
                  ),
                ];
                const times = week.meetings.filter((m) => key(m) === key(row));
                const ink = courseInk(table, row.code, row.campus);
                return (
                  <li
                    key={idx}
                    className="relative grid min-w-0 gap-0.5 pr-1 pl-3 text-meta"
                  >
                    <span
                      className="absolute inset-y-1 left-0 w-1 rounded-full"
                      style={{ backgroundColor: ink[0] }}
                    />
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <strong
                        className="text-control font-semibold"
                        style={{ color: ink[1] }}
                      >
                        {row.code}
                      </strong>
                      <span className="text-muted-foreground">
                        {row.campus}
                      </span>
                    </div>
                    <span className="leading-snug wrap-anywhere text-slate-700">
                      {course?.title}
                    </span>
                    {!!piecesLabels.length && (
                      <span className="leading-snug wrap-anywhere text-muted-foreground">
                        {piecesLabels.join(" · ")}
                      </span>
                    )}
                    {pickSections && canPick?.(row.code, row.campus) && (
                      <Button
                        variant="link"
                        size="sm"
                        className="h-auto w-fit justify-start p-0 text-meta"
                        aria-label={
                          row.code + " · " + t("Select section", "选择班次")
                        }
                        onClick={() => pickSections(row.code, row.campus)}
                      >
                        {course?.unresolved
                          ? t("Choose section", "补选班次")
                          : t("Change section", "更换班次")}
                        <Iconify iconify="lucide:chevron-right" size={14} />
                      </Button>
                    )}
                    {s.rows === timed && !times.length && (
                      <span className="text-amber-800">
                        {t("No meeting this week", "本周无课")}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </aside>
  );
}
