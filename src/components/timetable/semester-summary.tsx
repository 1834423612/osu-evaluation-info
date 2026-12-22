import type {
  Timetable,
  TimetableCourse,
  TimetableSection,
  TimetableMeeting,
} from "@/lib/calendar/timetable";
import {
  courseInk,
  dayIndex,
  timeSlot,
  weekdayNames,
  type Week,
} from "@/lib/timetable/week";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { creditAmount, creditNote } from "@/lib/timetable/credits";

type CourseView = { table: Timetable; locale: Locale };
type RosterProps = CourseView & {
  planningHref?: string;
  pickSections?: (code: string, campus: string) => void;
  canPick?: (code: string, campus: string) => boolean;
};
const key = ({ code, campus }: TimetableCourse | TimetableSection) =>
  code + "|" + campus;
const sectionKey = (s: TimetableSection) =>
  JSON.stringify([
    key(s),
    s.classNumber,
    s.section,
    s.component,
    s.mode,
    s.session,
    s.online,
  ]);
function session(value: string, locale: Locale) {
  if (/^Regular( Academic)?( Term)?$/i.test(value))
    return text(locale, "Regular", "全学期");
  return locale === "zh"
    ? value.replace(/^Session (\d+)$/i, "第 $1 时段")
    : value;
}
function mode(s: TimetableSection, locale: Locale) {
  if (/^(Distance Learning|Online|DL)$/i.test(s.mode))
    return text(locale, "Online", "线上");
  if (/^In Person$/i.test(s.mode)) return text(locale, "In person", "面授");
  if (/^Hybrid$/i.test(s.mode)) return text(locale, "Hybrid", "混合");
  return s.mode;
}
export function TermTotals({ table, locale }: CourseView) {
  const known = table.courses.filter((c) => c.credits !== null);
  const estimated = known.filter((c) => c.creditSource === "reference");
  const total = +known.reduce((n, c) => n + (c.credits ?? 0), 0).toFixed(2);
  const count = table.courses.length;
  return (
    <div
      data-term-totals
      className="flex shrink-0 flex-wrap items-baseline gap-x-2 text-meta text-slate-600 tabular-nums sm:gap-x-3"
    >
      {!!known.length && (
        <strong className="text-control text-primary">
          {total}{" "}
          {known.length === count
            ? text(locale, "credits", "学分")
            : text(locale, "known credits", "已知学分")}
        </strong>
      )}
      <span>
        {count} {text(locale, count === 1 ? "course" : "courses", "门课")}
      </span>
      {!!estimated.length && (
        <span>
          {estimated.length}{" "}
          {text(
            locale,
            estimated.length === 1 ? "plan estimate" : "plan estimates",
            "门为规划参考",
          )}
        </span>
      )}
      {known.length < count &&
        table.courses.some((c) => c.registered !== undefined) && (
          <span>
            {count - known.length} {text(locale, "to verify", "门学分待核实")}
          </span>
        )}
    </div>
  );
}

