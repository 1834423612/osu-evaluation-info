import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { academicYear, type Plan } from "@/lib/planning/model";
import {
  previewTransfer,
  type TransferPreview,
  type TransferRequest,
  type TransferScope,
} from "@/lib/planning/plan-transfer";
import { scenarioPlan } from "@/lib/planning/scenarios";
import { termOrder } from "@/lib/planning/schedule";
import { boardCourses, semesterLabel } from "@/lib/planning/workspace";
import { PlanningDialog } from "./planning-surface";

type Owner = string | null;
function period(scope: TransferScope, locale: Locale) {
  if (scope.kind === "term") return semesterLabel(scope.term, locale);
  if (scope.kind === "year") return [scope.year, scope.year + 1].join("–");
  return "";
}
export function TransferButton({
  scope,
  onOpen,
  locale,
}: {
  scope: TransferScope;
  onOpen: (scope: TransferScope) => void;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const quick = scope.kind !== "schedule";
  const name = period(scope, locale);
  const action =
    scope.kind === "year"
      ? t("Transfer year", "迁移学年")
      : scope.kind === "term"
        ? t("Transfer semester", "迁移学期")
        : t("Transfer plan", "迁移资料");
  const label = quick ? action + " · " + name : action;
  return (
    <Button
      type="button"
      size="sm"
      variant={quick ? "ghost" : "outline"}
      aria-label={label}
      title={label}
      className={
        quick
          ? "min-h-9 shrink-0 gap-1.5 px-2 text-meta text-teal-800 hover:bg-teal-50"
          : "shrink-0 max-[600px]:size-9 max-[600px]:p-0"
      }
      data-transfer-scope={scope.kind}
      data-transfer-period={
        scope.kind === "year"
          ? scope.year
          : scope.kind === "term"
            ? scope.term
            : undefined
      }
      onClick={() => onOpen(scope)}
    >
      <Iconify iconify="lucide:copy" size={16} />
      <span
        className={
          scope.kind === "year"
            ? "max-sm:sr-only"
            : quick
              ? ""
              : "max-[600px]:sr-only"
        }
      >
        {action}
      </span>
    </Button>
  );
}

function summary(plan: Plan, locale: Locale) {
  const courses = boardCourses(plan).length;
  const reports = plan.documents.filter((d) => d.source !== "manual").length;
  return text(
    locale,
    courses + " entries · " + reports + " reports",
    courses + " 项安排 · " + reports + " 份报告",
  );
}

function Details({
  preview,
  locale,
}: {
  preview: TransferPreview;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { items, request } = preview;
  const all = request.scope.kind === "all";
  const issues = {
    record: t(
      "Grades, registrations and other records stay in the source",
      "成绩、注册与其他记录留在来源资料",
    ),
    protected: t("Kept existing records", "保留目标已有记录"),
    existing: t("Kept existing placements", "保留目标已有安排"),
    campus: t("Different or uncertain campus", "校区不同或未确定"),
    group: t(
      "Kept alternative group together in the source",
      "整组备选保留在来源资料",
    ),
    settings: t("Kept existing simulation preferences", "保留目标模拟设置"),
    sections: t("Kept existing sections", "保留目标已选班次"),
  };
  const added = items.filter((item) => !item.issue);
  const skipped = items.filter((item) => item.issue);
  const rows = all
    ? boardCourses(scenarioPlan(preview.after, request.to)).map(
        ({ course: c, term }) => ({
          course:
            [c.subject, c.number].filter(Boolean).join(" ") || c.title || "",
          term,
        }),
      )
    : added;
  const grouped = new Map<string, string[]>();
  for (const item of rows)
    grouped.set(item.term, [
      ...(grouped.get(item.term) ?? []),
      item.course || t("Placeholder", "占位课"),
    ]);
  return (
    <div className="grid gap-2" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-1 text-control">
        <strong>{t("Preview", "迁移预览")}</strong>
        <span
          className="font-semibold text-teal-800 tabular-nums"
          data-transfer-count
        >
          {all ? t("After transfer", "迁移后") : t("To add", "将新增")} ·{" "}
          {rows.length}
        </span>
      </div>
      {rows.length > 0 && (
        <dl className="m-0 max-h-44 divide-y overflow-y-auto rounded-xl bg-muted/60 px-3 text-meta">
          {[...grouped]
            .sort(([a], [b]) => termOrder(a, b))
            .map(([term, codes]) => (
              <div
                key={term}
                className="grid grid-cols-[auto_1fr] items-baseline gap-3 py-2"
              >
                <dt className="font-semibold">{semesterLabel(term, locale)}</dt>
                <dd className="m-0 text-right wrap-anywhere text-muted-foreground">
                  {codes.join(" · ")}
                </dd>
              </div>
            ))}
        </dl>
      )}
      {skipped.length > 0 && (
        <details
          className="rounded-xl bg-amber-50 px-3 py-2 text-meta text-amber-950"
          data-transfer-conflicts
        >
          <summary className="cursor-pointer font-medium">
            {t("Left unchanged", "未合入")} · {skipped.length}
          </summary>
          <ul className="m-0 mt-2 grid max-h-44 list-none gap-2 overflow-y-auto p-0">
            {skipped.map(({ course, term, issue, at }, i) => (
              <li key={i} className="grid gap-0.5 wrap-anywhere">
                <strong>
                  {[semesterLabel(term, locale), course]
                    .filter(Boolean)
                    .join(" · ")}
                </strong>
                <span>
                  {issues[issue!]}
                  {at && at !== term && " · " + semesterLabel(at, locale)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!preview.changed && (
        <span role="status" className="text-meta text-muted-foreground">
          {t(
            "Nothing would change. Choose another scope or plan.",
            "没有可迁移的变化，请改选范围或资料。",
          )}
        </span>
      )}
    </div>
  );
}

export function PlanTransferDialog({
  locale,
  workspace,
  initial,
  active,
  commit,
  backup,
  onApplied,
  onClose,
}: {
  locale: Locale;
  workspace: Plan;
  initial: TransferScope;
  active: Owner;
  commit: (preview: TransferPreview, undo?: boolean) => Promise<void>;
  backup: () => void;
  onApplied: (id: Owner) => void;
  onClose: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [base, setBase] = useState(workspace);
  const [original] = useState(active);
  const [request, setRequest] = useState<TransferRequest>({
    from: active,
    to: active === null ? (base.scenarios?.[0]?.id ?? null) : null,
    scope: initial,
  });
  const { from, to, scope } = request;
  const [checked, setChecked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const running = useRef(false);
  const preview = useMemo(() => {
    try {
      return previewTransfer(base, request);
    } catch {
      return null;
    }
  }, [base, request]);
  const owners = [
    { id: null, title: t("My academic plan · Default", "我的学业规划 · 默认") },
    ...(base.scenarios ?? []),
  ];
  const title = (id: Owner) => {
    const item = owners.find((o) => o.id === id)!;
    return owners.filter((o) => o.title === item.title).length > 1
      ? item.title + " · " + (owners.indexOf(item) + 1)
      : item.title;
  };
  const stale =
    !working &&
    JSON.stringify(workspace) !== JSON.stringify(saved ? preview?.after : base);
  const whole = scope.kind === "all";
  const source = scenarioPlan(base, from);
  const target = scenarioPlan(base, to);
  const terms = [
    ...new Set([
      ...source.schedule.terms,
      ...boardCourses(source).map((r) => r.term),
      ...(source.schedule.groups ?? []).map(
        (g) => g.term?.replaceAll(" ", "") ?? "",
      ),
    ]),
  ]
    .filter((t) => /^(Autumn|Spring|Summer)20\d{2}$/.test(t))
    .sort(termOrder);
  const scopes: TransferScope[] = [
    { kind: "schedule" },
    { kind: "all" },
    ...[...new Set(terms.map(academicYear))].map((year) => ({
      kind: "year" as const,
      year,
    })),
    ...terms.map((term) => ({ kind: "term" as const, term })),
  ];
  let index = scopes.findIndex(
    (s) => s.kind === scope.kind && period(s, locale) === period(scope, locale),
  );
  if (index < 0) index = scopes.push(scope) - 1;
  function change(next: TransferRequest) {
    setError("");
    setChecked(false);
    setRequest(next);
  }
  function refresh() {
    if (!workspace.scenarios?.length) {
      onClose();
      return;
    }
    const has = (id: Owner) =>
      id === null || workspace.scenarios?.some((s) => s.id === id);
    const source = has(from) ? from : null;
    setBase(workspace);
    change({
      from: source,
      to:
        has(to) && to !== source
          ? to
          : source === null
            ? workspace.scenarios[0].id
            : null,
      scope,
    });
  }
  async function apply() {
    if (
      !preview?.changed ||
      stale ||
      running.current ||
      (!saved && whole && !checked)
    )
      return;
    setError("");
    running.current = true;
    setWorking(true);
    try {
      await commit(preview, saved);
      onApplied(saved ? original : to);
      if (saved) onClose();
      else setSaved(true);
    } catch (e) {
      setChecked(false);
      const code = e instanceof Error ? e.message : "";
      setError(
        code === "transfer_conflict"
          ? t(
              "Resolve the sync conflict before transferring.",
              "请先处理同步冲突，再迁移。",
            )
          : code === "transfer_stale"
            ? t(
                "The plan changed. Review the latest version.",
                "资料有更新，请重新预览。",
              )
            : t(
                "Could not save. Check local storage and try again.",
                "无法保存，请检查本机存储后重试。",
              ),
      );
    } finally {
      running.current = false;
      setWorking(false);
    }
  }
  const label = t("Transfer plan", "迁移资料");
  const close = t("Close", "关闭");
  return (
    <PlanningDialog
      open
      onOpenChange={(open) => {
        if (!open && !running.current) onClose();
      }}
      title={label}
      description={
        saved
          ? t("The source plan is unchanged.", "来源资料已保留。")
          : t(
              "Copy to another plan. The original stays available.",
              "复制到另一份资料，保留来源资料。",
            )
      }
      closeLabel={close}
      guard={false}
      detectFormChanges={false}
    >
      <div
        data-transfer-dialog
        data-telemetry-private
        className="rr-block grid min-w-0 gap-4 text-control"
      >
        {saved ? (
          <div
            role="status"
            data-transfer-success
            className="flex items-center gap-3 rounded-xl bg-teal-50 p-4 text-teal-950"
          >
            <Iconify
              iconify="lucide:circle-check"
              size={22}
              className="shrink-0"
            />
            <div className="min-w-0">
              <strong className="block wrap-anywhere">
                {t("Transferred to ", "已迁移至 ")}
                {title(to)}
              </strong>
              <span className="text-meta">
                {t(
                  "You can undo here until the next edit.",
                  "下次编辑前，可在此撤回。",
                )}
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="grid min-w-0 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              {(["from", "swap", "to"] as const).map((side) => {
                if (side === "swap")
                  return (
                    <Button
                      key={side}
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("Swap plans", "交换来源和目标")}
                      className="justify-self-center rounded-full text-teal-800 max-sm:rotate-90"
                      disabled={working}
                      onClick={() => change({ from: to, to: from, scope })}
                    >
                      <Iconify iconify="lucide:arrow-left-right" size={17} />
                    </Button>
                  );
                const value = request[side];
                const caption =
                  side === "from" ? t("From", "来源资料") : t("To", "目标资料");
                return (
                  <label key={side} className="grid min-w-0 gap-1">
                    <span className="font-semibold">{caption}</span>
                    <ChoiceSelect
                      aria-label={caption}
                      data-transfer-plan={side}
                      value={value ?? "__primary__"}
                      className="w-full"
                      disabled={working}
                      onValueChange={(v) => {
                        const id = v === "__primary__" ? null : v;
                        change(
                          side === "from"
                            ? { from: id, to: id === to ? from : to, scope }
                            : { from: from === id ? to : from, to: id, scope },
                        );
                      }}
                    >
                      {owners.map(({ id }) => (
                        <option key={id ?? ""} value={id ?? "__primary__"}>
                          {title(id)}
                        </option>
                      ))}
                    </ChoiceSelect>
                    <span className="text-meta text-muted-foreground">
                      {summary(side === "from" ? source : target, locale)}
                    </span>
                  </label>
                );
              })}
            </div>
            <label className="grid min-w-0 gap-1">
              <span className="font-semibold">
                {t("What to transfer", "迁移范围")}
              </span>
              <ChoiceSelect
                aria-label={t("What to transfer", "迁移范围")}
                data-transfer-mode
                value={index}
                className="w-full"
                disabled={working}
                onValueChange={(i) =>
                  change({ ...request, scope: scopes[Number(i)] })
                }
              >
                {scopes.map((s, i) => (
                  <option key={i} value={i}>
                    {s.kind === "all"
                      ? t("Entire plan including BDP", "整份资料（含 BDP）")
                      : s.kind === "schedule"
                        ? t("Timetable only", "仅课表")
                        : period(s, locale) +
                          " · " +
                          (s.kind === "year"
                            ? t("Academic year", "学年")
                            : t("Semester", "学期"))}
                  </option>
                ))}
              </ChoiceSelect>
              <span className="text-meta text-muted-foreground">
                {whole
                  ? t(
                      "Replaces the destination’s BDP, results and schedule. Keeps its name, shared calendars and other plans.",
                      "替换目标的 BDP、成绩和课表。保留目标名称、共享日历和其他资料。",
                    )
                  : t(
                      "Add planned classes, alternatives and sections. Keep the destination’s BDP, grades and existing classes.",
                      "合入已安排的计划课、备选组和班次。保留目标的 BDP、成绩和已有课程。",
                    )}
              </span>
            </label>
            {preview ? (
              <Details preview={preview} locale={locale} />
            ) : (
              <div role="alert">
                {t(
                  "Cannot combine these plans. Check plan limits or choose a smaller scope.",
                  "无法合入，请检查资料容量或缩小范围。",
                )}
              </div>
            )}
            {whole && (
              <div className="grid gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={backup}
                  disabled={working || stale}
                >
                  <Iconify iconify="lucide:download" size={16} />
                  {t("Back up all plans", "备份全部资料")}
                </Button>
                <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-amber-50 p-3 text-amber-950">
                  <Checkbox
                    className="mt-0.5"
                    data-transfer-check
                    checked={checked}
                    disabled={working || stale}
                    onCheckedChange={setChecked}
                  />
                  <span className="min-w-0 wrap-anywhere">
                    {t(
                      "Replace all saved contents of ",
                      "我确认替换这份资料的全部已保存内容 · ",
                    )}
                    <strong>{title(to)}</strong>
                  </span>
                </label>
              </div>
            )}
          </>
        )}
        {stale ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2 text-meta text-amber-900"
            role="alert"
            data-transfer-stale
          >
            {saved
              ? t("A newer edit prevents undo.", "资料已更新，无法撤回。")
              : t("Your plans changed.", "资料有更新。")}
            {!saved && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refresh}
              >
                {t("Refresh preview", "重新预览")}
              </Button>
            )}
          </div>
        ) : (
          error && (
            <div role="alert" className="text-meta text-amber-900">
              {error}
            </div>
          )
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={working}
          >
            {saved ? close : t("Cancel", "取消")}
          </Button>
          <Button
            type="button"
            data-transfer-confirm
            disabled={
              working ||
              stale ||
              !preview?.changed ||
              (!saved && whole && !checked)
            }
            onClick={apply}
          >
            {working
              ? t("Saving…", "保存中…")
              : saved
                ? t("Undo transfer", "撤回迁移")
                : whole
                  ? t("Confirm replacement", "确认替换")
                  : t("Merge timetable", "合入课表")}
          </Button>
        </div>
      </div>
    </PlanningDialog>
  );
}
