"use client";
import {
  Suspense,
  useState,
  useEffect,
  useRef,
  useSyncExternalStore,
  useMemo,
} from "react";
import { useSearchParams } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { AppShell } from "@/components/layout/app-shell";
import { AppFooter } from "@/components/layout/app-footer";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { CalendarArtwork } from "@/components/calendar/calendar-artwork";
import { TimetableShare } from "@/components/calendar/timetable-share";
import { ShareLinkField } from "@/components/sharing/share-link-field";
import { usePreferences } from "@/hooks/use-preferences";
import { usePlanningWorkspace } from "@/components/planning/use-planning-workspace";
import {
  planningScope,
  subscribePlanningScope,
  updatePlanningLocal,
} from "@/lib/planning/client-sync";
import { semesterLabel } from "@/lib/planning/workspace";
import {
  timetableSource,
  timetablePath,
  semesterPlanPath,
  saveScopedSections,
} from "@/lib/timetable/source";
import { SourceBar } from "./source-bar";
import { newYorkDate } from "@/lib/calendar/dates";
import {
  loadTimetable,
  timetableOptionsForSeat,
  registeredCourses,
  timetableSelection,
  readSharedTimetable,
  type Timetable,
} from "@/lib/calendar/timetable";
import {
  busyFragment,
  readBusy,
  weekStarts,
  weekOf,
  weekRange,
  timetableWeek,
} from "@/lib/timetable/week";
import { copyLink } from "@/lib/saved/share-links";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { ExportDialog } from "./export-dialog";
import { SectionPicker, type PickSections } from "./section-picker";
import { WeeklySchedule } from "./weekly-schedule";
import {
  TermRoster,
  TermTotals,
  Untimed,
  untimedCourses,
} from "./semester-summary";

