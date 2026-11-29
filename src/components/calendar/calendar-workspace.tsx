"use client";
import { cn } from "@/lib/utils";
import { EventDetails, type CalendarEventPreview } from "./event-details";
import { useActionNotice } from "@/hooks/use-action-notice";
import { FeatureSyncStatus } from "@/components/sync/feature-sync-status";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useMemo,
  useCallback,
  type CSSProperties,
} from "react";
import {
  Iconify,
  CalendarDays,
  BookOpen,
  GraduationCap,
  Star,
  ShieldCheck,
} from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import {
  planningScope,
  subscribePlanningScope,
} from "@/lib/planning/client-sync";
import { usePlanningWorkspace } from "@/components/planning/use-planning-workspace";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { CalendarPreview } from "./calendar-preview";
import { CalendarShare } from "./calendar-share";
import { CalendarWeek } from "./calendar-week";
import { CalendarMonth } from "./calendar-month";
import { CalendarSettings } from "./calendar-settings";
import { CalendarEventEditor } from "./event-editor";
import {
  calendarSchema,
  combinedEvents,
  applyCalendarRefresh,
  availableSourceIds,
  type UserCalendar,
  type CalendarEvent,
} from "@/lib/calendar/model";
import { parseCalendar, exportCalendar } from "@/lib/calendar/ical";
import { semesterFingerprint } from "@/lib/calendar/schedules";
import type { AcademicDay } from "@/lib/calendar/academic";
import {
  academicEvents,
  academicForCalendar,
  officialCalendars,
  isOfficialCalendar,
} from "@/lib/calendar/academic";
import { browserUuid } from "@/lib/uuid";
import { newYorkDate, eventInDateRange } from "@/lib/calendar/dates";
import { eventColors, calendarTimeBounds } from "@/lib/calendar/week";
import {
  activeSharedCalendarIds,
  type CalendarShareStatus,
} from "@/lib/calendar/presentation";
type CalendarDraft = UserCalendar & {
  editorSession: string;
  existing: boolean;
};
const dateString = (date: Date) => date.toISOString().slice(0, 10);
function monday(date: string) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return dateString(d);
}
const shift = (date: string, days: number) =>
  dateString(new Date(Date.parse(date + "T12:00:00Z") + days * 86400000));
