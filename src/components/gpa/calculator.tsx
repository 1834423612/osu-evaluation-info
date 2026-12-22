"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { usePreferences } from "@/hooks/use-preferences";
import { authClient } from "@/lib/auth/client";
import { text, type Locale } from "@/lib/i18n";
import { calculateGpa, displayGpa } from "@/lib/gpa/calculation";
import {
  planningScope,
  subscribePlanningScope,
  planningState,
  PLANNING_EVENT,
} from "@/lib/planning/client-sync";
import { PLAN_STORAGE_KEY, emptyPlan, type Plan } from "@/lib/planning/model";
import { scenarioPlan } from "@/lib/planning/scenarios";
import { Transcript, GpaRules } from "./transcript";
import { Predictions } from "./predictions";

export function GpaCalculator() {
  const { locale } = usePreferences();
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  const { data: session, isPending } = authClient.useSession();
  const ready = !isPending && account === (session?.user.id ?? null);
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader active="gpa" />
      <AppShell className="rr-block max-w-[1160px]" data-telemetry-private>
        {ready ? (
          <AccountCalculator key={account} account={account} locale={locale} />
        ) : (
          <p role="status">
            {text(locale, "Loading calculator…", "正在加载计算器…")}
          </p>
        )}
      </AppShell>
      <AppFooter />
    </div>
  );
}

function AccountCalculator({
  account,
  locale,
}: {
  account: string | null;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [workspace, setWorkspace] = useState<Plan | null>();
  const [selected, select] = useState("");
  const [tab, changeTab] = useState("record");
  useEffect(() => {
    function readSelection() {
      select(
        new URLSearchParams(window.location.hash.slice(1)).get("plan") ?? "",
      );
      changeTab("record");
    }
    function refresh() {
      try {
        // An account without a local sync record must never inherit guest grades.
        const canRead =
          planningScope() === account &&
          (!account ||
            localStorage.getItem(PLAN_STORAGE_KEY + ":account:" + account));
        setWorkspace(canRead ? planningState(account).plan : null);
      } catch {
        setWorkspace(null);
      }
    }
    readSelection();
    refresh();
    window.addEventListener("hashchange", readSelection);
    window.addEventListener(PLANNING_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("hashchange", readSelection);
      window.removeEventListener(PLANNING_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [account]);
  const current =
    workspace?.scenarios?.find((s) => s.id === selected)?.id ?? "";
  const plan = useMemo(
    () => (workspace ? scenarioPlan(workspace, current || null) : emptyPlan()),
    [workspace, current],
  );
  const grades = useMemo(() => calculateGpa(plan), [plan]);
  const { total, earnedBySource } = grades;
  const planning = current ? "/planning?plan=" + current : "/planning";
  if (workspace === undefined)
    return <p role="status">{t("Reading grades…", "正在读取成绩…")}</p>;
  return (
    <>
      <PageHeader
        title={t("GPA calculator", "GPA 计算器")}
        description={t(
          "Undergraduate estimate from the grades in your plan.",
          "根据学期规划中已有的成绩估算本科 GPA。",
        )}
        actions={
          <>
            {!!workspace?.scenarios?.length && (
              <ChoiceSelect
                aria-label={t("Plan", "规划方案")}
                value={current}
                onValueChange={(id) => {
                  window.location.hash = id ? "plan=" + id : "";
                }}
                className="min-h-10 max-w-56"
              >
                <option value="">{t("My main plan", "我的主规划")}</option>
                {workspace.scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </ChoiceSelect>
            )}
            <Button variant="outline" asChild>
              <a href={planning}>
                <Iconify iconify="lucide:calendar-days" />
                {t("Semester planning", "学期规划")}
                <Iconify iconify="lucide:arrow-up-right" />
              </a>
            </Button>
          </>
        }
      />
      <div className="mb-5 rounded-2xl border border-border bg-card">
        <dl
          data-gpa-summary
          className="grid min-w-0 grid-cols-3 divide-x divide-border py-4 text-meta sm:py-6 sm:text-control"
        >
          {[
            [
              t("Cumulative GPA", "累计 GPA"),
              displayGpa(total.gpa),
              "lucide:chart-no-axes-combined",
            ],
            [t("GPA hours", "GPA 学分"), total.units, "lucide:calculator"],
            [t("Earned hours", "已获学分"), total.earned, "lucide:book-open"],
          ].map(([label, value, icon], i) => (
            <div
              key={label}
              className="flex min-w-0 flex-col-reverse items-center justify-end gap-1.5 px-1 text-center sm:grid sm:grid-cols-[auto_minmax(0,1fr)] sm:grid-rows-2 sm:gap-x-3 sm:gap-y-0 sm:px-5 sm:text-left lg:px-8"
            >
              <dt className="contents">
                <span className="row-span-2 hidden size-11 place-content-center rounded-xl bg-muted text-muted-foreground sm:grid">
                  <Iconify iconify={String(icon)} size={22} />
                </span>
                <span className="text-muted-foreground">{label}</span>
              </dt>
              <dd
                className={
                  "text-section-title font-semibold wrap-anywhere tabular-nums sm:text-page-title " +
                  (!i ? "text-primary" : "")
                }
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {(earnedBySource.transfer > 0 || earnedBySource.exam > 0) && (
          <div
            data-earned-breakdown
            className="mx-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border py-3 text-meta sm:mx-5 lg:mx-8"
          >
            <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
              {[
                [
                  t("OSU courses", "校内课程"),
                  earnedBySource.institutional,
                  "bg-teal-600",
                ],
                [
                  t("Transfer", "转学分"),
                  earnedBySource.transfer,
                  "bg-blue-600",
                ],
                [t("Exams", "考试学分"), earnedBySource.exam, "bg-violet-600"],
              ].map(([label, value, color]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={"size-2 rounded-full " + color}
                  />
                  {label}
                  <strong>{value}</strong>
                </span>
              ))}
            </div>
            <p className="text-muted-foreground">
              {t(
                "Transfer and exam credit add to earned hours only.",
                "转学和考试折抵仅计入已获学分，不计入校内修课或 GPA。",
              )}
            </p>
          </div>
        )}
      </div>
      <Tabs value={tab} onValueChange={changeTab} className="gap-4">
        <TabsList
          aria-label={t("GPA tools", "GPA 工具")}
          className="grid w-full grid-cols-3 rounded-xl bg-muted p-1 sm:max-w-xl"
        >
          <TabsTrigger value="record">
            <Iconify className="max-sm:hidden" iconify="lucide:book-open" />
            {t("Grades", "已有成绩")}
          </TabsTrigger>
          <TabsTrigger value="try">
            <Iconify className="max-sm:hidden" iconify="lucide:calculator" />
            {t("What if", "学期模拟")}
          </TabsTrigger>
          <TabsTrigger value="goal">
            <Iconify className="max-sm:hidden" iconify="lucide:trending-up" />
            {t("GPA goal", "目标反推")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="record">
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Transcript
              grades={grades}
              locale={locale}
              planning={planning}
              onTry={() => changeTab("try")}
            />
            <GpaRules locale={locale} />
          </div>
        </TabsContent>
        <Predictions
          key={current}
          account={account}
          locale={locale}
          total={total}
          plan={plan}
        />
      </Tabs>
    </>
  );
}
