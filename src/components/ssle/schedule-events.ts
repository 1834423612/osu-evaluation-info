import {
  type SSLEWindow,
  getSSLECatalogTermCode,
  type SSLEPublication,
  type SSLECycle,
} from "@/lib/calendar/ssle-lifecycle";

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
export type SSLECalendarProps = {
  cycle: SSLECycle;
  now: Date;
  publications?: readonly SSLEPublication[];
  activeWindow?: SSLEWindow | null;
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  onMonthChange?: (month: string) => void;
  onWindowChange?: (window: SSLEWindow) => void;
};
export function calendarValidDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function calendarToday(now: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function calendarDate(date: string, year = false, en = false) {
  if (!calendarValidDate(date)) return en ? "Date pending" : "日期待定";
  const [y, m, d] = date.split("-");
  return en
    ? `${year ? (en ? `${y}/` : `${y}年 `) : ""}${Number(m)}/${Number(d)}`
    : `${year ? (en ? `${y}/` : `${y}年 `) : ""}${Number(m)}月${Number(d)}日`;
}
export function calendarShortDate(date: string) {
  if (!calendarValidDate(date)) return "—";
  return `${date.slice(5, 7)}.${date.slice(8, 10)}`;
}
export function calendarSession(session: string, en = false) {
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
export function calendarWindows(cycle: SSLECycle) {
  return cycle.windows.filter(
    (window) =>
      getSSLECatalogTermCode(window.term) === cycle.termCode &&
      calendarValidDate(window.opens.date) &&
      calendarValidDate(window.closes.date) &&
      window.opens.date <= window.closes.date,
  );
}
export function calendarPrimary(
  cycle: SSLECycle,
  preferred?: SSLEWindow | null,
) {
  const windows = calendarWindows(cycle);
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
function calendarPublication(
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
        !calendarValidDate(publication.publishedAt.slice(0, 10))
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
export function calendarEvents(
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
      detail: calendarSession(window.session, en),
      time: window.opens.time,
      zone: window.opens.timeZoneLabel,
      sourceUrl: window.sourceUrl,
    });
    events.push({
      id: `${window.id}:closes`,
      date: window.closes.date,
      kind: "closes",
      label: en ? "Surveys close" : "问卷截止",
      detail: calendarSession(window.session, en),
      time: window.closes.time,
      zone: window.closes.timeZoneLabel,
      sourceUrl: window.sourceUrl,
    });
  }
  if (cycle.reportsAt && calendarValidDate(cycle.reportsAt.date))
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
  const publication = calendarPublication(cycle, now, publications);
  if (publication) {
    const time = new Date(publication.publishedAt);
    events.push({
      id: `${cycle.termCode}:updated:${publication.revision}`,
      date: calendarToday(time),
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
export function calendarEventIcon(kind: SSLECalEvent["kind"]) {
  return kind === "opens"
    ? "lucide:message-square-text"
    : kind === "closes"
      ? "lucide:clock3"
      : kind === "reports"
        ? "lucide:file-chart-column"
        : "lucide:circle-check";
}
export function calendarEventWord(kind: SSLECalEvent["kind"], en = false) {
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
