"use client";
import { useMemo, useState } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { PageHeader, SectionHeading } from "@/components/ui/page-header";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Input } from "@/components/ui/input";
import { usePreferences } from "@/hooks/use-preferences";
import {
  ssleSessionLabel,
  ssleTermLabel,
  ssleNotices,
  ssleDateLabel,
} from "@/lib/calendar/ssle";
import { semesterCatalogCode } from "@/lib/planning/simulation";
import {
  openActivationDates,
  type RosterRow,
  type RosterSnapshot,
} from "@/lib/calendar/ssle-roster";
import { localizedCampus, text, type Locale } from "@/lib/i18n";
import { newYorkDate } from "@/lib/calendar/dates";
import { useSsleCalendar, useSsleRead } from "./use-ssle";
import { SsleBanner, SsleLabel, SsleClassCard } from "./presentation";

const rosterUrl = "/api/ssle/roster";
const official = "https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp";
const pageSize = 24;
function ClassDirectory({
  snapshot,
  dates,
  locale,
}: {
  snapshot: RosterSnapshot;
  dates: Set<string>;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { data, error, retry } = useSsleRead<RosterRow[]>(
    rosterUrl + "?snapshot=" + snapshot.id,
  );
  const [query, setQuery] = useState("");
  const [campus, setCampus] = useState("");
  const [page, setPage] = useState(0);
  const campuses = useMemo(
    () => Array.from(new Set(data?.map((row) => row.campus))).sort(),
    [data],
  );
  const filtered = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/);
    return data?.filter((row) => {
      if (campus && row.campus !== campus) return false;
      const haystack = [
        row.subject,
        row.catalogNumber,
        row.subject + row.catalogNumber,
        row.classNumber,
        row.firstName,
        row.lastName,
      ]
        .join(" ")
        .toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
  }, [data, query, campus]);
  if (error)
    return (
      <p role="status">
        {t("Class roster unavailable.", "暂时无法读取班次名单。")}{" "}
        <Button variant="outline" onClick={retry}>
          {t("Retry", "重试")}
        </Button>
      </p>
    );
  if (!filtered)
    return (
      <p role="status">
        {t("Loading participating classes…", "正在加载参与班次…")}
      </p>
    );
  const pages = Math.ceil(filtered.length / pageSize);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input
          className="min-w-0 flex-1 basis-64"
          type="search"
          aria-label={t("Search participating classes", "搜索参与班次")}
          placeholder={t(
            "Course, class number or instructor",
            "课程、班号或教师",
          )}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <ChoiceSelect
          aria-label={t("Campus", "校区")}
          value={campus}
          onValueChange={(value) => {
            setCampus(value);
            setPage(0);
          }}
        >
          <option value="">{t("All campuses", "全部校区")}</option>
          {campuses.map((code) => (
            <option key={code} value={code}>
              {localizedCampus(code, locale)}
            </option>
          ))}
        </ChoiceSelect>
      </div>
      <p className="mb-3 text-meta text-muted-foreground" role="status">
        {t(
          filtered.length + " roster entries",
          filtered.length + " 条班次记录",
        )}{" "}
        · {t("Updated", "更新于")} {snapshot.accurateAsOf}
      </p>
      {filtered.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.slice(page * pageSize, (page + 1) * pageSize).map((row) => (
            <SsleClassCard
              key={row.ordinal}
              row={row}
              open={dates.has(row.activationDate)}
              locale={locale}
            />
          ))}
        </div>
      ) : (
        <p>{t("No matching classes.", "未找到匹配班次。")}</p>
      )}
      {pages > 1 && (
        <nav
          aria-label={t("Roster pages", "班次名单分页")}
          className="mt-5 flex items-center justify-center gap-4"
        >
          <Button
            variant="outline"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            {t("Previous", "上一页")}
          </Button>
          <span className="text-meta tabular-nums">
            {page + 1} / {pages}
          </span>
          <Button
            variant="outline"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            {t("Next", "下一页")}
          </Button>
        </nav>
      )}
    </>
  );
}

