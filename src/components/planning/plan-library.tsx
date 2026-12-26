"use client";
import { useToolbarMenu } from "./planning-toolbar";
import { PlanningDialog, PlanningSurface } from "./planning-surface";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { createScenario } from "@/lib/planning/scenarios";
import type { Plan } from "@/lib/planning/model";
import type { PlanRecovery } from "./use-plan-recovery";
export function PlanLibrary({
  workspace,
  recovery,
  update,
  active,
  select,
  locale,
  disabled,
}: {
  workspace: Plan;
  recovery: PlanRecovery;
  update: (edit: (p: Plan) => Plan) => void;
  active: string | null;
  select: (id: string | null) => void;
  locale: Locale;
  disabled: boolean;
}) {
  const menu = useToolbarMenu();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [mode, setMode] = useState<"new" | "rename" | "delete" | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const current = workspace.scenarios?.find((s) => s.id === active);
  const [confirmBase, setConfirmBase] = useState<Plan | null>(null);
  const trashLabel = t("Recently deleted", "回收站");
  const canClear = !!(
    workspace.documents.length ||
    workspace.programs.length ||
    workspace.semesters.length ||
    workspace.schedule.terms.length ||
    workspace.schedule.groups?.length
  );
  function remove() {
    if (current) {
      void recovery.discard(workspace, current.id).then((ok) => {
        if (ok) select(null);
      });
    } else {
      setConfirmBase(workspace);
      setError("");
      setMode("delete");
    }
  }
  async function save() {
    try {
      if (mode === "new") {
        const id = browserUuid();
        update((p) => createScenario(p, name, id));
        select(id);
      } else if (mode === "rename") {
        update((p) => ({
          ...p,
          scenarios: p.scenarios?.map((s) =>
            s.id === active ? { ...s, title: name.trim() } : s,
          ),
        }));
      } else {
        if (
          !confirmBase ||
          active !== null ||
          !(await recovery.discard(confirmBase, null))
        )
          throw Error("recovery_stale");
        select(null);
      }
      setMode(null);
    } catch {
      setError(
        t(
          "Unable to save. Check the plan limit or local storage.",
          "保存失败，请检查方案数量上限与本地存储。",
        ),
      );
    }
  }
  return (
    <>
      <div
        className="mb-4.5 flex flex-wrap items-center gap-3.5 p-[18px_0] [border-block:1px_solid_var(--line)] max-[600px]:items-stretch [&_p]:m-0 [&_p]:max-w-[48ch] [&_p]:[flex:1] [&_p]:text-meta [&_p]:text-muted-foreground max-[600px]:[&_p]:[flex-basis:100%]"
        data-plan-library
        data-telemetry-private
      >
        <div className="contents max-[600px]:hidden">
          <label className="grid min-w-[min(260px,_100%)] gap-1.5 text-meta max-[600px]:w-full">
            <strong>{t("Workspace", "规划工作区")}</strong>
            <ChoiceSelect
              className="border-0 bg-transparent px-1 font-semibold text-primary hover:bg-muted"
              value={active ?? "__primary__"}
              disabled={disabled}
              onValueChange={(value) =>
                select(value === "__primary__" ? null : value)
              }
              aria-label={t("Choose planning workspace", "选择规划工作区")}
            >
              <option value="__primary__">
                {t("My academic plan", "我的学业规划")}
              </option>
              {workspace.scenarios?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <p>
            {current
              ? t(
                  "Independent plan · kept separate from your academic record",
                  "独立方案 · 与个人学业记录分开保存",
                )
              : t(
                  "Your academic record and personal semesters",
                  "个人学业记录与学期安排",
                )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              aria-label={t("New independent plan", "新建独立方案")}
              disabled={disabled || (workspace.scenarios?.length ?? 0) >= 20}
              onClick={() => {
                setName("");
                setError("");
                setMode("new");
              }}
            >
              <Iconify iconify="lucide:plus" size={15} />
              <span className="max-[600px]:hidden">
                {t("New plan", "新建方案")}
              </span>
            </Button>
            {current ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  aria-label={t("Rename plan", "重命名方案")}
                  onClick={() => {
                    setName(current.title);
                    setError("");
                    setMode("rename");
                  }}
                >
                  <Iconify iconify="lucide:pencil" size={15} />
                  {t("Rename", "重命名")}
                </Button>
              </>
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={disabled || recovery.pending || (!current && !canClear)}
              data-plan-delete=""
              aria-label={
                current
                  ? t("Delete independent plan", "删除独立方案")
                  : t("Clear main plan", "清空默认资料")
              }
              title={
                current
                  ? t("Move to trash", "移至回收站")
                  : t("Clear main plan", "清空默认资料")
              }
              onClick={remove}
            >
              <Iconify iconify="lucide:trash2" size={15} />
            </Button>
            <Button
              data-plan-trash=""
              variant="ghost"
              size="icon-sm"
              className="relative text-teal-800"
              disabled={disabled}
              aria-label={trashLabel}
              title={trashLabel}
              onClick={() => recovery.show(true)}
            >
              <Iconify iconify="lucide:history" size={16} />
              {recovery.entries.length > 0 && (
                <span className="absolute -top-1 -right-1 grid size-4 place-content-center rounded-full bg-teal-100 text-meta text-teal-900 tabular-nums">
                  {recovery.entries.length}
                </span>
              )}
            </Button>
          </div>
        </div>
        <div className="hidden min-w-0 max-[600px]:flex max-[600px]:w-full max-[600px]:items-center max-[600px]:gap-0.5">
          <DropdownMenu.Root modal {...menu.root}>
            <DropdownMenu.Trigger asChild {...menu.trigger}>
              <button
                className="inline-flex min-h-8 w-fit min-w-0 shrink cursor-pointer items-center gap-[5px] bg-transparent p-[5px_6px] text-meta text-foreground [border:0] [&_>_span]:min-w-0 [&_>_span]:overflow-hidden [&_>_span]:text-left [&_>_span]:text-ellipsis [&_>_span]:whitespace-nowrap [&_>_svg]:shrink-0"
                disabled={disabled}
                aria-label={t("Choose planning workspace", "选择规划工作区")}
              >
                <span>
                  {current?.title ?? t("My academic plan", "我的学业规划")}
                </span>
                <Iconify iconify="lucide:chevron-down" size={13} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <PlanningSurface>
                <DropdownMenu.Content
                  className="z-[8500] max-h-[min(280px,_var(--radix-dropdown-menu-content-available-height))] w-[min(260px,_calc(100vw_-_24px))] overflow-y-auto rounded-[9px] bg-card p-[5px] text-meta text-foreground [box-shadow:0_8px_24px_color-mix(in_srgb,_var(--ink)_16%,_transparent)] [border:1px_solid_var(--line)]"
                  align="start"
                  sideOffset={8}
                  collisionPadding={12}
                  data-telemetry-private
                >
                  <DropdownMenu.RadioGroup
                    value={active ?? "__primary__"}
                    onValueChange={(value) =>
                      select(value === "__primary__" ? null : value)
                    }
                  >
                    {[
                      {
                        id: "__primary__",
                        title: t("My academic plan", "我的学业规划"),
                      },
                      ...(workspace.scenarios ?? []),
                    ].map((item) => (
                      <DropdownMenu.RadioItem
                        key={item.id}
                        className="flex min-h-8 cursor-pointer items-center gap-[7px] rounded-[5px] p-[6px_8px] leading-[1.4] [outline:none] [&_>_span:last-child]:overflow-hidden [&_>_span:last-child]:text-ellipsis [&_>_span:last-child]:whitespace-nowrap [&[data-disabled]]:pointer-events-none [&[data-disabled]]:opacity-[0.45] [&[data-highlighted]]:[background:var(--subtle-surface)] [&[data-state='checked']]:font-semibold [&[data-state='checked']]:text-primary"
                        value={item.id}
                        title={item.title}
                      >
                        <span className="w-3.5 shrink-0">
                          <DropdownMenu.ItemIndicator>
                            <Iconify iconify="lucide:check" size={13} />
                          </DropdownMenu.ItemIndicator>
                        </span>
                        <span>{item.title}</span>
                      </DropdownMenu.RadioItem>
                    ))}
                  </DropdownMenu.RadioGroup>
                  {current ? (
                    <>
                      <DropdownMenu.Separator className="m-[4px_0] h-[1px] bg-border" />
                      <DropdownMenu.Item
                        className="flex min-h-8 cursor-pointer items-center gap-[7px] rounded-[5px] p-[6px_8px] leading-[1.4] [outline:none] [&_>_span:last-child]:overflow-hidden [&_>_span:last-child]:text-ellipsis [&_>_span:last-child]:whitespace-nowrap [&[data-disabled]]:pointer-events-none [&[data-disabled]]:opacity-[0.45] [&[data-highlighted]]:[background:var(--subtle-surface)] [&[data-state='checked']]:font-semibold [&[data-state='checked']]:text-primary"
                        onSelect={() =>
                          setTimeout(() => {
                            setName(current.title);
                            setError("");
                            setMode("rename");
                          }, 0)
                        }
                      >
                        <Iconify iconify="lucide:pencil" size={13} />
                        {t("Rename this plan", "重命名这个规划")}
                      </DropdownMenu.Item>
                    </>
                  ) : null}
                  <DropdownMenu.Item
                    data-plan-delete=""
                    disabled={recovery.pending || (!current && !canClear)}
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 outline-none data-disabled:opacity-50 data-highlighted:bg-muted"
                    onSelect={() => setTimeout(remove, 0)}
                  >
                    <Iconify iconify="lucide:trash2" size={15} />
                    {current
                      ? t("Delete this plan", "删除这个规划")
                      : t("Clear main plan", "清空默认资料")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    data-plan-trash=""
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-teal-800 outline-none data-highlighted:bg-muted"
                    onSelect={() => setTimeout(() => recovery.show(true), 0)}
                  >
                    <Iconify iconify="lucide:history" size={15} />
                    {trashLabel}
                    <span className="ms-auto rounded-md bg-teal-50 px-2 tabular-nums">
                      {recovery.entries.length}
                    </span>
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </PlanningSurface>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          {current && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-primary max-[430px]:hidden"
              disabled={disabled}
              aria-label={t("Rename plan", "重命名方案")}
              title={t("Rename plan", "重命名方案")}
              onClick={() => {
                setName(current.title);
                setError("");
                setMode("rename");
              }}
            >
              <Iconify iconify="lucide:pencil" size={14} />
            </Button>
          )}
          <button
            className="inline-flex min-h-8 w-7.5 shrink-0 cursor-pointer items-center justify-center gap-[5px] bg-transparent p-[5px_6px] text-meta text-foreground text-primary [border:0] [&_>_svg]:shrink-0"
            disabled={disabled || (workspace.scenarios?.length ?? 0) >= 20}
            aria-label={t("New independent plan", "新建独立方案")}
            onClick={() => {
              setName("");
              setError("");
              setMode("new");
            }}
          >
            <Iconify iconify="lucide:plus" size={15} />
          </button>
        </div>
      </div>
      <PlanningDialog
        open={!!mode}
        onOpenChange={(open) => {
          if (!open) setMode(null);
        }}
        title={
          mode === "new"
            ? t("New independent plan", "新建独立方案")
            : mode === "rename"
              ? t("Rename plan", "重命名方案")
              : t("Clear the main plan?", "清空默认资料？")
        }
        description={
          mode === "delete"
            ? t(
                "Removes the main plan’s BDP, results and schedule on synced devices. Other plans and calendars stay. Recovery is local to this browser.",
                "将同步清空默认资料的 BDP、成绩和课表。其他资料和日历保留，回收站仅在本机可用。",
              )
            : t(
                "Give an alternative course combination its own name.",
                "为另一种课程组合起一个独立名称。",
              )
        }
        closeLabel={t("Close", "关闭")}
      >
        <form
          className="grid gap-4 [&_:where(input,_button,_a):focus-visible]:[outline:2px_solid_var(--primary)] [&_:where(input,_button,_a):focus-visible]:outline-offset-[3px] [&_:where(input:not([type='checkbox']),_select)]:min-h-10 [&_:where(input:not([type='checkbox']),_select)]:w-full [&_:where(input:not([type='checkbox']),_select)]:min-w-0 [&_:where(input:not([type='checkbox']),_select)]:rounded-[8px] [&_:where(input:not([type='checkbox']),_select)]:bg-card [&_:where(input:not([type='checkbox']),_select)]:p-[10px_12px] [&_:where(input:not([type='checkbox']),_select)]:text-foreground [&_:where(input:not([type='checkbox']),_select)]:[border:1px_solid_var(--line)] [&_label]:grid [&_label]:gap-[7px] [&_label]:text-control [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.6] [&_p]:text-muted-foreground"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {mode !== "delete" ? (
            <label>
              <span className="flex justify-between gap-2">
                <span> {t("Plan name", "方案名称")}</span>
                <span className="text-muted-foreground tabular-nums">
                  {name.length}/60
                </span>
              </span>
              <input
                aria-label={t("Plan name", "方案名称")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
                autoFocus
              />
            </label>
          ) : (
            <p className="rounded-lg bg-destructive/5 px-3 py-2 font-semibold wrap-anywhere text-destructive!">
              {t("My academic plan", "我的学业规划")}
            </p>
          )}
          {error ? <p role="alert">{error}</p> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMode(null)}
            >
              {t("Cancel", "取消")}
            </Button>
            <Button
              variant={mode === "delete" ? "destructive" : "default"}
              disabled={recovery.pending || (mode !== "delete" && !name.trim())}
            >
              {mode === "delete"
                ? t("Clear plan", "清空资料")
                : t("Save plan", "保存方案")}
            </Button>
          </div>
        </form>
      </PlanningDialog>
    </>
  );
}
