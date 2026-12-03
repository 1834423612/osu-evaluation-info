"use client";
import { useActionNotice } from "@/hooks/use-action-notice";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { usePreferences } from "@/hooks/use-preferences";
import {
  planningScope,
  subscribePlanningScope,
} from "@/lib/planning/client-sync";
import { usePlanningWorkspace } from "@/components/planning/use-planning-workspace";
import { calendarSchema, type UserCalendar } from "@/lib/calendar/model";
import { isOfficialCalendar } from "@/lib/calendar/academic";
import { eventInDateRange, newYorkDate } from "@/lib/calendar/dates";
import { browserUuid } from "@/lib/uuid";
import { linkCapability } from "@/lib/saved/share-links";
import { CalendarPreview } from "./calendar-preview";
import { CalendarSubscription } from "./calendar-subscription";
import { CalendarWeek } from "./calendar-week";
import { EventDetails, type CalendarEventPreview } from "./event-details";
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
  const [preview, setPreview] = useState<CalendarEventPreview | null>(null);
  const account = useSyncExternalStore(
      subscribePlanningScope,
      planningScope,
      () => null,
    ),
    { plan, setPlan, ready, persist } = usePlanningWorkspace(account);
  const [data, setData] = useState<{
      calendars: UserCalendar[];
      subscription: { id: string; token: string };
      author: {
        nickname?: string;
      };
    } | null>(null),
    [message, setMessage] = useActionNotice(),
    [loadError, setLoadError] = useState<"missing" | "unavailable" | null>(
      null,
    ),
    [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    const c = new AbortController(),
      url = new URL(location.href),
      id = url.searchParams.get("id"),
      token = id ? linkCapability("calendar", id) : undefined;
    if (!token || !id) {
      queueMicrotask(() => setLoadError("missing"));
      return;
    }
    fetch("/api/calendar/public?" + new URLSearchParams({ id, key: token }), {
      signal: c.signal,
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((body) => {
        if (c.signal.aborted) return;
        const calendars: UserCalendar[] = body.calendars.map((calendar: unknown) =>
          calendarSchema.parse({
            ...(calendar as object),
            kind: "personal",
            updatedAt: new Date().toISOString(),
          }),
        );
        setData({ ...body, calendars, subscription: { id, token } });
        const events = calendars
          .flatMap((calendar) => calendar.events)
          .sort((a, b) => a.start.localeCompare(b.start));
        const today = newYorkDate();
        if (calendars.some((calendar) => isOfficialCalendar(calendar.id))) {
          const next = events.find((event) => event.start >= today);
          const active = events.some((event) => eventInDateRange(event, today, today));
          setWeek(monday(active ? today : (next ?? events.at(-1))?.start.slice(0, 10) ?? today));
        } else if (events.length) {
          setWeek(monday(events[0].start.slice(0, 10)));
        }
        setSelected(calendars.map((calendar: UserCalendar) => calendar.id));
      })
      .catch(() => {
        if (!c.signal.aborted) setLoadError("unavailable");
      });
    return () => c.abort();
    // The capability belongs to this page URL. Locale changes do not repeat requests.
  }, []);
  return (
    <>
      <AppHeader />
      <AppShell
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
          {!!data?.calendars.length && (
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
          )}
        </header>
        {data && (
          <section className="mb-4 rounded-xl border border-border bg-card p-4">
            <CalendarSubscription {...data.subscription} locale={locale} />
          </section>
        )}
        {data && !account && (
          <p>
            {t(
              "Sign in to sync your calendars across devices.",
              "登录后可在不同设备间同步日历。",
            )}{" "}
            <Link href="/account">{t("Account", "登录 / 注册")}</Link>
          </p>
        )}
        {!data ? (
          <section className="max-w-xl rounded-xl border border-border bg-card p-6">
            <p role="status">
              {loadError === "missing"
                ? t(
                    "The sharing link is incomplete. Open the full link from its owner.",
                    "分享链接不完整，请打开分享者提供的完整链接。",
                  )
                : loadError
                  ? t(
                      "This calendar is unavailable. Its link may have expired or been revoked.",
                      "无法查看此日历，分享链接可能已过期或被撤销。",
                    )
                  : t("Loading shared calendars…", "正在加载分享的日历…")}
            </p>
            {loadError && (
              <Link
                className="mt-3 inline-flex min-h-11 items-center font-semibold text-primary underline"
                href="/calendar"
              >
                {t("Go to my calendar", "返回我的日历")}
              </Link>
            )}
          </section>
        ) : !data.calendars.length ? (
          <section className="max-w-xl rounded-xl border border-border bg-card p-6">
            <p>{t("No calendars in this share.", "此分享中没有日历。")}</p>
            <Link
              className="mt-3 inline-flex min-h-11 items-center text-primary underline"
              href="/calendar"
            >
              {t("Go to my calendar", "返回我的日历")}
            </Link>
          </section>
        ) : (
          <>
            <p role="status">{message}</p>
            <div className="ui-components-calendar-calendar-layout grid h-[clamp(440px,_calc(100dvh_-_280px),_1000px)] min-h-0 grid-cols-[250px_minmax(0,_1fr)] items-stretch gap-6 max-[800px]:h-auto max-[800px]:grid-cols-[minmax(0,_1fr)] max-[800px]:gap-3.5">
              <aside className="grid min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [grid-auto-rows:max-content] gap-2.5 overflow-y-auto [overscroll-behavior:contain] p-[2px_5px_2px_2px] content-[start] max-[800px]:static max-[800px]:flex max-[800px]:items-start max-[800px]:overflow-x-auto max-[800px]:overflow-y-hidden max-[800px]:pb-[5px]">
                {data?.calendars.map((calendar) => (
                  <section
                    className="ui-components-calendar-calendar-calendar relative w-full min-w-0 shrink-0 overflow-hidden rounded-[12px] bg-card text-left [border:1px_solid_var(--line)] max-[800px]:flex-[0_0_min(210px,78%)]"
                    key={calendar.id}
                  >
                    <label className="grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1.5 p-2.5 text-control">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-5 shrink-0 accent-primary"
                        checked={selected.includes(calendar.id)}
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked
                              ? [...current, calendar.id]
                              : current.filter((id) => id !== calendar.id),
                          )
                        }
                      />
                      <span className="min-w-0 wrap-anywhere">
                        <strong>{calendar.title}</strong>
                        {calendar.description && (
                          <small className="block text-meta text-muted-foreground">
                            {calendar.description}
                          </small>
                        )}
                      </span>
                      <span className="col-span-full"><CalendarPreview events={calendar.events} locale={locale} /></span>
                    </label>
                  </section>
                ))}
              </aside>
              <section className="ui-components-calendar-calendar-content min-h-0 min-w-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [scrollbar-gutter:stable] overflow-auto [overscroll-behavior:contain] rounded-[14px] bg-card p-5 [border:1px_solid_var(--line)] max-[800px]:max-h-[max(440px,_calc(100dvh_-_180px))] max-[800px]:p-3">
                <div className="ui-components-calendar-calendar-toolbar mb-4.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="ui-components-calendar-calendar-actions flex flex-wrap items-center gap-2">
                    <button
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                      onClick={() => setWeek(shift(week, -7))}
                    >
                      {t("Previous week", "上一周")}
                    </button>
                    <span className="text-meta tabular-nums text-muted-foreground">{week}</span>
                    <button
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                      onClick={() => setWeek(shift(week, 7))}
                    >
                      {t("Next week", "下一周")}
                    </button>
                  </div>
                </div>
                {data.calendars.every((calendar) => !calendar.events.length) ? (
                  <p className="py-8 text-center text-muted-foreground">
                    {t(
                      "These calendars have no events.",
                      "这些日历中还没有日程。",
                    )}
                  </p>
                ) : (
                  <CalendarWeek
                    locale={locale}
                    dates={Array.from({ length: 7 }, (_, i) => shift(week, i))}
                    onEvent={(event, opener) => {
                      const rect = opener.getBoundingClientRect();
                      setPreview({ event, opener, readOnly: true, left: rect.left, top: rect.bottom });
                    }}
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
                )}
              </section>
            </div>
          </>
        )}
        <EventDetails preview={preview} locale={locale} onClose={() => setPreview(null)} />
      </AppShell>
      <AppFooter />
    </>
  );
}
