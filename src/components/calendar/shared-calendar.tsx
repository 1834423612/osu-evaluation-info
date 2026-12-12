"use client";
import { useActionNotice } from "@/hooks/use-action-notice";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { CalendarArtwork } from "./calendar-artwork";
import { DateField } from "./date-field";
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
  const [week, setWeek] = useState(() => monday(newYorkDate()));
  const subscription = useRef<HTMLElement>(null);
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
        const calendars: UserCalendar[] = body.calendars.map(
          (calendar: unknown) =>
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
          const active = events.some((event) =>
            eventInDateRange(event, today, today),
          );
          setWeek(
            monday(
              active
                ? today
                : ((next ?? events.at(-1))?.start.slice(0, 10) ?? today),
            ),
          );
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
        className="ui-components-calendar-calendar-root rr-block text-foreground"
        data-telemetry-private
        data-analytics-area="calendar_shared"
      >
        <PageHeader
          className="ui-components-calendar-calendar-top mb-3 sm:mb-4"
          title={
            <span className="flex items-center gap-3">
              <CalendarArtwork />
              {t("Shared calendars", "分享的日历")}
            </span>
          }
          description={
            data?.author.nickname ? (
              <span className="wrap-anywhere">
                {t("Shared by", "分享者")} {data.author.nickname}
              </span>
            ) : undefined
          }
          actions={
            !!data?.calendars.length && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    subscription.current?.focus({ preventScroll: true });
                    subscription.current?.scrollIntoView({ block: "center" });
                  }}
                >
                  <Iconify iconify="lucide:link2" size={15} />
                  {t("Subscribe", "订阅日历")}
                </Button>
                <Button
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
                        calendars: [
                          ...(plan.schedule.calendars ?? []),
                          ...copies,
                        ],
                      },
                    }));
                    if (await persist())
                      setMessage(t("Calendars copied", "已复制日历"));
                    else setMessage(t("Storage unavailable", "存储暂不可用"));
                  }}
                >
                  <Iconify iconify="lucide:copy" size={15} />
                  {t("Copy selected calendars", "复制选中的日历")}
                </Button>
              </>
            )
          }
        />
        {data && !account && (
          <p className="mb-4 text-meta text-muted-foreground [&_a]:font-medium [&_a]:text-primary [&_a]:hover:underline">
            {t(
              "Sign in to sync your calendars across devices.",
              "登录后可在不同设备间同步日历。",
            )}{" "}
            <Link href="/account">{t("Account", "登录 / 注册")}</Link>
          </p>
        )}
        {!data ? (
          <section className="max-w-xl border-y border-border py-6">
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
          <section className="max-w-xl border-y border-border py-6">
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
            <p
              role="status"
              className="mb-2 text-control font-medium empty:hidden"
            >
              {message}
            </p>
            <div className="mb-2 flex flex-wrap items-center gap-x-3 border-t border-border pt-2 text-meta text-muted-foreground">
              <span className="me-auto tabular-nums" aria-live="polite">
                {selected.length} / {data.calendars.length}{" "}
                {t("selected", "个已选")}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setSelected(data.calendars.map((item) => item.id))
                }
              >
                {t("Select all", "全选")}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
                {t("Clear selection", "清除选择")}
              </Button>
            </div>
            <div className="ui-components-calendar-calendar-layout grid h-[clamp(440px,_calc(100dvh_-_280px),_1000px)] min-h-0 grid-cols-[250px_minmax(0,_1fr)] items-stretch gap-6 max-[800px]:h-auto max-[800px]:grid-cols-[minmax(0,_1fr)] max-[800px]:gap-3.5">
              <aside className="grid min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [grid-auto-rows:max-content] gap-2.5 overflow-y-auto [overscroll-behavior:contain] p-[2px_5px_2px_2px] content-[start] max-[800px]:static max-[800px]:flex max-[800px]:items-start max-[800px]:overflow-x-auto max-[800px]:overflow-y-hidden max-[800px]:pb-[5px]">
                {data?.calendars.map((calendar) => (
                  <section
                    className="ui-components-calendar-calendar-calendar relative w-full min-w-0 shrink-0 overflow-hidden border-y border-border text-left has-checked:border-[#28675e] has-checked:bg-[#eff7f2] max-[800px]:flex-[0_0_min(210px,78%)]"
                    key={calendar.id}
                  >
                    <label className="grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1.5 p-2.5 text-control">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-5 shrink-0 accent-[#28675e]"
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
                      <span className="col-span-full">
                        <CalendarPreview
                          events={calendar.events}
                          locale={locale}
                        />
                      </span>
                    </label>
                  </section>
                ))}
              </aside>
              <section className="ui-components-calendar-calendar-content min-h-0 min-w-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [scrollbar-gutter:stable] overflow-auto [overscroll-behavior:contain] border-s border-border bg-card px-4 max-[800px]:max-h-[max(440px,_calc(100dvh_-_180px))] max-[800px]:border-0 max-[800px]:px-0">
                <div className="ui-components-calendar-calendar-toolbar mb-4.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="ui-components-calendar-calendar-actions flex flex-wrap items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("Previous week", "上一周")}
                      onClick={() => setWeek(shift(week, -7))}
                    >
                      <Iconify iconify="lucide:chevron-left" size={15} />
                    </Button>
                    <DateField
                      locale={locale}
                      label={t("Jump to date", "跳转至日期")}
                      value={week}
                      rangeLabel={`${week} — ${shift(week, 6).slice(5)}`}
                      onChange={(date) => setWeek(monday(date))}
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("Next week", "下一周")}
                      onClick={() => setWeek(shift(week, 7))}
                    >
                      <Iconify iconify="lucide:chevron-right" size={15} />
                    </Button>
                  </div>
                </div>
                {!selected.length ? (
                  <p className="py-8 text-center text-control text-muted-foreground">
                    {t(
                      "Select a calendar to preview its events.",
                      "请选择日历预览日程。",
                    )}
                  </p>
                ) : data.calendars.every(
                    (calendar) => !calendar.events.length,
                  ) ? (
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
                      setPreview({
                        event,
                        opener,
                        readOnly: true,
                        left: rect.left,
                        top: rect.bottom,
                      });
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
        {data && (
          <section
            ref={subscription}
            tabIndex={-1}
            aria-label={t("Subscribe", "订阅日历")}
            className="mt-5 scroll-mt-32 border-t border-border py-4 focus-visible:outline-2 focus-visible:outline-primary"
          >
            <CalendarSubscription {...data.subscription} locale={locale} />
          </section>
        )}
        <EventDetails
          preview={preview}
          locale={locale}
          onClose={() => setPreview(null)}
        />
      </AppShell>
      <AppFooter />
    </>
  );
}
