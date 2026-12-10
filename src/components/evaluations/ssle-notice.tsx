"use client";
import { useSsleCalendar } from "@/components/ssle/use-ssle";
import { SsleBanner, SsleDirectoryLink } from "@/components/ssle/presentation";
import {
  ssleDateLabel,
  ssleNotices,
  ssleSessionLabel,
  ssleTermLabel,
} from "@/lib/calendar/ssle";
import { text, type Locale } from "@/lib/i18n";

const currentClassList =
  "https://registrar-apps.osu.edu/ssle/onlinesslelist.asp";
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

export function SsleNotice({ term, locale }: { term: string; locale: Locale }) {
  const { data, now } = useSsleCalendar();
  const days = data?.days ?? [];
  const notices = now && term ? ssleNotices(days, now, term) : [];
  if (!notices.length)
    return (
      <div className="mb-4">
        <SsleDirectoryLink locale={locale} term={term} />
      </div>
    );
  const t = (en: string, zh: string) => text(locale, en, zh);
  const title = "SSLE · " + ssleTermLabel(notices[0].day.ssle.term, locale);
  return (
    <SsleBanner
      title={title}
      actions={<SsleDirectoryLink locale={locale} term={term} />}
    >
      <ul aria-live="polite" className="grid gap-2">
        {Array.from(groupNotices(notices), ([key, { notice, sessions }]) => {
          const { phase, day, closes } = notice;
          const date = ssleDateLabel(closes ?? day, locale);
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
      <div className="mt-2 flex flex-wrap gap-x-4 text-meta font-medium text-primary [&_a]:rounded-sm [&_a]:underline [&_a]:underline-offset-2 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-ring">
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
    </SsleBanner>
  );
}
