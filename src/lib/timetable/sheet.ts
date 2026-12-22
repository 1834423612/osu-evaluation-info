import type { Timetable, TimetableCourse } from "../calendar/timetable.ts";
import { type Locale, text } from "../i18n.ts";
import { creditAmount, creditNote } from "./credits.ts";
import {
  teachingWeeks,
  timeSlot,
  weekdayNames,
  weekStarts,
  type Week,
} from "./week.ts";

export type SheetOptions = {
  table: Timetable;
  week: Week;
  locale: Locale;
  busyOnly: boolean;
  wholeTerm: boolean;
  details: boolean;
};

export function sheetLayout({
  table,
  week,
  locale,
  busyOnly,
  wholeTerm,
  details,
}: SheetOptions) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const names = weekdayNames(locale);
  const courses = busyOnly ? [] : table.courses;
  const weeks = wholeTerm ? weekStarts(table).length : 0;
  const credits =
    courses.every((c) => c.credits !== null) && courses.length
      ? Number(courses.reduce((sum, c) => sum + (c.credits ?? 0), 0).toFixed(2))
      : null;
  const hasCredits = courses.some((c) => creditAmount(c));
  const hasNumbers =
    details &&
    courses.some((c) => c.sections.some((s) => s.section || s.classNumber));
  const showLocations = details && week.meetings.some((m) => !!m.location);
  const columns = [
    { label: t("Course", "课程"), w: 132 },
    {
      label: t("Title", "名称"),
      w: 213 + (hasNumbers ? 0 : 80) + (hasCredits ? 0 : 66),
    },
    ...(hasCredits ? [{ label: t("Credits", "学分"), w: 66 }] : []),
    ...(hasNumbers
      ? [
          { label: t("Section", "班次"), w: 69 },
          { label: t("Class #", "班号"), w: 73 },
        ]
      : []),
    {
      label: showLocations
        ? t("Meeting / Location", "时间 / 地点")
        : t("Meeting", "上课时间"),
      w: 301 + (hasNumbers ? 0 : 62),
    },
    { label: t("Mode / Session", "形式 / 学段"), w: 178 },
  ];
  const online = t("Online", "线上"),
    pending = t("Time to confirm", "时间待确认");
  const sidebar: {
    course: Pick<TimetableCourse, "code" | "title">;
    pending: boolean;
    summary: string;
  }[] = [];
  const session = (value: string) =>
    value
      .replace(/^Regular Academic Term$/i, t("Full term", "全学期"))
      .replace(/^Session (\d+)$/i, t("Session $1", "第 $1 学段"));
  const rows = courses.map((c) => {
    const same = (m: { code: string; campus: string }) =>
      c.code === m.code && c.campus === m.campus;
    const asyncRows = table.unscheduled.filter(same);
    const untimed = asyncRows.some((s) => s.online);
    const missing = c.unresolved || asyncRows.some((s) => !s.online);
    const uniq = (a: string[]) => Array.from(new Set(a.filter(Boolean)));
    const sessions = uniq(c.sections.map((s) => session(s.session)));
    if (untimed || missing)
      sidebar.push({
        course: { code: c.code, title: c.title },
        pending: missing,
        summary: [
          creditAmount(c) ? creditAmount(c) + t(" cr", " 学分") : "",
          c.creditSource === "reference" ? creditNote(c, locale) : "",
          ...sessions,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    const times = new Map<string, number[]>();
    for (const m of week.meetings.filter(same)) {
      const when =
        wholeTerm && m.weeks && m.weeks.length < weeks
          ? teachingWeeks(m.weeks, locale)
          : "";
      const label = [
        timeSlot(m),
        m.online ? online : details ? m.location : "",
        when,
      ]
        .filter(Boolean)
        .join(" · ");
      const days = times.get(label) ?? [];
      if (!days.includes(m.day)) days.push(m.day);
      times.set(label, days);
    }
    const meetings = Array.from(
      times,
      ([label, days]) =>
        days
          .sort((a, b) => a - b)
          .map((d) => names[d])
          .join("/") +
        "  " +
        label,
    );
    if (untimed) meetings.push(t("Online · asynchronous", "线上 · 无固定时间"));
    if (missing) meetings.push(pending);
    const mode = uniq(
      c.sections.map((s) =>
        s.online
          ? online
          : s.mode
              .replace(/^In Person$/i, t("In person", "面授"))
              .replace(/^Hybrid$/i, t("Hybrid", "混合")),
      ),
    );
    return [
      c.creditSource === "reference"
        ? [c.code, creditNote(c, locale)]
        : c.registered === false
          ? [c.code, t("Planned", "预排")]
          : [c.code],
      [c.title === c.code ? "—" : c.title],
      ...(hasCredits ? [[creditAmount(c) || "—"]] : []),
      ...(hasNumbers
        ? [
            uniq(c.sections.map((s) => s.section)),
            uniq(c.sections.map((s) => s.classNumber)),
          ]
        : []),
      meetings.length ? meetings : [t("No meetings", "无课")],
      [...mode, ...sessions],
    ];
  });
  return {
    credits,
    columns,
    rows,
    sidebar: sidebar.sort((a, b) => Number(a.pending) - Number(b.pending)),
  };
}