export function SsleWorkspace({ requestedTerm }: { requestedTerm?: string }) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const calendar = useSsleCalendar();
  const snapshots = useSsleRead<RosterSnapshot[]>(rosterUrl);
  const [selected, setSelected] = useState("");
  const days = calendar.data?.days ?? [];
  const terms = Array.from(
    new Set([
      ...days.flatMap((day) => (day.ssle ? [day.ssle.term] : [])),
      ...(snapshots.data ?? []).map((s) => s.term),
    ]),
  ).sort((a, b) =>
    semesterCatalogCode(b.replace(" ", "")).localeCompare(
      semesterCatalogCode(a.replace(" ", "")),
    ),
  );
  const today = calendar.now && newYorkDate(calendar.now);
  const term =
    selected ||
    terms.find(
      (name) =>
        name === requestedTerm ||
        semesterCatalogCode(name.replace(" ", "")) === requestedTerm,
    ) ||
    snapshots.data?.[0]?.term ||
    days.find((day) => today && day.date >= today)?.ssle?.term ||
    terms[0] ||
    "";
  const events = days.flatMap((day) =>
    day.ssle?.term === term ? [{ ...day, ssle: day.ssle }] : [],
  );
  const notices =
    calendar.now && term ? ssleNotices(days, calendar.now, term) : [];
  const next =
    notices.find((n) => n.closes)?.closes ??
    events.find((day) => today && day.date >= today);
  const activeDates = calendar.now
    ? openActivationDates(days, calendar.now, term)
    : new Set<string>();
  const snapshot = snapshots.data?.find((s) => s.term === term);
  const label = (action: "opens" | "closes" | "reports") =>
    ({
      opens: t("Surveys open", "问卷开放"),
      closes: t("Surveys close", "问卷截止"),
      reports: t("Instructor reports", "教师报告发布"),
    })[action];
  return (
    <>
      <AppHeader />
      <AppShell>
        <PageHeader
          title={t("SSLE dates & classes", "SSLE 日程与班次")}
          description={t(
            "Survey of Student Learning Experience",
            "学生学习体验调查",
          )}
          actions={
            terms.length > 0 && (
              <ChoiceSelect
                aria-label={t("Survey term", "调查学期")}
                value={term}
                onValueChange={setSelected}
              >
                {terms.map((name) => (
                  <option value={name} key={name}>
                    {ssleTermLabel(name, locale)}
                  </option>
                ))}
              </ChoiceSelect>
            )
          }
        />
        {next && (
          <SsleBanner
            title={label(next.ssle.action) + " · " + ssleDateLabel(next, locale)}
            actions={
              <Button asChild size="sm" variant="outline">
                <a href="#classes">
                  {t("Browse classes", "查看参与班次")}
                  <Iconify iconify="lucide:arrow-down-right" />
                </a>
              </Button>
            }
          >
            <p className="mt-1 text-control text-muted-foreground">
              {[
                ssleTermLabel(term, locale),
                ssleSessionLabel(next.ssle.session, locale),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </SsleBanner>
        )}
        <section className="mb-8 rounded-xl border border-border bg-card p-4 sm:p-6">
          <SectionHeading>
            {t("Survey schedule", "评价时间安排")}
          </SectionHeading>
          {calendar.error ? (
            <p>
              {t("Schedule unavailable.", "暂时无法读取日程。")}{" "}
              <Button variant="outline" onClick={calendar.retry}>
                {t("Retry", "重试")}
              </Button>
            </p>
          ) : events.length ? (
            <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((day) => (
                <li
                  key={day.id}
                  className="grid gap-1 border-t border-border py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-control">
                      {label(day.ssle.action)}
                    </strong>
                    {notices.some((n) => n.day.id === day.id && n.closes) && (
                      <SsleLabel>{t("Open", "开放中")}</SsleLabel>
                    )}
                  </div>
                  <time className="text-card-title font-medium">
                    {ssleDateLabel(day, locale)}
                  </time>
                  <span className="text-meta text-muted-foreground">
                    {ssleSessionLabel(day.ssle.session, locale) ||
                      ssleTermLabel(term, locale)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {calendar.data
                ? t(
                    "No published dates for this term.",
                    "该学期暂无已公布日程。",
                  )
                : t("Loading dates…", "正在加载日程…")}
            </p>
          )}
          {events[0] && (
            <a
              className="text-meta font-medium text-primary underline underline-offset-2"
              href={events[0].ssle.sourceUrl}
            >
              {t("Registrar schedule", "注册办公室日程")}
            </a>
          )}
        </section>
        <section id="classes" className="scroll-mt-24">
          <SectionHeading
            actions={
              <Button variant="link" size="sm" asChild>
                <a href={official}>
                  {t("Official list", "官方名单")}
                  <Iconify iconify="lucide:external-link" />
                </a>
              </Button>
            }
          >
            {t("Participating classes", "参与评价的班次")}
          </SectionHeading>
          {snapshots.error ? (
            <p>
              {t("Roster unavailable.", "暂时无法读取名单。")}{" "}
              <Button variant="outline" onClick={snapshots.retry}>
                {t("Retry", "重试")}
              </Button>
            </p>
          ) : snapshot ? (
            <ClassDirectory
              key={snapshot.id}
              snapshot={snapshot}
              dates={activeDates}
              locale={locale}
            />
          ) : (
            <p>
              {snapshots.data
                ? t(
                    "No roster published for this term.",
                    "该学期暂无已归档班次名单。",
                  )
                : t("Loading roster…", "正在加载名单…")}
            </p>
          )}
        </section>
      </AppShell>
      <AppFooter />
    </>
  );
}
