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
import { semesterLabel } from "@/lib/planning/workspace";
import { matchTerms } from "@/lib/lists/plan-match";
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
        description={label + t(" · Only visible here", " · 仅自己可见")}
        open={open && ready}
        onOpenChange={setOpen}
        closeLabel={t("Close", "关闭")}
        className="max-w-3xl"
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
  const rows = matchTerms(terms, scenarioPlan(plan, choice?.id ?? null));
  const max = Math.max(18, ...rows.map((r) => Math.max(r.hours, r.load)));
  return (
    <div
      data-telemetry-private
      className="min-h-0 overflow-y-auto px-4 pb-5 text-control"
    >
      <div className="sticky top-0 z-10 grid gap-2 border-b bg-background py-3">
        <ChoiceSelect
          className="h-10 w-full min-w-0 rounded-lg border bg-white px-2"
          value={choice?.id ?? ""}
          onValueChange={(value) => select(value)}
          aria-label={t("Personal plan", "选择个人规划")}
        >
          <option value="">{t("My main plan", "我的主规划")}</option>
          {plan.scenarios?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </ChoiceSelect>
        <div className="grid grid-cols-2 gap-3 text-meta font-semibold">
          <span className="truncate text-teal-800">A · {label}</span>
          <span className="truncate text-[#6443b4]">
            B · {choice?.title ?? t("My main plan", "我的主规划")}
          </span>
        </div>
        <p className="text-meta text-muted-foreground">
          {t(
            "Shared courses appear once. ? = pending credits or slots.",
            "同学期相同课程只列一次。? 表示待核学分或预留位。",
          )}
        </p>
      </div>
      {rows.map((r) => (
        <section className="grid gap-2 border-b py-3" key={r.term}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 className="font-semibold">{semesterLabel(r.term, locale)}</h3>
            <span className="text-meta text-muted-foreground">
              {r.unknown || r.reserved
                ? t("Credits pending", "学分待核")
                : t("B − A", "学分差") +
                  " " +
                  (r.hours > r.load ? "+" : "") +
                  (r.hours - r.load)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-meta">
            {[r.onlyPlan, r.onlyMe].map((codes, i) => {
              const h = i ? r.hours : r.load;
              const pending = i ? r.unknown : r.reserved;
              return (
                <div key={i} className="grid min-w-0 content-start gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <b>
                      {i ? "B" : "A"}{" "}
                      {pending && !h
                        ? "?"
                        : h +
                          " " +
                          t("cr", "学分") +
                          (pending && i ? " + ?" : "")}
                    </b>
                    <div className="h-2 flex-1 rounded bg-slate-100">
                      <div
                        className={
                          i
                            ? "h-full rounded bg-[#795ace]"
                            : "h-full rounded bg-teal-600"
                        }
                        style={{ width: (h * 100) / max + "%" }}
                      />
                    </div>
                  </div>
                  {codes.map((c) => (
                    <span
                      className={i ? "text-[#6443b4]" : "text-teal-800"}
                      key={c}
                    >
                      {c}
                    </span>
                  ))}
                  {pending > 0 && (
                    <span className="text-amber-800">
                      {pending} {t("pending", "项待核")}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {!!r.both.length && (
            <p className="rounded-md bg-emerald-50 p-2 text-meta text-emerald-900">
              {t("Both", "共同")} · {r.both.join(" / ")}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