export function CalendarWorkspace() {
  const { locale } = usePreferences(),
    t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  const { plan, setPlan, ready, storageError, persist } =
    usePlanningWorkspace(account);
  const [academic, setAcademic] = useState<AcademicDay[]>([]);
  const [academicStatus, setAcademicStatus] = useState("loading");
  const [academicUpdated, setAcademicUpdated] = useState<string | null>(null);
  const [academicRetry, setAcademicRetry] = useState(0);
  const privateCalendars = useMemo(
    () => plan.schedule.calendars ?? [],
    [plan.schedule.calendars],
  );
  const calendars = useMemo(
    () => [...privateCalendars, ...officialCalendars(academic, locale)],
    [privateCalendars, academic, locale],
  );
  const [selectedId, setSelectedId] = useState("");
  const selected = calendars.find((c) => c.id === selectedId) ?? calendars[0];
  const simulationSelected = selected?.kind === "simulation";
  const simulationCalendars = useMemo(
    () => privateCalendars.filter((calendar) => calendar.kind === "simulation"),
    [privateCalendars],
  );
  const comparisonBounds = useMemo(
    () =>
      simulationSelected
        ? calendarTimeBounds(
            simulationCalendars
              .filter(
                (calendar) =>
                  calendar.term === selected?.term &&
                  calendar.campus === selected?.campus,
              )
              .flatMap((calendar) => calendar.events),
          )
        : undefined,
    [simulationSelected, simulationCalendars, selected?.term, selected?.campus],
  );
  const contentRef = useRef<HTMLElement>(null);
  const officialSelected =
    !!selected &&
    (selected.kind === "official" || isOfficialCalendar(selected.id));
  const [week, setWeek] = useState(() => monday(newYorkDate()));
  const [view, setView] = useState("week");
  const navigate = useCallback(
    (offset: number) => {
      setWeek((current) =>
        officialSelected && view !== "week"
          ? new Date(
              Date.UTC(
                Number(current.slice(0, 4)),
                Number(current.slice(5, 7)) - 1 + offset,
                1,
              ),
            )
              .toISOString()
              .slice(0, 10)
          : shift(current, offset * 7),
      );
    },
    [officialSelected, view],
  );
  const cycleSimulation = useCallback(
    (direction: number) => {
      const index = simulationCalendars.findIndex(
        (calendar) => calendar.id === selected?.id,
      );
      const next =
        simulationCalendars[
          (index + direction + simulationCalendars.length) %
            simulationCalendars.length
        ];
      if (!next) return;
      setSelectedId(next.id);
      setView("week");
      contentRef.current?.scrollTo({ top: 0 });
    },
    [simulationCalendars, selected?.id],
  );
  useEffect(() => {
    if (!ready || !selected) return;
    const navigateKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !["ArrowLeft", "ArrowRight"].includes(event.key)
      )
        return;
      const target =
        event.target instanceof Element ? event.target : document.activeElement;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="combobox"], [role="listbox"], [role="slider"], [role="spinbutton"], [role="radiogroup"], [role="tablist"], [role="menu"], [role="checkbox"], [role="radio"], [role="searchbox"]',
        ) ||
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]',
        )
      )
        return;
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      if (
        simulationSelected &&
        view === "week" &&
        simulationCalendars.length > 1
      )
        cycleSimulation(direction);
      else navigate(direction);
    };
    window.addEventListener("keydown", navigateKey);
    return () => window.removeEventListener("keydown", navigateKey);
  }, [
    ready,
    selected,
    simulationSelected,
    view,
    simulationCalendars.length,
    cycleSimulation,
    navigate,
  ]);
  const [message, setMessage] = useActionNotice();
  const [eventPreview, setEventPreview] = useState<CalendarEventPreview | null>(
    null,
  );
  function previewEvent(event: CalendarEvent, anchor?: HTMLElement) {
    const rect = anchor?.getBoundingClientRect();
    setEventPreview({
      event,
      opener: anchor,
      readOnly: calendars.some(
        (calendar) =>
          calendar.kind === "feed" &&
          calendar.events.some((item) =>
            calendar.id === selected?.id
              ? item.id === event.id
              : JSON.stringify([calendar.id, item.id]) === event.id,
          ),
      ),
      left: rect?.left ?? innerWidth / 2,
      top: rect?.bottom ?? 120,
    });
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [shareTarget, setShareTarget] = useState<{
    id: string;
    account: typeof account;
  } | null>(null);
  const shareCalendar =
    shareTarget?.account === account
      ? privateCalendars.find(
          (calendar) =>
            calendar.id === shareTarget.id &&
            calendar.kind !== "official" &&
            !isOfficialCalendar(calendar.id),
        )
      : undefined;
  const [shareSnapshot, setShareSnapshot] = useState<{
    account: typeof account;
    links: CalendarShareStatus[];
  }>({ account: null, links: [] });
  const shareGeneration = useRef(0);
  const updateShares = useCallback(
    (links: CalendarShareStatus[]) => {
      if (planningScope() !== account) return;
      shareGeneration.current++;
      setShareSnapshot({ account, links });
    },
    [account],
  );
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    const load = () => {
      const request = ++shareGeneration.current;
      fetch("/api/calendar/links", {
        signal: controller.signal,
        cache: "no-store",
      })
        .then((response) => (response.ok ? response.json() : Promise.reject()))
        .then((data) => {
          if (controller.signal.aborted || request !== shareGeneration.current)
            return;
          setShareSnapshot({
            account,
            links: data.links.map(
              ({ calendarIds, expiresAt }: CalendarShareStatus) => ({
                calendarIds,
                expiresAt,
              }),
            ),
          });
        })
        .catch(() => {
          if (!controller.signal.aborted && request === shareGeneration.current)
            setShareSnapshot({ account, links: [] });
        });
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      controller.abort();
      window.removeEventListener("focus", load);
    };
  }, [account]);
  const sharedIds = useMemo(
    () =>
      account && shareSnapshot.account === account
        ? activeSharedCalendarIds(
            shareSnapshot.links,
            privateCalendars.map((c) => c.id),
            now,
          )
        : new Set<string>(),
    [account, shareSnapshot, privateCalendars, now],
  );
  useEffect(() => {
    if (!account || shareSnapshot.account !== account) return;
    const nextExpiry = Math.min(
      ...shareSnapshot.links
        .map((link) => (link.expiresAt ? Date.parse(link.expiresAt) : Infinity))
        .filter((expiry) => expiry > now),
    );
    if (!Number.isFinite(nextExpiry)) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(2147483647, Math.max(0, nextExpiry - Date.now() + 1)),
    );
    return () => clearTimeout(timer);
  }, [account, shareSnapshot, now]);
  const [removal, setRemoval] = useState<{
    id: string;
    account: typeof account;
  } | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const removingCalendar =
    removal?.account === account
      ? privateCalendars.find(
          (calendar) =>
            calendar.id === removal.id &&
            calendar.kind !== "official" &&
            !isOfficialCalendar(calendar.id),
        )
      : undefined;
  const [editor, setEditor] = useState<CalendarDraft | null>(null);
  const [editorBaseline, setEditorBaseline] = useState("");
  const [creating, setCreating] = useState(false);
  const [officialEvent, setOfficialEvent] = useState<CalendarEvent | null>(
    null,
  );
  const [feed, setFeed] = useState(false),
    [feedUrl, setFeedUrl] = useState("");
  const [eventEditor, setEventEditor] = useState<CalendarEvent | null>(null);
  const [eventDirty, setEventDirty] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/calendar/academic", { signal: c.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!c.signal.aborted) {
          setAcademic(d.days);
          setAcademicUpdated(d.fetchedAt);
          setAcademicStatus(d.days?.length ? "ready" : "empty");
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setAcademicStatus("error");
      });
    return () => c.abort();
  }, [academicRetry]);
  function save(calendar: UserCalendar) {
    if (calendar.kind === "official" || isOfficialCalendar(calendar.id))
      return false;
    try {
      const value = calendarSchema.parse({
        ...calendar,
        sourceIds: availableSourceIds(calendar, calendars),
        updatedAt: new Date().toISOString(),
      });
      setPlan((p) => {
        if (
          (p.schedule.calendars ?? []).filter((c) => c.id !== value.id)
            .length >= 40
        )
          throw Error("capacity");
        return {
          ...p,
          schedule: {
            ...p.schedule,
            calendars: [
              ...(p.schedule.calendars ?? []).filter((c) => c.id !== value.id),
              value,
            ],
          },
        };
      });
      setSelectedId(value.id);
      return true;
    } catch {
      setMessage(
        t(
          "Check event dates or calendar capacity (40 calendars).",
          "请检查日程日期或日历数量上限（40 个）。",
        ),
      );
      return false;
    }
  }
  function openCalendar(calendar: UserCalendar, existing = false) {
    if (calendar.kind === "official" || isOfficialCalendar(calendar.id)) return;
    const draft = {
      ...structuredClone(calendar),
      editorSession: browserUuid(),
      existing,
    };
    setEditorBaseline(JSON.stringify(draft));
    setEditor(draft);
  }
  async function removeCalendar(id: string) {
    if (
      planningScope() !== account ||
      isOfficialCalendar(id) ||
      !privateCalendars.some(
        (calendar) => calendar.id === id && calendar.kind !== "official",
      )
    )
      throw Error("calendar");
    setPlan((current) => ({
      ...current,
      schedule: {
        ...current.schedule,
        calendars: current.schedule.calendars?.filter(
          (calendar) => calendar.id !== id,
        ),
      },
    }));
    if (!(await persist())) throw Error("storage");
  }
  function editEvent(event: CalendarEvent, copyFeed = false) {
    if (event.id.startsWith("official-")) {
      setOfficialEvent(event);
      return;
    }
    const owner = calendars.find((calendar) =>
      calendar.events.some((item) =>
        calendar.id === selected?.id
          ? item.id === event.id
          : JSON.stringify([calendar.id, item.id]) === event.id,
      ),
    );
    const original = owner?.events.find(
      (item) =>
        item.id === event.id ||
        JSON.stringify([owner.id, item.id]) === event.id,
    );
    if (owner && original && (owner.kind !== "feed" || copyFeed)) {
      setEventDirty(false);
      setSelectedId(owner.id);
      setEventEditor(structuredClone(original));
    }
  }
  function create(kind: UserCalendar["kind"] = "personal") {
    const draft = calendarSchema.parse({
      id: browserUuid(),
      kind,
      title:
        kind === "combined"
          ? t("Combined calendar", "组合日历")
          : t("My calendar", "我的日程"),
      events: [],
      updatedAt: new Date().toISOString(),
    });
    setCreating(false);
    openCalendar(draft);
  }
  async function remote(url: string, existing?: UserCalendar) {
    if (busy.current) return;
    busy.current = true;
    const requestAccount = account;
    setMessage(t("Refreshing calendar…", "正在更新日历…"));
    try {
      const response = await fetch("/api/calendar/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!response.ok)
        throw Error(response.status === 401 ? "account" : "feed");
      const data = await response.json();
      if (planningScope() !== requestAccount) return;
      const calendar = calendarSchema.parse({
        ...existing,
        id: existing?.id ?? browserUuid(),
        kind: "feed",
        title: existing?.title ?? t("Subscribed calendar", "订阅日历"),
        feedUrl: url.replace(/^webcal:/i, "https:"),
        events: data.events,
        refreshedAt: data.refreshedAt,
        updatedAt: data.refreshedAt,
      });
      setPlan((p) => {
        const live = p.schedule.calendars?.find(
          (item) => item.id === calendar.id,
        );
        if (existing && (!live || live.feedUrl !== existing.feedUrl)) return p;
        return {
          ...p,
          schedule: {
            ...p.schedule,
            calendars: [
              ...(p.schedule.calendars ?? []).filter(
                (item) => item.id !== calendar.id,
              ),
              live ? applyCalendarRefresh(live, calendar) : calendar,
            ],
          },
        };
      });
      setSelectedId(calendar.id);
      setFeed(false);
      setFeedUrl("");
      if (await persist()) setMessage(t("Calendar updated", "日历已更新"));
    } catch (error) {
      setMessage(
        error instanceof Error && error.message === "account"
          ? t(
              "Sign in to refresh remote calendars. You can import an ICS file locally.",
              "登录后可更新远程日历，也可先导入本地 ICS 文件。",
            )
          : t(
              "Could not refresh. Previous events were kept.",
              "更新失败，已保留原有日程。",
            ),
      );
    } finally {
      busy.current = false;
    }
  }
  const feedAttempt = useRef(new Map<string, number>());
  useEffect(() => {
    if (!account || busy.current) return;
    const staleFeed = calendars.find(
      (calendar) =>
        calendar.feedUrl &&
        (!calendar.refreshedAt ||
          now - Date.parse(calendar.refreshedAt) > 3600000) &&
        now - (feedAttempt.current.get(calendar.id) ?? 0) > 3600000,
    );
    if (staleFeed) {
      feedAttempt.current.set(staleFeed.id, now);
      void remote(staleFeed.feedUrl!, staleFeed);
    }
    // Each stored feed is refreshed once per mounted workspace after its freshness interval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendars, account, now]);
  const events = selected ? combinedEvents(calendars, selected) : [];
  const initialCalendar = useRef("");
  const previousCalendar = useRef<UserCalendar | undefined>(undefined);
  useEffect(() => {
    const key = account + "|" + (selected?.id ?? "");
    if (!ready || !selected || initialCalendar.current === key) return;
    initialCalendar.current = key;
    const previous = previousCalendar.current;
    previousCalendar.current = selected;
    if (
      previous?.kind === "simulation" &&
      selected.kind === "simulation" &&
      previous.term === selected.term &&
      previous.campus === selected.campus
    ) {
      queueMicrotask(() => setView("week"));
      return;
    }
    if (isOfficialCalendar(selected.id)) {
      queueMicrotask(() => {
        setView("month");
        setWeek(newYorkDate());
      });
      return;
    }
    const today = newYorkDate(),
      all = combinedEvents(calendars, selected);
    queueMicrotask(() => setView("week"));
    if (
      !all.some(
        (event) =>
          event.start.slice(0, 10) <= today && event.end.slice(0, 10) >= today,
      )
    ) {
      const first =
        all.find((event) => event.end.slice(0, 10) >= today) ?? all.at(-1);
      queueMicrotask(() =>
        setWeek(monday(first ? first.start.slice(0, 10) : today)),
      );
    }
  }, [ready, selected, calendars, account]);
  const weekStart = monday(week);
  const dates = Array.from({ length: 7 }, (_, i) => shift(weekStart, i));
  const officialEvents = selected?.includeAcademic
    ? academicEvents(academic)
    : [];
  const eventDate = (event: CalendarEvent) =>
    event.allDay
      ? event.start
      : new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/New_York",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(event.start));
  const rangeStart =
    officialSelected && view !== "week" ? week.slice(0, 7) + "-01" : weekStart;
  const rangeEnd =
    officialSelected && view !== "week"
      ? new Date(
          Date.UTC(Number(week.slice(0, 4)), Number(week.slice(5, 7)), 0),
        )
          .toISOString()
          .slice(0, 10)
      : dates[6];
  const allEvents = [
    ...new Map(
      [...events, ...officialEvents].map((event) => [event.id, event]),
    ).values(),
  ];
  const visible = allEvents.filter((event) =>
    eventInDateRange(event, rangeStart, rangeEnd),
  );
  const colors = eventColors(allEvents);
  const stale =
    selected?.kind === "simulation" &&
    selected.term &&
    selected.fingerprint !== semesterFingerprint(plan, selected.term);
  function download() {
    if (!selected) return;
    const url = URL.createObjectURL(
      new Blob(
        [
          exportCalendar(
            selected.title,
            [
              ...events,
              ...academicForCalendar(selected, events, academic).filter(
                (event) => !events.some((item) => item.id === event.id),
              ),
            ].map((event) => ({
              ...event,
              reminders: event.reminders ?? selected.reminders,
            })),
            selected.id,
          ),
        ],
        {
          type: "text/calendar;charset=utf-8",
        },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "calendar.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <AppHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="ui-components-calendar-calendar-root rr-block m-auto w-full max-w-370 p-[30px_24px_60px] text-foreground max-[800px]:p-[22px_12px] [&[data-simulation='true']]:pt-5 [&[data-simulation='true']]:pb-5 max-[800px]:[&[data-simulation='true']]:pt-4"
        data-telemetry-private
        data-analytics-area="calendar"
        data-simulation={simulationSelected || undefined}
      >
        <header
          className={cn(
            "ui-components-calendar-calendar-top mb-6 flex flex-wrap items-center justify-between gap-4",
            simulationSelected && "mb-3",
          )}
        >
          <div>
            <h1 className="mt-0 mb-2 flex items-center gap-2.5 text-page-title tracking-[-0.025em]">
              <CalendarDays size={26} /> {t("My calendars", "我的日程")}
            </h1>
            <p
              className={cn(
                "m-0 text-control text-muted-foreground",
                simulationSelected && "hidden",
              )}
            >
              {t(
                "Classes, deadlines and academic dates",
                "课程、作业截止与学校重要日期",
              )}
            </p>
          </div>
          <div className="ui-components-calendar-calendar-actions flex flex-wrap gap-2">
            <FeatureSyncStatus feature="calendars" locale={locale} />
            <Button
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                simulationSelected &&
                  "max-[800px]:px-2 max-[800px]:py-1.5 max-[800px]:text-meta",
              )}
              variant="outline"
              onClick={() => setCreating(true)}
              disabled={!ready}
            >
              <Iconify iconify="lucide:plus" size={15} />
              {t("New calendar", "新建日历")}
            </Button>
            <Button
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                simulationSelected &&
                  "max-[800px]:px-2 max-[800px]:py-1.5 max-[800px]:text-meta",
              )}
              variant="outline"
              onClick={() => upload.current?.click()}
            >
              <Iconify iconify="lucide:upload" size={15} />
              {t("Import ICS", "导入 ICS")}
            </Button>
            <Button
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                simulationSelected &&
                  "max-[800px]:px-2 max-[800px]:py-1.5 max-[800px]:text-meta",
              )}
              variant="outline"
              onClick={() => setFeed(true)}
            >
              <Iconify iconify="lucide:link2" size={15} />
              {t("Subscribe", "订阅日历")}
            </Button>
            <Button
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                simulationSelected &&
                  "max-[800px]:px-2 max-[800px]:py-1.5 max-[800px]:text-meta",
              )}
              variant="outline"
              onClick={() => create("combined")}
            >
              <Iconify iconify="lucide:layers" size={15} />
              {t("Combine", "组合日历")}
            </Button>
          </div>
        </header>
        <input
          className="focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
          hidden
          ref={upload}
          type="file"
          accept=".ics,text/calendar"
          onChange={async (e) => {
            const importAccount = planningScope();
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              if (file.size > 2 * 1024 * 1024) throw Error();
              const calendar = calendarSchema.parse({
                id: browserUuid(),
                kind: "personal",
                title: t("Imported calendar", "导入的日历"),
                events: await parseCalendar(await file.text()),
                updatedAt: new Date().toISOString(),
              });
              if (planningScope() !== importAccount) return;
              const existing = calendars.find(
                (item) =>
                  JSON.stringify(item.events) ===
                  JSON.stringify(calendar.events),
              );
              if (existing) {
                setSelectedId(existing.id);
                setMessage(
                  t("This calendar is already imported", "此日历已导入"),
                );
                return;
              }
              if (!save(calendar) || !(await persist())) return;
              if (calendar.events[0])
                setWeek(monday(calendar.events[0].start.slice(0, 10)));
              setMessage(t("Calendar imported", "日历已导入"));
            } catch {
              setMessage(
                t(
                  "Could not read this calendar (maximum 2 MB).",
                  "日历无法读取，文件上限为 2 MB。",
                ),
              );
            }
          }}
        />
        {(message || storageError) && (
          <p
            className="course-credits preview-summary-label helper-text text-meta text-muted-foreground"
            role="status"
          >
            {storageError
              ? t(
                  "Storage unavailable. Export a backup.",
                  "存储暂不可用，请导出备份。",
                )
              : message}
          </p>
        )}
        {!simulationSelected && (
          <div className="mb-4.5 flex flex-wrap items-center gap-2 rounded-[10px] bg-card p-[12px_14px] text-meta [border:1px_solid_var(--line)]">
            <ShieldCheck className="shrink-0 text-[#398675]" size={15} />
            <span>
              {t("Official calendar", "官方校历")} · OSU University Registrar
            </span>
            <small className="text-meta text-muted-foreground">
              {academicStatus === "loading"
                ? t("Loading dates…", "正在加载日期…")
                : academicStatus === "ready"
                  ? `${academic.length} ${t("dates", "项日期")}${academicUpdated ? " · " + t("Updated ", "更新于 ") + new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", { month: "short", day: "numeric" }).format(new Date(academicUpdated)) : ""}`
                  : t("Dates unavailable", "日期暂不可用")}
            </small>
            {academicStatus === "error" || academicStatus === "empty" ? (
              <Button
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                variant="outline"
                onClick={() => {
                  setAcademicStatus("loading");
                  setAcademicRetry((value) => value + 1);
                }}
              >
                {t("Retry", "重新加载")}
              </Button>
            ) : null}
            <a
              className="ml-auto inline-flex items-center gap-1 text-primary no-underline"
              href="https://registrar.osu.edu/academic-calendar/"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("View source", "查看来源")}
              <Iconify iconify="lucide:external-link" size={12} />
            </a>
          </div>
        )}
        <div
          className={cn(
            "ui-components-calendar-calendar-layout grid h-[clamp(440px,_calc(100dvh_-_280px),_1000px)] min-h-0 grid-cols-[250px_minmax(0,_1fr)] items-stretch gap-6 max-[800px]:h-auto max-[800px]:grid-cols-[minmax(0,_1fr)] max-[800px]:gap-3.5",
            simulationSelected &&
              "h-[clamp(440px,_calc(100dvh_-_180px),_1000px)]",
          )}
        >
          <aside
            className="grid min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [grid-auto-rows:max-content] gap-2.5 overflow-y-auto [overscroll-behavior:contain] p-[2px_5px_2px_2px] content-[start] max-[800px]:static max-[800px]:flex max-[800px]:items-start max-[800px]:overflow-x-auto max-[800px]:overflow-y-hidden max-[800px]:pb-[5px]"
            aria-label={t("Calendars", "日历清单")}
          >
            {calendars.map((c) => {
              const official =
                c.kind === "official" || isOfficialCalendar(c.id);
              const items = combinedEvents(calendars, c);
              const Icon = official
                ? ShieldCheck
                : {
                    calendar: CalendarDays,
                    book: BookOpen,
                    graduation: GraduationCap,
                    star: Star,
                  }[c.icon];
              return (
                <div
                  key={c.id}
                  className={cn(
                    "ui-components-calendar-calendar-calendar group/calendar-card relative w-full min-w-0 shrink-0 overflow-hidden rounded-[12px] bg-card text-left [--card-action-size:28px] [--card-gap:7px] [--card-meta-height:40px] [--card-padding:12px] [--card-preview-height:68px] [--card-title-height:36px] [border:1px_solid_var(--line)] max-[800px]:flex-[0_0_170px] max-[800px]:[--card-gap:6px] max-[800px]:[--card-meta-height:40px] max-[800px]:[--card-padding:10px] max-[800px]:[--card-preview-height:65px] [&[data-active='true']]:[border-color:var(--calendar-color,_var(--primary))] [&[data-active='true']]:[background:color-mix(_in_srgb,_var(--calendar-color,_var(--primary))_4%,_var(--surface)_)] [&[data-color='amber']]:[--calendar-color:#b0883a] [&[data-color='blue']]:[--calendar-color:#4784bb] [&[data-color='mint']]:[--calendar-color:#398675] [&[data-color='rose']]:[--calendar-color:#bd5777] [&[data-color='violet']]:[--calendar-color:#8b69b0] [&[data-official='true']]:[border-color:color-mix(in_srgb,_#398675_30%,_var(--line))] [@media_(hover:_none),_(pointer:_coarse)]:[--card-action-size:44px] [@media_(hover:_none),_(pointer:_coarse)]:[--card-meta-height:40px]",
                    !official &&
                      "grid grid-cols-[minmax(0,_1fr)_calc(var(--card-action-size)_+_8px)]",
                  )}
                  data-calendar-id={c.id}
                  data-active={c.id === selected?.id}
                  data-color={c.color}
                  data-official={official || undefined}
                >
                  <Button
                    variant="outline"
                    type="button"
                    className="ui-components-calendar-calendar-calendarSelect grid h-auto w-full min-w-0 cursor-pointer grid-cols-[minmax(0,_1fr)] grid-rows-[var(--card-title-height)_var(--card-preview-height)_var(--card-meta-height)] items-stretch justify-stretch gap-[var(--card-gap)] rounded-[inherit] border-0 bg-transparent p-[var(--card-padding)] text-left text-meta whitespace-normal text-inherit no-underline hover:bg-[color-mix(in_srgb,var(--calendar-color,var(--primary))_5%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-primary"
                    aria-pressed={c.id === selected?.id}
                    onClick={() => {
                      setSelectedId(c.id);
                      if (
                        simulationSelected &&
                        c.kind === "simulation" &&
                        selected.term === c.term &&
                        selected.campus === c.campus
                      ) {
                        setView("week");
                        contentRef.current?.scrollTo({ top: 0 });
                        return;
                      }
                      const today = newYorkDate();
                      const next =
                        items.find(
                          (event) => event.end.slice(0, 10) >= today,
                        ) ?? items.at(-1);
                      setView(official ? "month" : "week");
                      setWeek(
                        official
                          ? today
                          : next
                            ? monday(next.start.slice(0, 10))
                            : monday(today),
                      );
                    }}
                  >
                    <strong className="m-0 flex min-w-0 items-center gap-1.5 text-control leading-[1.3]">
                      <Icon
                        className={cn("shrink-0", official && "text-[#398675]")}
                        size={14}
                        aria-hidden="true"
                      />
                      <span className="line-clamp-2 min-w-0 overflow-hidden leading-[1.3]">
                        {c.title}
                      </span>
                      {sharedIds.has(c.id) && (
                        <span
                          className="ui-components-calendar-calendar-sharedMark inline-flex [flex:0_0_auto] items-center text-primary"
                          role="img"
                          aria-label={t("Shared calendar", "已分享日历")}
                        >
                          <Iconify
                            iconify="lucide:share2"
                            size={12}
                            aria-hidden="true"
                          />
                        </span>
                      )}
                    </strong>
                    <CalendarPreview events={items} />
                    <small className="m-0 min-w-0 overflow-hidden text-meta leading-[1.35] whitespace-normal text-muted-foreground">
                      {items.length} {t("events", "个日程")} ·{" "}
                      {official ? (
                        <span className="inline-flex items-center gap-1 rounded-[5px] p-[3px_6px] text-meta [color:#398675] [background:color-mix(in_srgb,_#398675_7%,_var(--surface))]">
                          {t("Official", "官方")}
                        </span>
                      ) : (
                        {
                          simulation: t("Schedule", "课表"),
                          personal: t("Personal", "个人"),
                          feed: t("Subscription", "订阅"),
                          combined: t("Combined", "组合"),
                          official: t("Official", "官方"),
                        }[c.kind]
                      )}
                    </small>
                  </Button>
                  {!official && (
                    <div
                      className="ui-components-calendar-calendar-cardActions flex min-w-0 flex-col items-center justify-center gap-1 p-1 [@media_(hover:_hover)_and_(pointer:_fine)]:pointer-events-none [@media_(hover:_hover)_and_(pointer:_fine)]:opacity-[0] [@media_(hover:_hover)_and_(pointer:_fine)]:group-focus-within/calendar-card:pointer-events-auto [@media_(hover:_hover)_and_(pointer:_fine)]:group-focus-within/calendar-card:opacity-100 [@media_(hover:_hover)_and_(pointer:_fine)]:group-hover/calendar-card:pointer-events-auto [@media_(hover:_hover)_and_(pointer:_fine)]:group-hover/calendar-card:opacity-100"
                      role="group"
                      aria-label={t("Calendar actions", "日历操作")}
                    >
                      <Button
                        className="inline-flex h-[var(--card-action-size)] w-[var(--card-action-size)] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-card p-0 text-meta text-foreground no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                        variant="outline"
                        type="button"
                        aria-label={t("Edit " + c.title, "编辑 " + c.title)}
                        title={t("Edit calendar", "编辑日历")}
                        onClick={() => openCalendar(c, true)}
                      >
                        <Iconify
                          iconify="lucide:pencil"
                          size={13}
                          aria-hidden="true"
                        />
                      </Button>
                      <Button
                        className="inline-flex h-[var(--card-action-size)] w-[var(--card-action-size)] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-card p-0 text-meta text-foreground no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                        variant="outline"
                        type="button"
                        aria-label={t("Share " + c.title, "分享 " + c.title)}
                        title={t("Share calendar", "分享日历")}
                        onClick={() => setShareTarget({ id: c.id, account })}
                      >
                        <Iconify
                          iconify="lucide:share2"
                          size={13}
                          aria-hidden="true"
                        />
                      </Button>
                      <Button
                        className="inline-flex h-[var(--card-action-size)] w-[var(--card-action-size)] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-card p-0 text-meta text-foreground no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                        variant="outline"
                        type="button"
                        aria-label={t("Remove " + c.title, "移除 " + c.title)}
                        title={t("Remove calendar", "移除日历")}
                        onClick={() => setRemoval({ id: c.id, account })}
                      >
                        <Iconify
                          iconify="lucide:trash2"
                          size={13}
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </aside>
          <section
            ref={contentRef}
            className="ui-components-calendar-calendar-content min-h-0 min-w-0 [scrollbar-width:thin] [scrollbar-color:var(--line)_transparent] [scrollbar-gutter:stable] overflow-auto [overscroll-behavior:contain] rounded-[14px] bg-card p-5 [border:1px_solid_var(--line)] max-[800px]:max-h-[max(440px,_calc(100dvh_-_180px))] max-[800px]:p-3 max-[800px]:data-[simulation=true]:h-[max(520px,_calc(100dvh_-_310px))] max-[800px]:data-[simulation=true]:max-h-none max-[600px]:data-[simulation=true]:h-auto [&[data-simulation='true']]:flex [&[data-simulation='true']]:flex-col [&[data-simulation='true']]:overflow-hidden [&[data-simulation='true']]:p-3"
            data-simulation={
              (simulationSelected && view === "week") || undefined
            }
          >
            {selected ? (
              <>
                <div
                  className={cn(
                    "ui-components-calendar-calendar-toolbar mb-4.5 flex flex-wrap items-center justify-between gap-2.5",
                    simulationSelected && view === "week" && "mb-2 shrink-0",
                  )}
                >
                  <div>
                    <h2 className="m-0 flex items-center gap-[7px] text-section-title">
                      {selected.title}
                      {sharedIds.has(selected.id) && (
                        <span
                          className="ui-components-calendar-calendar-sharedMark inline-flex [flex:0_0_auto] items-center text-primary"
                          role="img"
                          aria-label={t("Shared calendar", "已分享日历")}
                        >
                          <Iconify
                            iconify="lucide:share2"
                            size={14}
                            aria-hidden="true"
                          />
                        </span>
                      )}
                    </h2>
                    <p
                      className={cn(
                        "my-1.5 text-meta text-muted-foreground",
                        simulationSelected &&
                          view === "week" &&
                          "max-h-8 overflow-auto",
                      )}
                    >
                      {selected.description}
                    </p>
                  </div>
                  <div className="ui-components-calendar-calendar-actions flex flex-wrap gap-2">
                    {!officialSelected && (
                      <Button
                        className={cn(
                          "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                          simulationSelected &&
                            view === "week" &&
                            "px-2 py-1.5 text-meta",
                        )}
                        variant="outline"
                        onClick={() =>
                          setShareTarget({ id: selected.id, account })
                        }
                      >
                        <Iconify iconify="lucide:share2" size={14} />
                        {t("Share & subscribe", "分享与订阅")}
                      </Button>
                    )}
                    {!officialSelected && (
                      <Button
                        className={cn(
                          "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                          simulationSelected &&
                            view === "week" &&
                            "px-2 py-1.5 text-meta",
                        )}
                        variant="outline"
                        onClick={() => {
                          openCalendar(selected, true);
                        }}
                      >
                        <Iconify iconify="lucide:pencil" size={13} />
                        {t("Edit", "编辑")}
                      </Button>
                    )}
                    <Button
                      className={cn(
                        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                        simulationSelected &&
                          view === "week" &&
                          "px-2 py-1.5 text-meta",
                      )}
                      variant="outline"
                      onClick={download}
                    >
                      <Iconify iconify="lucide:download" size={13} />
                      {t("Export", "导出")}
                    </Button>
                    {selected.feedUrl && (
                      <Button
                        className={cn(
                          "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                          simulationSelected &&
                            view === "week" &&
                            "px-2 py-1.5 text-meta",
                        )}
                        variant="outline"
                        onClick={() => void remote(selected.feedUrl!, selected)}
                      >
                        <Iconify iconify="lucide:refresh-cw" size={13} />
                        {t("Refresh", "更新")}
                      </Button>
                    )}
                    {!officialSelected && (
                      <Button
                        className={cn(
                          "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                          simulationSelected &&
                            view === "week" &&
                            "px-2 py-1.5 text-meta",
                        )}
                        variant="outline"
                        disabled={selected.kind === "feed"}
                        onClick={() => {
                          setEventDirty(false);
                          setEventEditor({
                            id: browserUuid(),
                            title: "",
                            start: week,
                            end: shift(week, 1),
                            allDay: true,
                            category: "event",
                            description: "",
                            location: "",
                          });
                        }}
                      >
                        <Iconify iconify="lucide:plus" size={13} />
                        {t("Event", "日程")}
                      </Button>
                    )}
                  </div>
                </div>
                {stale && (
                  <p
                    className={cn(
                      "ui-components-calendar-calendar-notice m-[12px_0] rounded-[8px] p-[10px_12px] text-meta [background:color-mix(in_srgb,_#e4c369_18%,_var(--surface))]",
                      simulationSelected &&
                        view === "week" &&
                        "m-[0_0_8px] shrink-0 px-2.5 py-[7px] text-meta",
                    )}
                  >
                    {t(
                      "Courses changed. This saved group is out of date. Generate a replacement from semester simulation.",
                      "课程已变动，这组课表已过期。请在学期模拟中重新生成并替换。",
                    )}
                  </p>
                )}
                <div
                  className={cn(
                    "ui-components-calendar-calendar-toolbar mb-4.5 flex flex-wrap items-center justify-between gap-2.5",
                    simulationSelected &&
                      "ui-components-calendar-calendar-comparisonToolbar",
                    simulationSelected &&
                      view === "week" &&
                      "mb-2 shrink-0 max-[800px]:grid max-[800px]:grid-cols-[minmax(0,_1fr)_105px] max-[800px]:gap-2",
                  )}
                >
                  {simulationSelected && (
                    <nav
                      className="ui-components-calendar-calendar-groupNavigation inline-flex items-center gap-1 max-[800px]:col-[1] max-[800px]:row-[1]"
                      aria-label={t("Saved timetable groups", "已保存课表组")}
                    >
                      <Button
                        className="inline-flex size-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card p-[5px] text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-[0.45]"
                        variant="outline"
                        aria-label={t(
                          "Previous saved timetable",
                          "上一组已保存课表",
                        )}
                        disabled={simulationCalendars.length < 2}
                        onClick={() => cycleSimulation(-1)}
                      >
                        <Iconify iconify="lucide:chevron-left" size={14} />
                      </Button>
                      <span
                        className="min-w-9 text-center text-meta tabular-nums"
                        aria-live="polite"
                      >
                        {simulationCalendars.findIndex(
                          (calendar) => calendar.id === selected.id,
                        ) + 1}{" "}
                        / {simulationCalendars.length}
                      </span>
                      <Button
                        className="inline-flex size-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card p-[5px] text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-[0.45]"
                        variant="outline"
                        aria-label={t(
                          "Next saved timetable",
                          "下一组已保存课表",
                        )}
                        disabled={simulationCalendars.length < 2}
                        onClick={() => cycleSimulation(1)}
                      >
                        <Iconify iconify="lucide:chevron-right" size={14} />
                      </Button>
                      <small className="ml-1 text-meta whitespace-nowrap text-muted-foreground max-[800px]:hidden">
                        <kbd className="rounded-[3px] border border-border bg-[var(--subtle-surface)] px-[3px] py-px text-foreground">
                          ←
                        </kbd>{" "}
                        <kbd className="rounded-[3px] border border-border bg-[var(--subtle-surface)] px-[3px] py-px text-foreground">
                          →
                        </kbd>{" "}
                        {t("Compare", "切换课表")}
                      </small>
                    </nav>
                  )}
                  <div
                    className={cn(
                      "ui-components-calendar-calendar-actions flex flex-wrap gap-2",
                      simulationSelected &&
                        "max-[800px]:col-span-full max-[800px]:row-[2] max-[800px]:flex-nowrap max-[800px]:gap-1.5",
                    )}
                  >
                    <Button
                      className={cn(
                        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                        simulationSelected &&
                          view === "week" &&
                          "px-2 py-1.5 text-meta",
                      )}
                      variant="outline"
                      aria-label={
                        officialSelected && view !== "week"
                          ? t("Previous month", "上个月")
                          : t("Previous week", "上一周")
                      }
                      onClick={() => navigate(-1)}
                    >
                      <Iconify iconify="lucide:chevron-left" size={14} />
                    </Button>
                    <Button
                      className={cn(
                        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                        simulationSelected &&
                          view === "week" &&
                          "px-2 py-1.5 text-meta",
                      )}
                      variant="outline"
                      onClick={() =>
                        setWeek(
                          officialSelected
                            ? newYorkDate()
                            : monday(newYorkDate()),
                        )
                      }
                    >
                      {t("Today", "今天")}
                    </Button>
                    <Button
                      className={cn(
                        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                        simulationSelected &&
                          view === "week" &&
                          "px-2 py-1.5 text-meta",
                      )}
                      variant="outline"
                      aria-label={
                        officialSelected && view !== "week"
                          ? t("Next month", "下个月")
                          : t("Next week", "下一周")
                      }
                      onClick={() => navigate(1)}
                    >
                      <Iconify iconify="lucide:chevron-right" size={14} />
                    </Button>
                    <span className="max-[800px]:text-meta max-[800px]:whitespace-nowrap">
                      {officialSelected && view !== "week"
                        ? new Intl.DateTimeFormat(
                            locale === "zh" ? "zh-CN" : "en-US",
                            { year: "numeric", month: "long", timeZone: "UTC" },
                          ).format(new Date(week + "T12:00:00Z"))
                        : `${weekStart} — ${dates[6].slice(5)}`}
                    </span>
                  </div>
                  <ChoiceSelect
                    className={cn(
                      "ui-components-calendar-calendar-viewSelect inline-flex w-35 flex-[0_0_140px] cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-2 text-meta text-inherit no-underline hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary",
                      simulationSelected &&
                        view === "week" &&
                        "w-[105px] flex-[0_0_105px] px-2 py-1.5",
                      simulationSelected &&
                        "max-[800px]:col-[2] max-[800px]:row-[1]",
                    )}
                    aria-label={t("Calendar view", "日历视图")}
                    value={view}
                    onValueChange={setView}
                  >
                    {officialSelected ? (
                      <option value="month">{t("Month", "月视图")}</option>
                    ) : null}
                    <option value="week">{t("Week", "周视图")}</option>
                    <option value="agenda">{t("Agenda", "日程清单")}</option>
                  </ChoiceSelect>
                </div>
                {view === "month" && officialSelected ? (
                  <CalendarMonth
                    date={week}
                    events={events}
                    locale={locale}
                    onEvent={previewEvent}
                  />
                ) : view === "week" ? (
                  <CalendarWeek
                    events={visible}
                    dates={dates}
                    locale={locale}
                    onEvent={previewEvent}
                    fit={simulationSelected}
                    mobilePageFlow={simulationSelected}
                    timeBounds={comparisonBounds}
                  />
                ) : (
                  <div className="grid gap-[5px]">
                    {!visible.length ? (
                      <p className="p-[50px_20px] text-center text-control text-muted-foreground">
                        {t(
                          "No events in this period. Change dates or add an event.",
                          "此时间段没有日程，可切换日期或添加日程。",
                        )}
                      </p>
                    ) : null}
                    {visible
                      .sort((a, b) => a.start.localeCompare(b.start))
                      .map((event, index) => (
                        <Button
                          variant="outline"
                          key={event.id + index}
                          className="m-[5px_0] block w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card p-2! px-3 py-2 text-left! text-meta leading-[1.5] wrap-anywhere text-inherit no-underline [background:color-mix(_in_srgb,_var(--event-color,_#326fa4)_10%,_var(--surface)_)]! [border:1px_solid_color-mix(in_srgb,_var(--event-color,_#326fa4)_40%,_var(--line))]! hover:border-[color-mix(in_srgb,var(--primary)_35%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary max-[800px]:p-[5px]!"
                          data-category={event.category}
                          style={
                            {
                              "--event-color": colors[event.id],
                            } as CSSProperties
                          }
                          onClick={(click) =>
                            previewEvent(event, click.currentTarget)
                          }
                        >
                          <strong className="block text-meta">
                            {event.title}
                          </strong>
                          <small className="mt-1 flex items-center gap-1 text-meta text-muted-foreground">
                            <Iconify iconify="lucide:clock3" size={11} />
                            {eventDate(event)} ·{" "}
                            {event.allDay
                              ? t("All day", "全天")
                              : new Intl.DateTimeFormat(
                                  locale === "zh" ? "zh-CN" : "en-US",
                                  {
                                    timeZone: "America/New_York",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  },
                                ).format(new Date(event.start))}
                          </small>
                          {event.location && (
                            <small className="mt-1 flex items-center gap-1 text-meta text-muted-foreground">
                              <Iconify iconify="lucide:map-pin" size={11} />
                              {event.location}
                            </small>
                          )}
                        </Button>
                      ))}
                  </div>
                )}
              </>
            ) : (
              <div className="p-[50px_20px] text-center text-control text-muted-foreground">
                {t(
                  "Save a simulation group or import a calendar to get started.",
                  "保存模拟课表或导入日历后，即可在这里统一查看。",
                )}
              </div>
            )}
          </section>
        </div>
        <WorkspaceDialog
          open={creating}
          onOpenChange={setCreating}
          title={t("Create a calendar", "创建日历")}
          description={t("Choose how to start", "选择一种方式开始安排")}
          closeLabel={t("Close", "关闭")}
          guard={false}
          detectFormChanges={false}
        >
          <div className="grid gap-2.5">
            <Button
              className="flex h-auto cursor-pointer items-center justify-start gap-3.5 rounded-[12px] border border-border bg-card p-[17px] text-left whitespace-normal text-foreground hover:border-[color-mix(in_srgb,var(--primary)_45%,var(--line))] hover:bg-[color-mix(in_srgb,var(--primary)_3%,var(--surface))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              variant="outline"
              onClick={() => create()}
            >
              <CalendarDays className="shrink-0 text-primary" size={22} />
              <span>
                <strong className="block text-control">
                  {t("Personal calendar", "个人日历")}
                </strong>
                <small className="mt-1.5 block text-meta leading-[1.7] text-muted-foreground">
                  {t(
                    "Add classes, activities and reminders yourself.",
                    "自由添加课程、活动和提醒。",
                  )}
                </small>
              </span>
              <Iconify
                className="ml-auto shrink-0 text-muted-foreground"
                iconify="lucide:chevron-right"
                size={16}
              />
            </Button>
            <Button
              className="flex h-auto cursor-pointer items-center justify-start gap-3.5 rounded-[12px] border border-border bg-card p-[17px] text-left whitespace-normal text-foreground hover:border-[color-mix(in_srgb,var(--primary)_45%,var(--line))] hover:bg-[color-mix(in_srgb,var(--primary)_3%,var(--surface))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              variant="outline"
              onClick={() => {
                setCreating(false);
                setFeed(true);
              }}
            >
              <Iconify
                className="shrink-0 text-primary"
                iconify="lucide:link2"
                size={22}
              />
              <span>
                <strong className="block text-control">
                  {t("Subscribe to a feed", "订阅远程日历")}
                </strong>
                <small className="mt-1.5 block text-meta leading-[1.7] text-muted-foreground">
                  {t(
                    "Keep Canvas assignments or another ICS feed up to date.",
                    "持续获取 Canvas 作业或其他 ICS 日历。",
                  )}
                </small>
              </span>
              <Iconify
                className="ml-auto shrink-0 text-muted-foreground"
                iconify="lucide:chevron-right"
                size={16}
              />
            </Button>
            <Button
              className="flex h-auto cursor-pointer items-center justify-start gap-3.5 rounded-[12px] border border-border bg-card p-[17px] text-left whitespace-normal text-foreground hover:border-[color-mix(in_srgb,var(--primary)_45%,var(--line))] hover:bg-[color-mix(in_srgb,var(--primary)_3%,var(--surface))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              variant="outline"
              onClick={() => create("combined")}
            >
              <Iconify
                className="shrink-0 text-primary"
                iconify="lucide:layers"
                size={22}
              />
              <span>
                <strong className="block text-control">
                  {t("Combine calendars", "组合已有日历")}
                </strong>
                <small className="mt-1.5 block text-meta leading-[1.7] text-muted-foreground">
                  {t(
                    "Bring your schedule and official dates together.",
                    "将课表与官方校历汇总在一个视图。",
                  )}
                </small>
              </span>
              <Iconify
                className="ml-auto shrink-0 text-muted-foreground"
                iconify="lucide:chevron-right"
                size={16}
              />
            </Button>
          </div>
        </WorkspaceDialog>
        {shareCalendar && (
          <CalendarShare
            key={(account ?? "local") + ":" + shareCalendar.id}
            calendars={privateCalendars.filter(
              (calendar) =>
                calendar.kind !== "official" &&
                !isOfficialCalendar(calendar.id),
            )}
            selected={shareCalendar.id}
            locale={locale}
            persist={persist}
            onClose={() => setShareTarget(null)}
            onSharesChange={updateShares}
          />
        )}
        <WorkspaceDialog
          open={!!removingCalendar}
          onOpenChange={(open) => {
            if (!open && !removeBusy) setRemoval(null);
          }}
          title={t("Remove calendar", "移除日历")}
          description={removingCalendar?.title ?? ""}
          closeLabel={t("Close", "关闭")}
          guard={false}
          detectFormChanges={false}
        >
          <p className="m-[0_0_18px] text-control leading-[1.6]">
            {t(
              "Remove this calendar and its own events? Source calendars remain available.",
              "移除此日历及其中的日程？组合来源日历仍会保留。",
            )}
          </p>
          <div className="ui-components-calendar-calendar-actions flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={removeBusy}
              onClick={() => setRemoval(null)}
            >
              {t("Cancel", "取消")}
            </Button>
            <Button
              variant="destructive"
              disabled={removeBusy}
              onClick={async () => {
                if (!removingCalendar || removeBusy) return;
                setRemoveBusy(true);
                try {
                  await removeCalendar(removingCalendar.id);
                  setRemoval(null);
                } catch {
                  setMessage(
                    t(
                      "Could not remove the calendar. Try again.",
                      "移除日历失败，请重试。",
                    ),
                  );
                } finally {
                  setRemoveBusy(false);
                }
              }}
            >
              {removeBusy
                ? t("Removing…", "正在移除…")
                : t("Remove calendar", "移除日历")}
            </Button>
          </div>
        </WorkspaceDialog>
        <WorkspaceDialog
          open={!!editor}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          title={
            editor?.existing
              ? t("Calendar settings", "日历设置")
              : t("Create your calendar", "创建你的日历")
          }
          description={t(
            "Name it, choose an appearance and add sources",
            "设置名称、外观与日程来源",
          )}
          closeLabel={t("Close", "关闭")}
          dirty={!!editor && JSON.stringify(editor) !== editorBaseline}
          detectFormChanges={false}
        >
          {editor ? (
            <CalendarSettings
              key={editor.editorSession}
              value={editor}
              onChange={(value) =>
                setEditor({
                  ...value,
                  editorSession: editor.editorSession,
                  existing: editor.existing,
                })
              }
              calendars={calendars}
              locale={locale}
              onSave={async () => {
                const session = editor.editorSession;
                if (!save(editor) || !(await persist())) throw Error("storage");
                setEditor((current) =>
                  current?.editorSession === session ? null : current,
                );
              }}
              onRemove={
                editor.existing
                  ? async () => {
                      const session = editor.editorSession;
                      await removeCalendar(editor.id);
                      setEditor((current) =>
                        current?.editorSession === session ? null : current,
                      );
                    }
                  : undefined
              }
            />
          ) : null}
        </WorkspaceDialog>
        <WorkspaceDialog
          open={!!officialEvent}
          onOpenChange={(open) => {
            if (!open) setOfficialEvent(null);
          }}
          title={officialEvent?.title.split(" | ")[0] ?? ""}
          description={t("Official OSU calendar entry", "OSU 官方校历安排")}
          closeLabel={t("Close", "关闭")}
          guard={false}
          detectFormChanges={false}
        >
          {officialEvent ? (
            <div className="grid gap-3.5 text-control">
              <span className="flex items-center gap-2">
                <CalendarDays size={18} />
                {officialEvent.start} — {shift(officialEvent.end, -1)}
              </span>
              <p className="m-0 leading-[1.7] text-muted-foreground">
                {officialEvent.title.split(" | ").slice(1).join(" · ")}
              </p>
              <a
                className="flex items-center gap-2 text-meta text-primary no-underline"
                href="https://registrar.osu.edu/academic-calendar/"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ShieldCheck size={15} />
                OSU University Registrar
                <Iconify iconify="lucide:external-link" size={13} />
              </a>
            </div>
          ) : null}
        </WorkspaceDialog>
        <WorkspaceDialog
          open={feed}
          onOpenChange={setFeed}
          title={t("Subscribe to a calendar", "订阅远程日历")}
          description={t(
            "Canvas, Google or Outlook ICS URL",
            "Canvas、Google 或 Outlook 的 ICS 地址",
          )}
          closeLabel={t("Close", "关闭")}
        >
          <form
            className="grid min-w-0 gap-3 p-1"
            onSubmit={(e) => {
              e.preventDefault();
              void remote(feedUrl);
            }}
          >
            <label className="grid gap-1.5 text-meta">
              {t("Private calendar URL", "私密日历地址")}
              <input
                className="box-border w-full min-w-0 rounded-[7px] border border-border bg-card p-[9px] text-foreground focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-primary"
                required
                type="url"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                autoComplete="off"
              />
            </label>
            <p>
              {t(
                "The address and events sync privately to your account. Sharing a calendar excludes this source address.",
                "地址和事件将随账号私密同步。分享日历时会移除订阅来源地址。",
              )}
            </p>
            <Button variant="outline">{t("Subscribe", "订阅")}</Button>
          </form>
        </WorkspaceDialog>
        <WorkspaceDialog
          open={!!eventEditor}
          onOpenChange={(open) => {
            if (!open) setEventEditor(null);
          }}
          title={t("Edit event", "编辑日程")}
          description={selected?.title ?? ""}
          closeLabel={t("Close", "关闭")}
          dirty={eventDirty}
          detectFormChanges={false}
          closeOnly
        >
          {eventEditor && selected && (
            <CalendarEventEditor
              key={eventEditor.id}
              event={eventEditor}
              locale={locale}
              readOnly={selected.kind === "feed"}
              onDirtyChange={setEventDirty}
              onSave={async (event) => {
                if (
                  !save({
                    ...selected,
                    events: [
                      ...selected.events.filter((item) => item.id !== event.id),
                      event,
                    ],
                  }) ||
                  !(await persist())
                )
                  return false;
                setEventDirty(false);
                setEventEditor(null);
                return true;
              }}
              onRemove={
                selected.events.some((event) => event.id === eventEditor.id)
                  ? async () => {
                      if (
                        !save({
                          ...selected,
                          events: selected.events.filter(
                            (event) => event.id !== eventEditor.id,
                          ),
                        }) ||
                        !(await persist())
                      )
                        return false;
                      setEventDirty(false);
                      setEventEditor(null);
                      return true;
                    }
                  : undefined
              }
              onCopy={async () => {
                const copy = calendarSchema.parse({
                  ...selected,
                  id: browserUuid(),
                  kind: "personal",
                  title: (
                    selected.title + t(" · editable copy", " · 可编辑副本")
                  ).slice(0, 120),
                  feedUrl: undefined,
                  refreshedAt: undefined,
                  sourceIds: [],
                  fingerprint: undefined,
                });
                if (!save(copy) || !(await persist())) return false;
                setEventDirty(false);
                setEventEditor(null);
                return true;
              }}
            />
          )}
        </WorkspaceDialog>
      </main>
      <EventDetails
        preview={eventPreview}
        locale={locale}
        onClose={() => setEventPreview(null)}
        onEdit={(event) => editEvent(event)}
        onCopy={(event) => editEvent(event, true)}
      />
      <AppFooter />
    </>
  );
}
