import { ChoiceSelect } from "@/components/ui/choice-select";
import { useState, useSyncExternalStore, useEffect } from "react";
import { text, type Locale } from "@/lib/i18n";
import { authClient } from "@/lib/auth/client";
import {
  planningScope,
  subscribePlanningScope,
  planningState,
  PLANNING_EVENT,
} from "@/lib/planning/client-sync";
import { PLAN_STORAGE_KEY, type Plan } from "@/lib/planning/model";
import { scenarioPlan } from "@/lib/planning/scenarios";
import { termOrder } from "@/lib/planning/schedule";
import { semesterLabel } from "@/lib/planning/workspace";
import {
  comparePlan,
  type CourseStatus,
  type PlanComparison,
} from "@/lib/lists/plan-match";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { TermComparison } from "./pathway-differences";
import type { PathwayTerm } from "@/lib/lists/pathway-schedule";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
type Props = { terms: PathwayTerm[]; locale: Locale; label: string };
export function PersonalComparison(props: Props) {
  const { locale, label } = props;
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  const { data: session, isPending } = authClient.useSession();
  const [open, setOpen] = useState(false);
  const t = (a: string, b: string) => text(locale, a, b);
  const title = t("My plan", "我的规划");
  const ready = !isPending && (session?.user.id ?? null) === account;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-9 gap-1 px-2 text-meta"
        onClick={() => setOpen(true)}
        disabled={!ready}
        aria-label={t("Compare with my plan", "与我的规划对比")}
      >
        <Iconify iconify="lucide:calendar-days" />
        {title}
      </Button>
      <WorkspaceDialog
        title={t("Compare with my plan", "与我的规划对比")}
        description={"A · " + label + t(" · Private", " · 仅自己可见")}
        open={open && ready}
        onOpenChange={setOpen}
        closeLabel={t("Close", "关闭")}
        className="w-[min(52rem,_calc(100vw_-_32px))]"
        detectFormChanges={false}
      >
        {open && ready && (
          <PersonalTable {...props} account={account} key={account} />
        )}
      </WorkspaceDialog>
    </>
  );
}
function PersonalTable({
  account,
  locale,
  terms,
  label,
}: Props & { account: string | null }) {
  const t = (a: string, b: string) => text(locale, a, b);
  const [plan, setPlan] = useState<Plan | null>();
  const [selected, select] = useState("");
  useEffect(() => {
    function refresh() {
      try {
        setPlan(
          planningScope() === account &&
            (!account ||
              localStorage.getItem(PLAN_STORAGE_KEY + ":account:" + account))
            ? planningState(account).plan
            : null,
        );
      } catch {
        setPlan(null);
      }
    }
    refresh();
    window.addEventListener(PLANNING_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PLANNING_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [account]);
  if (!plan)
    return (
      <p className="p-5 text-control">
        {plan === undefined
          ? t("Loading…", "读取中…")
          : t(
              "No plan on this device. Open Semester planning to create or sync a plan.",
              "本机还没有可用规划。请先在学期规划中创建或同步方案。",
            )}{" "}
        <a className="text-primary underline" href="/planning">
          {t("Semester planning", "学期规划")}
        </a>
      </p>
    );
  const choice = plan.scenarios?.find((s) => s.id === selected);
  const title = choice?.title ?? t("My main plan", "我的主规划");
  return (
    <div
      data-telemetry-private
      className="rr-block @container/terms min-w-0 text-control"
    >
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-content-center rounded-full bg-violet-100 font-semibold text-[#6145bd]"
        >
          B
        </span>
        <ChoiceSelect
          className="min-h-11 w-full min-w-0 justify-between rounded-lg bg-card px-3"
          value={choice?.id ?? ""}
          onValueChange={select}
          aria-label={t("Personal plan", "选择个人规划")}
        >
          <option value="">{t("My main plan", "我的主规划")}</option>
          {plan.scenarios?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </ChoiceSelect>
      </div>
      <Results
        key={choice?.id ?? ""}
        a={label}
        b={title}
        locale={locale}
        report={comparePlan(terms, scenarioPlan(plan, choice?.id ?? null))}
      />
    </div>
  );
}

type Course = PlanComparison["courses"][number];
type Actual = PlanComparison["extras"][number];
const styles = {
  completed: {
    label: ["Completed", "已完成"],
    icon: "lucide:circle-check",
    tone: "text-emerald-800 bg-emerald-50",
  },
  planned: {
    label: ["Scheduled", "已安排"],
    icon: "lucide:calendar-days",
    tone: "text-blue-800 bg-blue-50",
  },
  missing: {
    label: ["Missing", "还缺"],
    icon: "lucide:circle-minus",
    tone: "text-rose-800 bg-rose-50",
  },
  pending: {
    label: ["To verify", "未确定"],
    icon: "lucide:circle-help",
    tone: "text-amber-900 bg-amber-50",
  },
} as const;
const statuses: CourseStatus[] = ["completed", "planned", "missing", "pending"];
function Status({ status, locale }: { status: CourseStatus; locale: Locale }) {
  const { tone, icon, label } = styles[status];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-md px-2 py-1 text-meta font-medium",
        tone,
      )}
    >
      <Iconify iconify={icon} size={14} />
      {text(locale, label[0], label[1])}
    </span>
  );
}

function actualLabel(value: Actual, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  switch (value.state) {
    case "completed":
      return t("Completed", "已完成");
    case "in-progress":
      return t("In progress", "在读");
    case "planned":
      return t("Scheduled", "已安排");
    case "credit":
      return t("Credit to verify", "学分待核");
    case "unassigned":
      return t("No term", "学期未定");
    case "conflict":
      return t("Conflicting records", "记录冲突");
    case "reserved":
      return t("Reserved", "预留");
    case "unknown":
      return t("Status unknown", "状态未定");
  }
}
function CourseRows({ rows, locale }: { rows: Course[]; locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (!rows.length)
    return (
      <p role="status" className="py-6 text-center text-muted-foreground">
        {t("No courses in this group.", "这一组没有课程。")}
      </p>
    );
  return (
    <ul className="divide-y divide-border">
      {rows.map(
        ({ item, term, status, via, records, needed, shared, moved }, i) => {
          const hint = shared
            ? t("Several possible matches", "可对应多门课，归属待核") +
              " · " +
              shared.join(" · ")
            : via === "survey" && !needed
              ? t(
                  "Survey selected · confirm with your college",
                  "已选 Survey，需学院认可",
                )
              : via === "option"
                ? t(
                    "Alternative · confirm eligibility",
                    "备选课，需确认能否替代",
                  )
                : via === "equivalent"
                  ? t("Equivalent course", "等效课")
                  : via === "combination"
                    ? t("Course combination", "组合替代")
                    : item.reserved
                      ? t("Reserved place", "预留位")
                      : item.transfer
                        ? t(
                            "External credit in A · approval required",
                            "课单 A 为外修，学分待审",
                          )
                        : null;
          return (
            <li
              key={i}
              data-comparison-status={status}
              data-moved={moved || undefined}
              className="grid min-w-0 gap-x-4 gap-y-1.5 py-3 wrap-anywhere @[34rem]/terms:grid-cols-[minmax(0,1fr)_minmax(15rem,0.95fr)] @[34rem]/terms:items-start"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <strong className="text-control font-semibold">
                    {item.reserved ? item.title : item.code}
                  </strong>
                  <Status status={status} locale={locale} />
                </div>
                {!item.reserved && item.title && item.title !== item.code && (
                  <p className="mt-0.5 text-meta leading-relaxed text-muted-foreground">
                    {item.title}
                  </p>
                )}
              </div>
              <div className="grid min-w-0 gap-1 text-meta tabular-nums">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-medium text-[#08695c]">
                    A · {semesterLabel(term, locale)}
                  </span>
                  <span className="text-muted-foreground">
                    {item.credits} {t("cr", "学分")}
                  </span>
                </div>
                {records.map((r, j) => (
                  <div
                    key={j}
                    className="flex flex-wrap items-center gap-x-1.5 gap-y-1"
                  >
                    {r.term !== term &&
                      r.term !== "unassigned" &&
                      r.term !== "credit" && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 font-medium text-[#6145bd]">
                          <Iconify iconify="lucide:arrow-right" size={13} />
                          {termOrder(r.term, term) > 0
                            ? t("Later", "推迟")
                            : t("Earlier", "提前")}
                        </span>
                      )}
                    <span className="font-medium text-[#6145bd]">
                      B · {r.code !== item.code && r.code + " · "}
                      {semesterLabel(r.term, locale)}
                    </span>
                    {r.credits !== null && (
                      <span className="text-muted-foreground">
                        {r.credits} {t("cr", "学分")}
                      </span>
                    )}
                    {(r.state === "in-progress" ||
                      status === "pending" ||
                      records.length > 1) && (
                      <span>{actualLabel(r, locale)}</span>
                    )}
                  </div>
                ))}
                {hint && <p className="text-muted-foreground">{hint}</p>}
                {needed && (
                  <p className="font-medium text-amber-900">
                    {t("Still needed", "还缺")} · {needed.join(" + ")}
                  </p>
                )}
              </div>
            </li>
          );
        },
      )}
    </ul>
  );
}

function Results({
  report,
  locale,
  a,
  b,
}: {
  report: PlanComparison;
  locale: Locale;
  a: string;
  b: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [view, show] = useState("courses");
  const [filter, choose] = useState<CourseStatus | null>(null);
  const { courses, extras } = report;
  const moved = courses.filter((c) => c.moved);
  const rank = (row: Course) =>
    row.status === "missing"
      ? 0
      : row.moved
        ? 1
        : row.status === "pending"
          ? 2
          : 3;
  const current = courses
    .filter((c) => !filter || filter === c.status)
    .sort((x, y) => rank(x) - rank(y));
  return (
    <>
      <div
        role="group"
        aria-label={t("Filter by status", "按状态筛选")}
        className="mt-3 grid grid-cols-2 gap-2 @[28rem]/terms:grid-cols-4"
      >
        {statuses.map((status) => {
          const { label, icon, tone } = styles[status];
          const count = courses.filter((c) => c.status === status).length;
          return (
            <Button
              type="button"
              key={status}
              variant="ghost"
              aria-pressed={filter === status && view === "courses"}
              className={cn(
                "h-auto min-h-12 min-w-0 justify-start gap-1.5 rounded-xl px-2 py-2 text-meta whitespace-normal hover:brightness-[0.97] aria-pressed:ring-2 aria-pressed:ring-current aria-pressed:ring-inset sm:px-3",
                tone,
              )}
              onClick={() => {
                choose(filter === status ? null : status);
                show("courses");
              }}
            >
              <Iconify iconify={icon} size={15} />
              <span className="min-w-0 text-left">
                {text(locale, label[0], label[1])}
              </span>
              <b className="ml-auto text-card-title font-semibold tabular-nums">
                {count}
              </b>
            </Button>
          );
        })}
      </div>
      <p className="my-3 text-meta leading-relaxed text-muted-foreground">
        {t(
          "Courses in progress count as scheduled. Check degree credit with your college.",
          "在读计入已安排。课程是否满足毕业要求，以学院审核为准。",
        )}
      </p>
      <Tabs
        value={view}
        onValueChange={(next) => {
          choose(null);
          show(next);
        }}
        className="min-w-0"
      >
        <TabsList
          aria-label={t("Comparison view", "对比视图")}
          className="grid w-full grid-cols-[0.8fr_1.2fr_1fr_1fr] @[28rem]/terms:grid-cols-4"
        >
          {[
            ["courses", t("Courses", "课单课程"), t("All", "全部")],
            [
              "moved",
              t("Moved", "跨学期") + " " + moved.length,
              t("Moved", "跨学期") + " " + moved.length,
            ],
            [
              "extra",
              t("Only mine", "仅我的规划") + " " + extras.length,
              t("Extra", "其他") + " " + extras.length,
            ],
            ["terms", t("By term", "按学期"), t("Terms", "按学期")],
          ].map(([key, label, short]) => (
            <TabsTrigger
              key={key}
              value={key}
              aria-label={label}
              className="min-w-0 px-0.5 text-meta"
            >
              <span className="@[28rem]/terms:hidden">{short}</span>
              <span className="hidden @[28rem]/terms:inline">{label}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="courses" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border pb-2 text-meta">
            <span role="status" aria-live="polite" className="font-medium">
              {filter
                ? text(locale, styles[filter].label[0], styles[filter].label[1])
                : t("All courses", "全部课程")}{" "}
              · {current.length}
            </span>
            {filter && (
              <Button
                variant="link"
                className="h-8 px-0 text-meta"
                onClick={() => choose(null)}
              >
                {t("Show all", "显示全部")}
              </Button>
            )}
          </div>
          <CourseRows rows={current} locale={locale} />
        </TabsContent>
        <TabsContent value="moved" className="min-w-0">
          <CourseRows rows={moved} locale={locale} />
        </TabsContent>
        <TabsContent value="extra" className="min-w-0">
          {!extras.length ? (
            <p className="py-5 text-center text-muted-foreground">
              {t("No other courses in your plan.", "你的规划中没有其他课程。")}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {extras.map((r, i) => (
                <li
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-3 wrap-anywhere"
                >
                  <strong className="font-semibold">
                    {r.code || actualLabel(r, locale)}
                  </strong>
                  <span className="text-meta text-muted-foreground">
                    {semesterLabel(r.term, locale)} · {actualLabel(r, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
        <TabsContent value="terms" className="min-w-0">
          <p className="mb-3 text-meta leading-relaxed text-muted-foreground">
            {t(
              "Counts include reserved places. ? means credits still need verification.",
              "门数含预留位，? 表示学分待核。",
            )}
          </p>
          <TermComparison rows={report.terms} a={a} b={b} locale={locale} />
        </TabsContent>
      </Tabs>
    </>
  );
}