function frame(children: React.ReactNode) {
  return (
    <>
      <AppHeader active="timetable" />
      <AppShell
        data-telemetry-private
        className="rr-block max-w-[1376px] max-sm:px-3 max-sm:pt-4"
      >
        {children}
      </AppShell>
      <AppFooter />
    </>
  );
}
export function MyTimetable() {
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  return (
    <Suspense>
      <PrivateWorkspace account={account} key={JSON.stringify(account)} />
    </Suspense>
  );
}
function PrivateWorkspace({ account }: { account: string | null }) {
  const query = useSearchParams();
  const workspace = usePlanningWorkspace(account);
  return (
    <PrivateSchedule
      account={account}
      workspace={workspace}
      key={query.toString()}
    />
  );
}
function PrivateSchedule({
  account,
  workspace,
}: {
  account: string | null;
  workspace: ReturnType<typeof usePlanningWorkspace>;
}) {
  const { locale } = usePreferences();
  const query = useSearchParams();
  const { ready, storageError, persist } = workspace;
  const scope = useMemo(
    () => timetableSource(workspace.plan, query),
    [workspace.plan, query],
  );
  const { id, plan, terms, preview } = scope;
  const term = scope.term && terms.includes(scope.term) ? scope.term : "";
  const planningHref = semesterPlanPath(id, scope.term);
  const [saving, setSaving] = useState(false);
  const [manage, showManage] = useState(false);
  const [attempt, retry] = useState(0);
  // A sync acknowledgement replaces the plan object while a share dialog
  // is open. Keep the current week mounted when registrations are identical.
  const selection = term ? timetableSelection(plan, term, preview) : "";
  const [result, set] = useState<{
    term: string;
    selection: string;
    table?: Awaited<ReturnType<typeof loadTimetable>>;
  }>();
  useEffect(() => {
    if (!plan || !term || !ready || storageError) return;
    const controller = new AbortController();
    loadTimetable(plan, term, controller.signal, preview, id !== null).then(
      (table) => {
        if (!controller.signal.aborted) set({ term, selection, table });
      },
      () => {
        if (!controller.signal.aborted) set({ term, selection });
      },
    );
    return () => controller.abort();
  }, [term, ready, plan, storageError, attempt, selection, preview, id]);
  const current =
    result && result.term === term && result.selection === selection
      ? result
      : undefined;
  const refresh = () => {
    set(undefined);
    retry((x) => x + 1);
  };
  const t = (a: string, b: string) => text(locale, a, b);
  const select =
    scope.term && plan && ready ? (
      <ChoiceSelect
        aria-label={t("Semester", "学期")}
        className="max-w-full rounded-xl bg-white text-control font-semibold sm:text-card-title"
        value={scope.term}
        onValueChange={(v) =>
          window.history.replaceState(null, "", timetablePath(id, v, preview))
        }
      >
        {!term && (
          <option value={scope.term}>
            {semesterLabel(scope.term, locale)}
          </option>
        )}
        {terms.map((v) => (
          <option key={v} value={v}>
            {semesterLabel(v, locale)}
          </option>
        ))}
      </ChoiceSelect>
    ) : null;
  const [editing, edit] = useState<{
    code: string;
    campus: string;
    selection: string;
    term: string;
  } | null>();
  const options = useMemo(() => {
    if (!plan || !current?.table) return [];
    const seats = registeredCourses(plan, term, true);
    return current.table.catalog.flatMap((c) => {
      const targets = seats.filter(
        (r) => r.subject === c.subject && r.catalog === c.catalogNumber,
      );
      if (targets.length !== 1 || (!preview && !targets[0].registered))
        return [];
      const item = timetableOptionsForSeat(targets[0], c);
      return item &&
        item.available.some(
          (s) => ![...item.locked].some((l) => l.component === s.component),
        )
        ? [item]
        : [];
    });
  }, [current, plan, term, preview]);
  const linked = options.filter(
    (o) =>
      o.code === query.get("course") &&
      (!query.get("campus") || query.get("campus") === o.campus),
  );
  const active =
    editing === undefined && linked.length === 1 && query.get("term") === term
      ? linked[0]
      : editing?.selection === selection && editing.term === term
        ? options.find(
            (o) => o.code === editing.code && o.campus === editing.campus,
          )
        : null;
  // An imported section can be completely locked. A planning-page link
  // should still land on that course rather than an unrelated time block.
  const arrived = useRef(false);
  useEffect(() => {
    const code = query.get("course");
    if (
      !code ||
      arrived.current ||
      active ||
      !current?.table ||
      query.get("term") !== term
    )
      return;
    const matches = Array.from(
      document.querySelectorAll<HTMLElement>("[data-term-course]"),
    ).filter(
      (row) =>
        row.dataset.termCourse === code &&
        (!query.has("campus") ||
          query.get("campus") === row.dataset.courseCampus),
    );
    if (matches.length !== 1) return;
    const frame = requestAnimationFrame(() => {
      arrived.current = true;
      matches[0].focus({ preventScroll: true });
      matches[0].scrollIntoView({ block: "center", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, current, query, term]);
  return frame(
    <>
      {active && (
        <SectionPicker
          locale={locale}
          data={active}
          key={selection}
          mode={preview ? "preview" : "registered"}
          source={scope.title}
          saving={saving}
          onClose={() => edit(null)}
          onApply={async (numbers) => {
            if (saving) return;
            setSaving(true);
            try {
              await updatePlanningLocal(account, (latest) => {
                if (
                  !latest ||
                  planningScope() !== account ||
                  location.pathname !== "/timetable" ||
                  new URLSearchParams(location.search).toString() !==
                    query.toString()
                )
                  throw Error("Changed scope");
                return saveScopedSections(
                  latest,
                  { id, term, preview },
                  selection,
                  active.code,
                  active.campus,
                  numbers,
                );
              });
              edit(null);
            } catch {
              notify(
                t(
                  "Could not save these sections. Check your plan and storage, then try again.",
                  "未能保存这些班次，请检查当前方案和本地存储后重试。",
                ),
                "error",
              );
            } finally {
              setSaving(false);
            }
          }}
        />
      )}
      <Heading
        locale={locale}
        action={
          <>
            {current?.table && (
              <TermTotals table={current.table} locale={locale} />
            )}
            {select}
          </>
        }
      />
      {ready && !storageError && (
        <SourceBar
          workspace={workspace.plan}
          scope={scope}
          locale={locale}
          table={current?.table}
        />
      )}
      {ready && account && scope.canPublish && !term && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => showManage(true)}>
            {t("Manage shared links", "管理分享链接")}
          </Button>
          {manage && (
            <TimetableShare
              term=""
              locale={locale}
              persist={persist}
              onClose={() => showManage(false)}
            />
          )}
        </div>
      )}
      {storageError ? (
        <Failure locale={locale} retry={() => window.location.reload()} />
      ) : !ready || (term && !current) ? (
        <Loading locale={locale} />
      ) : !plan ? (
        <section className="grid justify-items-center gap-3 rounded-2xl border border-border bg-white px-4 py-14 text-center">
          <h2 className="text-section-title font-semibold">
            {t("Plan unavailable", "方案不可用")}
          </h2>
          <p>
            {t(
              "This plan may have been deleted. Choose another plan above.",
              "该方案可能已被删除，请在上方选择其他规划。",
            )}
          </p>
          <Button
            variant="outline"
            onClick={() =>
              window.history.replaceState(null, "", timetablePath(null))
            }
          >
            {t("View main plan", "查看主规划")}
          </Button>
        </section>
      ) : !term ? (
        <section className="grid justify-items-center rounded-2xl border border-border bg-white px-4 py-12 text-center sm:py-20">
          <CalendarArtwork />
          <h2 className="mt-4 text-section-title font-semibold">
            {terms.length
              ? t(
                  "No matching courses this semester",
                  "本学期没有符合条件的课程",
                )
              : preview
                ? t("No courses scheduled", "还没有已排课程")
                : t("No registered courses yet", "还没有已注册课程")}
          </h2>
          <p className="mt-2 max-w-lg text-control text-pretty text-muted-foreground">
            {terms.length
              ? t(
                  "Choose another semester or change which courses to show.",
                  "请选择其他学期，或切换课程显示范围。",
                )
              : preview
                ? t(
                    "Place a course in a semester to see it here.",
                    "先在所选规划中将课程安排到学期。",
                  )
                : t(
                    "Mark courses as registered in the selected plan, or include planned courses to preview a schedule.",
                    "在当前规划中将课程标为已注册，或切换到含计划课的预排。",
                  )}
          </p>
          <Button asChild className="mt-5">
            <a href={planningHref}>
              {t("Open semester plan", "打开学期规划")}
              <Iconify iconify="lucide:arrow-right" />
            </a>
          </Button>
        </section>
      ) : current?.table ? (
        <ScheduleBody
          key={term}
          table={current.table}
          locale={locale}
          refresh={refresh}
          canPick={(code, campus) =>
            options.some((o) => o.code === code && o.campus === campus)
          }
          pickSections={(code, campus) =>
            edit({ code, campus, selection, term })
          }
          planningHref={planningHref}
          persist={scope.canPublish ? persist : undefined}
        />
      ) : (
        <Failure locale={locale} retry={refresh} />
      )}
    </>,
  );
}
export function SharedTimetable() {
  const { locale } = usePreferences();
  const [hash, change] = useState("");
  const [attempt, retry] = useState(0);
  const [result, set] = useState<{ hash: string; table?: Timetable }>();
  useEffect(() => {
    const read = () => change(location.hash || "#");
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const busyOnly = hash.startsWith("#week=");
  useEffect(() => {
    if (!hash) return;
    const controller = new AbortController();
    const pending = busyOnly
      ? Promise.resolve().then(() => readBusy(hash.slice(6)))
      : readSharedTimetable(hash, controller.signal);
    pending.then(
      (table) => {
        if (!controller.signal.aborted) set({ hash, table });
      },
      () => {
        if (!controller.signal.aborted) set({ hash });
      },
    );
    return () => controller.abort();
  }, [hash, busyOnly, attempt]);
  const current = hash && result?.hash === hash ? result : undefined;
  return frame(
    <>
      <Heading
        locale={locale}
        shared
        busyOnly={busyOnly}
        action={
          !busyOnly && current && current.table ? (
            <>
              <TermTotals table={current.table} locale={locale} />
              <span className="text-control font-semibold">
                {semesterLabel(current.table.term, locale)}
              </span>
            </>
          ) : undefined
        }
      />
      {!current ? (
        <Loading locale={locale} />
      ) : current.table ? (
        <ScheduleBody
          key={hash}
          table={current.table}
          locale={locale}
          busyOnly={busyOnly}
        />
      ) : (
        <Failure
          locale={locale}
          shared
          retry={() => {
            set(undefined);
            retry((x) => x + 1);
          }}
        />
      )}
    </>,
  );
}

function Loading({ locale }: { locale: Locale }) {
  return (
    <p
      role="status"
      className="rounded-2xl border bg-white p-12 text-center text-control text-muted-foreground"
    >
      {text(
        locale,
        "Checking sections and academic dates…",
        "正在核对班次和校历…",
      )}
    </p>
  );
}
function Failure({
  locale,
  retry,
  shared,
}: {
  locale: Locale;
  retry: () => void;
  shared?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-orange-50 p-4 text-control text-amber-950"
    >
      {shared
        ? text(
            locale,
            "This link may have expired or been revoked.",
            "分享链接可能已过期或撤销。",
          )
        : text(
            locale,
            "Could not read the schedule. Your plan is unchanged.",
            "课表读取失败，规划未改动。",
          )}
      <Button variant="outline" onClick={retry}>
        {text(locale, "Retry", "重试")}
      </Button>
    </div>
  );
}
function Heading({
  locale,
  action,
  shared,
  busyOnly,
}: {
  locale: Locale;
  action?: React.ReactNode;
  shared?: boolean;
  busyOnly?: boolean;
}) {
  return (
    <PageHeader
      className="mb-2 gap-2 border-b-[3px] border-primary pb-2.5 sm:mb-3 max-[400px]:[&_h1]:text-section-title max-[400px]:[&_h1_svg]:h-8"
      title={
        <span className="flex items-center gap-2.5 [&_svg]:h-10 sm:[&_svg]:h-14">
          <CalendarArtwork />
          {busyOnly
            ? text(locale, "Busy times", "忙碌时段")
            : shared
              ? text(locale, "Shared schedule", "共享课程表")
              : text(locale, "Class schedule", "我的课程表")}
        </span>
      }
      actions={
        action && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-4">
            {action}
          </div>
        )
      }
    />
  );
}

type Props = {
  table: Timetable;
  locale: Locale;
  busyOnly?: boolean;
  refresh?: () => void;
  persist?: () => Promise<boolean>;
  planningHref?: string;
  pickSections?: PickSections;
  canPick?: (code: string, campus: string) => boolean;
};
function ScheduleBody({
  table,
  locale,
  busyOnly = false,
  refresh,
  persist,
  planningHref,
  pickSections,
  canPick,
}: Props) {
  const t = (a: string, b: string) => text(locale, a, b);
  const dates = weekStarts(table),
    now = weekOf(newYorkDate());
  const [selected, choose] = useState("");
  const anchor = dates.includes(selected)
    ? selected
    : dates.includes(now)
      ? now
      : dates[0];
  const index = dates.indexOf(anchor);
  const week = timetableWeek(table, anchor);
  const [dialog, show] = useState<"share" | "export" | "availability" | null>(
    null,
  );

  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const staticValue = busyFragment(week);
  const busyUrl =
    dialog === "availability" && staticValue
      ? location.origin + "/timetable/share#week=" + staticValue
      : "";
  const title = weekRange(anchor, locale);
  const privateView = !!pickSections;
  const hasUnknown = table.courses.some((c) => c.unresolved);
  const weekLabel = (value: string, i: number) =>
    t("Week " + (i + 1), "第 " + (i + 1) + " 周") +
    " · " +
    weekRange(value, locale);
  const groups = untimedCourses(table);
  const sidebar =
    !busyOnly && (groups.online.length > 0 || groups.pending.length > 0);
  const icon = (name: string) => (
    <Iconify iconify={"lucide:" + name} size={16} />
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {busyOnly ? (
          <span className="text-control font-semibold">
            {anchor.slice(0, 4)} · {title} · {t("Snapshot", "单周快照")}
          </span>
        ) : (
          <div className="flex min-w-0 items-center gap-1 max-sm:w-full">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("Previous week", "上一周")}
              disabled={!index}
              onClick={() => choose(dates[index - 1])}
            >
              {icon("chevron-left")}
            </Button>
            <ChoiceSelect
              className="min-w-0 flex-1 justify-center rounded-xl border-transparent bg-transparent px-1 font-semibold shadow-none hover:bg-white sm:px-3"
              value={anchor}
              aria-label={t("Teaching week", "教学周")}
              onValueChange={choose}
            >
              {dates.map((v, i) => (
                <option key={v} value={v}>
                  {weekLabel(v, i)}
                </option>
              ))}
            </ChoiceSelect>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("Next week", "下一周")}
              disabled={index === dates.length - 1}
              onClick={() => choose(dates[index + 1])}
            >
              {icon("chevron-right")}
            </Button>
            {dates.includes(now) && (
              <Button
                variant="outline"
                size="sm"
                disabled={anchor === now}
                onClick={() => choose(now)}
              >
                {t("Today", "本周")}
              </Button>
            )}
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-sm:w-full">
          {refresh && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("Refresh sections", "刷新班次")}
              onClick={refresh}
            >
              {icon("refresh-cw")}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => show("export")}>
            {icon("download")}
            <span className={privateView ? "max-[375px]:sr-only" : undefined}>
              {t("Export", "导出")}
            </span>
          </Button>
          {privateView && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setStatus("");
                  show("availability");
                }}
                disabled={!staticValue}
              >
                <span className="max-[375px]:hidden">{icon("share2")}</span>
                {t("Busy times", "分享忙闲")}
              </Button>
              {persist && (
                <Button
                  size="sm"
                  className="max-sm:ml-auto"
                  onClick={() => show("share")}
                >
                  <span className="max-[375px]:hidden">
                    {icon("calendar-days")}
                  </span>
                  {t("Share & sync", "分享订阅")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {!busyOnly && !table.academicAvailable && (
        <p
          role="status"
          className="rounded-lg bg-amber-50 p-3 text-meta text-amber-950"
        >
          {t(
            "Academic dates are unavailable. Class times may include breaks.",
            "校历暂不可用，课表可能包含停课日。",
          )}
        </p>
      )}
      <div
        className={
          sidebar
            ? "grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(244px,23%)]"
            : "grid min-w-0"
        }
      >
        <WeeklySchedule {...{ table, week, locale, busyOnly }} />
        {sidebar && (
          <Untimed
            {...{ table, groups, locale, pickSections, canPick, planningHref }}
          />
        )}
      </div>
      {!busyOnly && (
        <TermRoster {...{ table, week, locale, pickSections, canPick }} />
      )}
      {privateView && (
        <div className="flex flex-wrap justify-end gap-4 text-meta font-medium text-primary">
          <a href={planningHref}>{t("Semester plan", "学期规划")}</a>
          <a href="/calendar">{t("My calendars", "我的日程")}</a>
        </div>
      )}
      {dialog === "share" && persist && (
        <TimetableShare
          term={table.term}
          locale={locale}
          persist={persist}
          onClose={() => show(null)}
        />
      )}
      <WorkspaceDialog
        open={dialog === "availability"}
        onOpenChange={(v) => {
          if (!v) show(null);
        }}
        title={t("Share busy times", "分享忙碌时段")}
        description={title + " · " + t("Eastern time", "美东时间")}
        closeLabel={t("Close", "关闭")}
        detectFormChanges={false}
      >
        <div className="grid gap-3 text-control" data-telemetry-private>
          <p>
            {t(
              "Anyone with this link can see the busy times for this week. Course names, locations and instructors are hidden. The link stays the same and cannot be revoked.",
              "持有链接的人能看到这一周的忙碌时段。已隐藏课程名、地点和教师。链接内容固定，无法撤销。",
            )}
          </p>
          {(hasUnknown || !table.academicAvailable) && (
            <p className="text-amber-900">
              {t(
                "Confirm the schedule before sharing. Some times may be incomplete.",
                "请先核对课表，时段可能不完整。",
              )}
            </p>
          )}
          <ShareLinkField
            ref={input}
            label={t("Busy times link", "忙碌时段链接")}
            value={busyUrl}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" asChild>
              <a href={busyUrl} target="_blank" rel="noreferrer">
                {t("Preview", "预览")}
                {icon("arrow-up-right")}
              </a>
            </Button>
            <Button
              onClick={async () => {
                const copied = await copyLink(busyUrl);
                if (!copied) input.current?.select();
                setStatus(
                  copied
                    ? t("Copied", "已复制")
                    : t(
                        "Select and copy the link above.",
                        "请手动复制上方链接。",
                      ),
                );
              }}
            >
              {icon("copy")}
              {t("Copy link", "复制链接")}
            </Button>
          </div>
          <span role="status">{status}</span>
        </div>
      </WorkspaceDialog>
      {dialog === "export" && (
        <ExportDialog
          table={table}
          week={week}
          locale={locale}
          busyOnly={busyOnly}
          onClose={() => show(null)}
        />
      )}
    </div>
  );
}
