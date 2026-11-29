"use client";
import { useActionNotice } from "@/hooks/use-action-notice";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { usePreferences } from "@/hooks/use-preferences";
import {
  planningScope,
  subscribePlanningScope,
} from "@/lib/planning/client-sync";
import { usePlanningWorkspace } from "@/components/planning/use-planning-workspace";
import { calendarSchema, type UserCalendar } from "@/lib/calendar/model";
import { browserUuid } from "@/lib/uuid";
import { linkCapability } from "@/lib/saved/share-links";
import { CalendarPreview } from "./calendar-preview";
import { CalendarWeek } from "./calendar-week";
const shift = (date: string, days: number) =>
  new Date(Date.parse(date + "T12:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
const monday = (value: string) => {
  const date = new Date(value + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
};
export function SharedCalendar() {
  const { locale } = usePreferences(),
    t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const [week, setWeek] = useState(() =>
    monday(new Date().toISOString().slice(0, 10)),
  );
  const account = useSyncExternalStore(
      subscribePlanningScope,
      planningScope,
      () => null,
    ),
    { plan, setPlan, ready, persist } = usePlanningWorkspace(account);
  const [data, setData] = useState<{
      calendars: UserCalendar[];
      author: {
        nickname?: string;
      };
    } | null>(null),
    [message, setMessage] = useActionNotice(),
    [loadError, setLoadError] = useState(""),
    [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    const c = new AbortController(),
      url = new URL(location.href),
      id = url.searchParams.get("id"),
      token = id ? linkCapability("calendar", id) : undefined;
    if (!token || !id) {
      queueMicrotask(() =>
        setLoadError(t("Calendar unavailable", "日历不可用")),
      );
      return;
    }
    fetch("/api/calendar/public?" + new URLSearchParams({ id, key: token }), {
      signal: c.signal,
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((body) => {
        if (c.signal.aborted) return;
        const calendars = body.calendars.map((calendar: unknown) =>
          calendarSchema.parse({
            ...(calendar as object),
            kind: "personal",
            updatedAt: new Date().toISOString(),
          }),
        );
        setData({ ...body, calendars });
        const first = calendars
          .flatMap((calendar: UserCalendar) => calendar.events)
          .sort(
            (
              a: UserCalendar["events"][number],
              b: UserCalendar["events"][number],
            ) => a.start.localeCompare(b.start),
          )[0];
        if (first) setWeek(monday(first.start.slice(0, 10)));
        setSelected(calendars.map((calendar: UserCalendar) => calendar.id));
      })
      .catch(() => {
        if (!c.signal.aborted)
          setLoadError(
            t("Calendar unavailable or expired", "日历不可用或已过期"),
          );
      });
    return () => c.abort();
    // The capability belongs to this page URL. Locale changes do not repeat requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <AppHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="ui-components-calendar-calendar-root rr-block m-auto w-full max-w-370 p-[30px_24px_60px] text-foreground max-[800px]:p-[22px_12px] [&[data-simulation='true']]:pt-5 [&[data-simulation='true']]:pb-5 max-[800px]:[&[data-simulation='true']]:pt-4"
        data-telemetry-private
        data-analytics-area="calendar_shared"
      >
        <header className="ui-components-calendar-calendar-top mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="mt-0 mb-2 flex items-center gap-2.5 text-page-title tracking-[-0.025em]">
              {t("Shared calendars", "分享的日历")}
            </h1>
            {data?.author.nickname && (
              <p className="m-0 text-control text-muted-foreground">
                {t("Shared by", "分享者")} {data.author.nickname}
              </p>
            )}
          </div>
          <button
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
            disabled={!ready || !selected.length || !data}
            onClick={async () => {
              if (!data) return;
              if (
                (plan.schedule.calendars?.length ?? 0) + selected.length >
                40
              ) {
                setMessage(
                  t(
                    "The calendar limit is 40. Remove an unused calendar before copying.",
                    "最多保存 40 个日历，请先移除不用的日历。",
                  ),
                );
                return;
              }
              const copies = data.calendars
                .filter((calendar) => selected.includes(calendar.id))
                .map((calendar) => ({
                  ...calendar,
                  id: browserUuid(),
                  updatedAt: new Date().toISOString(),
                }));
              setPlan((plan) => ({
                ...plan,
                schedule: {
                  ...plan.schedule,
                  calendars: [...(plan.schedule.calendars ?? []), ...copies],
                },
              }));
              if (await persist())
                setMessage(t("Calendars copied", "已复制日历"));
              else setMessage(t("Storage unavailable", "存储暂不可用"));
            }}
          >
            {t("Copy selected calendars", "复制选中的日历")}
          </button>
        </header>
        {!account && (
          <p>
            {t(
              "Sign in to sync your calendars across devices.",
              "登录后可在不同设备间同步日历。",
            )}{" "}
            <Link href="/account">{t("Account", "登录 / 注册")}</Link>
          </p>
        )}
        <p role="status">{loadError || message}</p>
        <div className="ui-components-calendar-calendar-layout grid h-[clamp(440px,_calc(100dvh_-_280px),_1000px)] min-h-0 grid-cols-[250px_minmax(0,_1fr)] items-stretch gap-6 max-[800px]:h-auto max-[800px]:grid-cols-[minmax(0,_1fr)] max-[800px]:gap-3.5">
          <aside className="grid min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [grid-auto-rows:max-content] gap-2.5 overflow-y-auto [overscroll-behavior:contain] p-[2px_5px_2px_2px] content-[start] max-[800px]:static max-[800px]:flex max-[800px]:items-start max-[800px]:overflow-x-auto max-[800px]:overflow-y-hidden max-[800px]:pb-[5px]">
            {data?.calendars.map((calendar) => (
              <section
                className="ui-components-calendar-calendar-calendar relative w-full min-w-0 shrink-0 overflow-hidden rounded-[12px] bg-card text-left [border:1px_solid_var(--line)] max-[800px]:flex-[0_0_170px]"
                key={calendar.id}
              >
                <button
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                  role="checkbox"
                  aria-checked={selected.includes(calendar.id)}
                  onClick={() =>
                    setSelected(
                      selected.includes(calendar.id)
                        ? selected.filter((id) => id !== calendar.id)
                        : [...selected, calendar.id],
                    )
                  }
                >
                  {selected.includes(calendar.id) ? "✓" : "+"} {calendar.title}
                </button>
                <CalendarPreview events={calendar.events} />
                <p>{calendar.description}</p>
              </section>
            ))}
          </aside>
          <section className="ui-components-calendar-calendar-content min-h-0 min-w-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [scrollbar-gutter:stable] overflow-auto [overscroll-behavior:contain] rounded-[14px] bg-card p-5 [border:1px_solid_var(--line)] max-[800px]:max-h-[max(440px,_calc(100dvh_-_180px))] max-[800px]:p-3">
            <div className="ui-components-calendar-calendar-toolbar mb-4.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="ui-components-calendar-calendar-actions flex flex-wrap gap-2">
                <button
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                  onClick={() => setWeek(shift(week, -7))}
                >
                  {t("Previous week", "上一周")}
                </button>
                <span>{week}</span>
                <button
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                  onClick={() => setWeek(shift(week, 7))}
                >
                  {t("Next week", "下一周")}
                </button>
              </div>
            </div>
            <CalendarWeek
              locale={locale}
              dates={Array.from({ length: 7 }, (_, i) => shift(week, i))}
              events={
                data?.calendars
                  .filter((calendar) => selected.includes(calendar.id))
                  .flatMap((calendar) =>
                    calendar.events.map((event) => ({
                      ...event,
                      id: JSON.stringify([calendar.id, event.id]),
                    })),
                  ) ?? []
              }
            />
          </section>
        </div>
      </main>
      <AppFooter />
    </>
  );
}