export function untimedCourses(table: Timetable) {
  const online: TimetableCourse[] = [],
    pending: TimetableCourse[] = [];
  const timed = new Set(table.meetings.map(key));
  const onlineKeys = new Set(
    table.unscheduled.filter((s) => s.online).map(key),
  );
  const unplaced = new Set(table.unscheduled.filter((s) => !s.online).map(key));
  for (const course of table.courses) {
    const code = key(course);
    if (onlineKeys.has(code)) online.push(course);
    if (
      course.unresolved ||
      unplaced.has(code) ||
      (!timed.has(code) && !onlineKeys.has(code))
    )
      pending.push(course);
  }
  return { online, pending };
}
export function Untimed({
  table,
  locale,
  groups,
  pickSections,
  canPick,
  planningHref,
}: RosterProps & { groups: ReturnType<typeof untimedCourses> }) {
  const t = (a: string, b: string) => text(locale, a, b);
  return (
    <aside className="grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
      {(["online", "pending"] as const).map((kind) => {
        const online = kind === "online",
          rows = groups[kind];
        if (!rows.length) return null;
        return (
          <section
            key={kind}
            data-untimed={kind}
            className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white"
          >
            <h2 className="flex min-h-11 items-center gap-2 border-b border-slate-200 bg-[#f5f7f8] px-3 text-control font-semibold">
              <Iconify
                iconify={
                  online ? "lucide:laptop-minimal" : "lucide:calendar-clock"
                }
                size={16}
              />
              {online
                ? t("Online · no fixed time", "线上 · 无固定时间")
                : t("Time to confirm", "时间待确认")}
            </h2>
            <ul className="grid min-w-0 gap-2 p-2">
              {rows.map((c) => {
                const sections = table.unscheduled.filter(
                  (s) => s.online === online && key(s) === key(c),
                );
                const meta = [
                  c.registered === false ? t("Planned", "预排") : "",
                  creditAmount(c)
                    ? creditAmount(c) + " " + t("cr", "学分")
                    : "",
                  c.creditSource === "reference" ? creditNote(c, locale) : "",
                  ...new Set(sections.map((s) => session(s.session, locale))),
                  ...new Set(
                    sections.map((s) =>
                      [s.component, s.section].filter(Boolean).join(" "),
                    ),
                  ),
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li
                    key={key(c)}
                    className={
                      online
                        ? "min-w-0 rounded-lg border border-[#dae4eb] bg-[#eef3f7] px-3 py-2"
                        : "min-w-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2"
                    }
                  >
                    <h3
                      className="border-l-[3px] pl-2 text-control font-bold wrap-anywhere"
                      style={{
                        borderColor: courseInk(table, c.code, c.campus)[0],
                      }}
                    >
                      {c.code}
                    </h3>
                    {c.title !== c.code && (
                      <p className="text-meta leading-snug wrap-anywhere text-slate-700">
                        {c.title}
                      </p>
                    )}
                    {meta && (
                      <p className="mt-1 text-meta leading-snug wrap-anywhere text-slate-600">
                        {meta}
                      </p>
                    )}
                    {!online &&
                      c.unresolved &&
                      (pickSections && canPick?.(c.code, c.campus) ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-1.5 min-h-9 bg-white"
                          aria-label={
                            c.code + " · " + t("Pick section", "选班次")
                          }
                          onClick={() => pickSections(c.code, c.campus)}
                        >
                          {t("Pick section", "选班次")}
                          <Iconify iconify="lucide:chevron-right" size={14} />
                        </Button>
                      ) : pickSections ? (
                        <a
                          href={planningHref}
                          className="block py-1 text-meta font-semibold text-primary underline"
                        >
                          {t("Check your plan", "核对规划")}
                        </a>
                      ) : null)}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </aside>
  );
}

// Group actual semester occurrences by section, clock time and room. A
// holiday or a later session must not erase a meeting from this table.
function meetingRows(meetings: TimetableMeeting[], locale: Locale) {
  const labels = weekdayNames(locale);
  const slots = new Map<
    string,
    { meeting: TimetableMeeting; days: Set<number> }
  >();
  for (const m of meetings) {
    const id = JSON.stringify([m.start, m.end, m.location]);
    const slot = slots.get(id) ?? { meeting: m, days: new Set<number>() };
    slot.days.add(dayIndex(m.date));
    slots.set(id, slot);
  }
  return [...slots.values()].map(({ meeting, days }) =>
    [
      [...days]
        .sort()
        .map((d) => labels[d])
        .join("/"),
      timeSlot(meeting),
      meeting.location && !/^online$/i.test(meeting.location)
        ? "· " + meeting.location
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  );
}

export function TermRoster({
  table,
  week,
  locale,
  pickSections,
  canPick,
}: RosterProps & { week: Week }) {
  const t = (a: string, b: string) => text(locale, a, b);
  const details = !!pickSections;
  const current = new Set(week.meetings.map(key));
  const columns = [
    t("Course", "课程代码"),
    t("Title", "课程名称"),
    ...(details ? [t("Credits", "学分")] : []),
    t("Section", "班次"),
    ...(details ? [t("Class #", "班号")] : []),
    t("Meeting / location", "上课时间与地点"),
    t("Mode / session", "授课形式与时段"),
  ];
  return (
    <section
      data-term-roster
      className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white"
    >
      <table className="block w-full table-fixed text-left text-meta leading-snug wrap-anywhere md:table">
        <caption className="block border-b border-slate-200 bg-[#f5f7f8] px-3 py-2.5 text-left text-control font-semibold md:table-caption">
          {t("Term courses", "学期课程")}
        </caption>
        <colgroup className="hidden md:table-column-group">
          <col className="w-[16%]" />
          <col className="w-[19%]" />
          {details && <col className="w-[8%]" />}
          <col className="w-[11%]" />
          {details && <col className="w-[8%]" />}
          <col />
          <col className="w-[15%]" />
        </colgroup>
        <thead className="hidden bg-[#fbfcfc] text-slate-600 md:table-header-group">
          <tr>
            {columns.map((c) => (
              <th
                scope="col"
                key={c}
                className="px-2 py-2 font-semibold lg:px-3"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        {table.courses.map((course) => {
          const code = key(course);
          const meetings = table.meetings.filter((m) => key(m) === code);
          const sections = Array.from(
            new Map(course.sections.map((s) => [sectionKey(s), s])).values(),
          );
          const ink = courseInk(table, course.code, course.campus);
          return (
            <tbody
              key={code}
              data-term-course={course.code}
              data-course-campus={course.campus}
              tabIndex={details ? -1 : undefined}
              data-registration={
                details
                  ? course.registered
                    ? "registered"
                    : "planned"
                  : undefined
              }
              className="block border-t border-slate-200 p-3 even:bg-[#fcfdfd] focus:bg-blue-50 focus:-outline-offset-2 md:table-row-group md:p-0"
            >
              {(sections.length ? sections : [null]).map((s, i) => {
                const slots = s
                  ? meetingRows(
                      meetings.filter((m) => sectionKey(m) === sectionKey(s)),
                      locale,
                    )
                  : [];
                return (
                  <tr
                    key={i}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 align-top not-first:mt-3 not-first:border-t not-first:border-dashed not-first:border-slate-200 not-first:pt-2 md:table-row md:[&>*]:px-2 md:[&>*]:py-2 lg:[&>*]:px-3"
                  >
                    {!i && (
                      <>
                        <th
                          scope="rowgroup"
                          rowSpan={sections.length || 1}
                          className="row-start-1 text-control font-semibold"
                        >
                          <span
                            style={{ borderColor: ink[0] }}
                            className="border-l-[3px] pl-2"
                          >
                            {course.code}
                          </span>
                          <span className="ml-2 text-meta font-normal text-slate-500 md:ml-0 md:block md:pl-3">
                            {course.campus}
                            {table.preview && (
                              <span
                                className={
                                  course.registered
                                    ? "text-teal-800"
                                    : "text-[#584193]"
                                }
                              >
                                {" "}
                                ·{" "}
                                {course.registered
                                  ? t("Registered", "已注册")
                                  : t("Planned", "预排")}
                              </span>
                            )}
                          </span>
                          {pickSections &&
                            !course.unresolved &&
                            canPick?.(course.code, course.campus) && (
                              <Button
                                variant="link"
                                size="sm"
                                className="block h-auto px-0! text-meta whitespace-normal"
                                aria-label={
                                  course.code +
                                  " · " +
                                  t("Select section", "选择班次")
                                }
                                onClick={() =>
                                  pickSections(course.code, course.campus)
                                }
                              >
                                {t("Change section", "更换班次")}
                              </Button>
                            )}
                        </th>
                        <td
                          rowSpan={sections.length || 1}
                          className="col-span-full row-start-2 text-control md:text-meta"
                        >
                          {course.title === course.code ? "—" : course.title}
                        </td>
                        {details && (
                          <td
                            rowSpan={sections.length || 1}
                            className="col-start-2 row-start-1 text-right font-semibold tabular-nums md:text-left"
                          >
                            {creditAmount(course) || "—"}
                            <span className="md:hidden">
                              {" "}
                              {t("cr", "学分")}
                            </span>
                            <span
                              data-credit-source={
                                course.creditSource ?? "unknown"
                              }
                              className="mt-0.5 block text-meta font-normal text-slate-600"
                            >
                              {creditNote(course, locale)}
                            </span>
                          </td>
                        )}
                      </>
                    )}
                    <td className="text-slate-600">
                      {s
                        ? [s.component, s.section].filter(Boolean).join(" ") ||
                          "—"
                        : "—"}
                    </td>
                    {details && (
                      <td className="text-slate-600 tabular-nums">
                        {s?.classNumber ? (
                          <>
                            <span className="md:hidden">#</span>
                            {s.classNumber}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td className="col-span-full tabular-nums">
                      {slots.length
                        ? slots.map((slot) => <div key={slot}>{slot}</div>)
                        : s?.online
                          ? t("No fixed time", "无固定时间")
                          : t("TBA", "时间待定")}
                      {!i && meetings.length > 0 && !current.has(code) && (
                        <span className="block text-amber-800">
                          {t("No meeting this week", "本周无课")}
                        </span>
                      )}
                    </td>
                    <td className="col-span-full text-slate-600">
                      {s
                        ? [mode(s, locale), session(s.session, locale)]
                            .filter(Boolean)
                            .join(" · ") || "—"
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </section>
  );
}
