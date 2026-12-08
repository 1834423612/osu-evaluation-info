"use client";
import { useEffect, useState } from "react";
import type { AcademicDay } from "@/lib/calendar/academic";
import {
  ssleNotices,
  ssleSessionLabel,
  ssleTermLabel,
} from "@/lib/calendar/ssle";
import { text, type Locale } from "@/lib/i18n";

const currentClassList =
  "https://registrar-apps.osu.edu/ssle/onlinesslelist.asp";
let cached: { expires: number; result: Promise<AcademicDay[]> } | undefined;

// The two detail views share the same calendar, including in-flight requests.
function readDates() {
  if (cached && Date.now() < cached.expires) return cached.result;
  const result = fetch("/api/calendar/academic?scope=ssle", {
    signal: AbortSignal.timeout(10_000),
  })
    .then(async (response) => {
      if (!response.ok) throw new Error("SSLE dates unavailable");
      const { days } = await response.json();
      if (!Array.isArray(days)) throw new Error("Invalid SSLE dates");
      return days as AcademicDay[];
    })
    .catch(() => {
      if (cached?.result === result) cached.expires = Date.now() + 60_000;
      return [];
    });
  cached = { expires: Date.now() + 300_000, result };
  return result;
}

type Notice = ReturnType<typeof ssleNotices>[number];
function groupNotices(notices: Notice[]) {
  const groups = new Map<string, { notice: Notice; sessions: string[] }>();
  for (const notice of notices) {
    const day = notice.closes ?? notice.day;
    const key = [
      notice.phase,
      day.ssle.term,
      day.date,
      day.ssle.time,
      day.ssle.timeZoneLabel,
    ].join("|");
    const group = groups.get(key) ?? { notice, sessions: [] };
    const session = notice.day.ssle.session;
    if (session && !group.sessions.includes(session))
      group.sessions.push(session);
    groups.set(key, group);
  }
  return groups;
}

function dateLabel(day: Notice["day"], locale: Locale) {
  const { time, timeZoneLabel } = day.ssle;
  // Format the published wall time without converting it to the reader's zone.
  const label = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(time && { hour: "numeric", minute: "2-digit" }),
  }).format(new Date(day.date + "T" + (time ?? "00:00") + ":00Z"));
  return time
    ? label + " " + (timeZoneLabel ?? text(locale, "ET", "美东时间"))
    : label;
}

export function SsleNotice({ term, locale }: { term: string; locale: Locale }) {
  const [days, setDays] = useState<AcademicDay[]>([]);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    let active = true;
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      setNow(new Date());
      void readDates().then((items) => {
        if (active) setDays(items);
      });
      timer = window.setTimeout(refresh, 60_000 - (Date.now() % 60_000));
    }
    timer = window.setTimeout(refresh, 0);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const notices = now && term ? ssleNotices(days, now, term) : [];
  if (!notices.length) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const title = "SSLE · " + ssleTermLabel(notices[0].day.ssle.term, locale);
  return (
    <aside
      aria-label={title}
      className="mb-3 grid gap-1 rounded-md border border-border bg-muted/40 px-3 py-2 text-control"
    >
      <h3 className="text-control font-semibold">{title}</h3>
      <ul aria-live="polite" className="grid gap-2">
        {Array.from(groupNotices(notices), ([key, { notice, sessions }]) => {
          const { phase, day, closes } = notice;
          const date = dateLabel(closes ?? day, locale);
          return (
            <li key={key}>
              <strong className="font-medium">
                {phase === "reports"
                  ? t(
                      "Instructor and unit reports scheduled today",
                      "今日为教师及院系报告发布日期",
                    )
                  : phase === "closing"
                    ? t(
                        "General survey window closes soon",
                        "常规问卷时段即将截止",
                      )
                    : t("General survey window is open", "常规问卷时段已开始")}
              </strong>
              <p className="text-meta text-muted-foreground">
                {[
                  sessions
                    .map((session) => ssleSessionLabel(session, locale))
                    .join(t(", ", "、")),
                  closes ? t("Closes " + date, date + " 截止") : date,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-x-4 text-meta font-medium text-primary [&_a]:rounded-sm [&_a]:underline [&_a]:underline-offset-2 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-ring">
        {notices.some(({ phase }) => phase !== "reports") && (
          <a href={currentClassList}>
            {t(
              "Check participating classes and opening dates this term",
              "查看本学期参与班次及各班开放日期",
            )}
          </a>
        )}
        <a href={notices[0].day.ssle.sourceUrl}>
          {t("OSU Registrar dates", "OSU 注册办公室日程")}
        </a>
      </div>
    </aside>
  );
}
