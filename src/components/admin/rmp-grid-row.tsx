"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { memo, type ClipboardEvent } from "react";
import { Eye, Pencil, RotateCcw } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import type { RmpAdminRow } from "@/lib/rmp/admin-types";
import { courseMatchReason } from "@/lib/rmp/course-match-reason";
import {
  editedFields,
  gridError,
  gridFields,
  gridKey,
  gridStates,
  gridReviewStates,
  type GridDraft,
  type GridFields,
  type GridAction,
} from "@/lib/rmp/admin-draft";
import { cn } from "@/lib/utils";

export const RmpGridRow = memo(function RmpGridRow({
  row,
  draft,
  index,
  zh,
  selected,
  locked,
  issue,
  edit,
  select,
  inspect,
  undo,
  lookup,
  paste,
}: {
  row: RmpAdminRow;
  draft?: GridDraft;
  index: number;
  zh: boolean;
  selected: boolean;
  locked: boolean;
  issue?: string;
  edit: (row: RmpAdminRow, patch: Partial<GridFields>) => void;
  select: (row: RmpAdminRow) => void;
  inspect: (row: RmpAdminRow) => void;
  undo: (row: RmpAdminRow) => void;
  lookup: (campus: string, q: string) => void;
  paste: (row: RmpAdminRow, col: "course" | "reason", values: string[]) => void;
}) {
  const t = (a: string, b: string) => (zh ? b : a);
  const fields = draft?.fields ?? gridFields(row),
    changed = draft ? editedFields(draft.row, fields) : [];
  const disabled = locked || row.sourcePresent === false;
  const name = (v: string) => v + " · " + (row.token || "∅") + " · " + row.name;
  const cell = (field: keyof GridFields) =>
    cn(
      `border-l border-border/70 p-0 align-middle max-xl:border-0 max-xl:px-1 max-xl:pt-1 ${field === "course" ? "max-xl:col-span-2 max-xl:col-start-1 max-xl:row-start-3" : field === "action" ? "max-xl:col-span-2 max-xl:col-start-3 max-xl:row-start-3" : "max-xl:col-span-full max-xl:row-start-4"}`,
      !changed.includes(field) && "xl:bg-[#f5f0fa]",
      changed.includes(field) &&
        "bg-amber-100/80 shadow-[inset_2px_0_#aa6406] dark:bg-amber-950",
    );
  const fieldStyle =
    "block min-h-10 w-full rounded-none border-0 border-b border-[#8c79a9] bg-transparent px-2 py-1 text-control text-foreground placeholder:text-[#746685] hover:bg-[#eae2f4] focus:bg-card disabled:border-transparent max-xl:bg-[#f4eef8] focus:outline-2 focus:-outline-offset-2 focus:outline-primary disabled:opacity-65";
  const pasteColumn = (
    e: ClipboardEvent<HTMLInputElement>,
    col: "course" | "reason",
  ) => {
    const value = e.clipboardData.getData("text/plain");
    if (!/[\r\n\t]/.test(value)) return;
    e.preventDefault();
    paste(
      row,
      col,
      value.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n"),
    );
  };
  return (
    <TableRow
      data-grid-row={gridKey(row)}
      data-dirty={!!draft || undefined}
      aria-selected={selected}
      className={cn(
        "group text-control max-xl:grid max-xl:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_4.25rem] max-xl:items-start max-xl:gap-y-2 max-xl:py-3 max-xl:[&>td]:min-w-0 max-xl:[&>td]:overflow-hidden",
        selected && "bg-accent/45",
        issue && "bg-destructive/5",
      )}
    >
      <TableCell className="border-border p-0 text-center align-middle max-xl:col-start-1 max-xl:row-start-1 max-xl:pt-0.5 xl:sticky xl:left-0 xl:z-[2] xl:w-10 xl:border-r xl:bg-card">
        <Checkbox
          className="align-middle"
          checked={selected}
          disabled={locked}
          aria-label={name(t("Select row", "选择行"))}
          onCheckedChange={() => select(row)}
        />
      </TableCell>
      <TableCell className="border-border align-middle max-xl:col-start-2 max-xl:row-start-1 max-xl:px-0.5 max-xl:py-0 xl:sticky xl:left-10 xl:z-[2] xl:border-r xl:bg-card xl:px-2 xl:py-1.5 xl:shadow-[1px_0_var(--line)]">
        <button
          type="button"
          onClick={() => inspect(row)}
          aria-label={name(t("Inspect evidence", "查看证据"))}
          className="flex w-full items-center gap-1.5 rounded-sm text-left font-semibold hover:text-primary focus-visible:outline-primary"
        >
          {draft && (
            <Pencil
              size={13}
              className="shrink-0 text-amber-700"
              aria-label={t("Edited", "已修改")}
            />
          )}
          <span className="text-[#554186] max-xl:wrap-anywhere xl:truncate">
            {row.token || t("(empty)", "（空标签）")}
          </span>
        </button>
        <span className="block text-xs text-muted-foreground tabular-nums">
          {t("Row", "行")} {index}
        </span>
      </TableCell>
      <TableCell className="align-middle max-xl:col-start-3 max-xl:row-start-1 max-xl:px-1 max-xl:py-0 xl:px-2.5 xl:py-1.5">
        <button
          type="button"
          onClick={() => inspect(row)}
          className="block max-w-full text-left font-medium hover:underline max-xl:wrap-anywhere xl:truncate"
        >
          {row.name}
        </button>
        <span
          title={row.department + " · #" + row.professorId}
          className="block text-xs text-muted-foreground max-xl:wrap-anywhere xl:truncate"
        >
          {row.department ? row.department + " · " : ""}#{row.professorId}
        </span>
      </TableCell>
      <TableCell className="align-middle text-xs font-medium max-xl:col-start-1 max-xl:row-start-2 max-xl:px-0.5 max-xl:py-0 xl:px-2.5 xl:py-1">
        {row.campus}
      </TableCell>
      <TableCell className="align-middle max-xl:col-span-2 max-xl:col-start-2 max-xl:row-start-2 max-xl:p-0 xl:px-2 xl:py-1">
        <span
          className={cn(
            "inline-flex max-w-full items-center gap-1.5 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
            row.state === "accepted" || row.state === "bound"
              ? "bg-emerald-50 text-emerald-800"
              : row.state === "ambiguous" || row.state === "stale"
                ? "bg-amber-50 text-amber-900"
                : "bg-muted text-muted-foreground",
          )}
        >
          <span
            className="size-1.5 shrink-0 rounded-full bg-current"
            aria-hidden
          />
          {gridStates[row.state]?.[zh ? 1 : 0] ?? row.state}
        </span>
        <span className="mt-0.5 block text-meta text-muted-foreground">
          {gridReviewStates[row.reviewState]?.[zh ? 1 : 0]}
        </span>
        {(row.state === "ambiguous" || row.state === "unresolved") && (
          <button
            type="button"
            onClick={() => inspect(row)}
            className="mt-1 block max-w-full rounded-sm text-left text-meta hover:underline"
          >
            {courseMatchReason(row, zh)}
            {row.candidates.length > 0 && (
              <span className="block break-words text-muted-foreground">
                {t("Candidates", "候选")} ·{" "}
                {row.candidates.slice(0, 2).join(" / ")}
                {row.candidates.length > 2 && ` +${row.candidates.length - 2}`}
              </span>
            )}
          </button>
        )}
        {issue && (
          <button
            type="button"
            onClick={() => inspect(row)}
            className="block text-left text-xs font-medium text-destructive"
          >
            {gridError(issue, zh)}
          </button>
        )}
      </TableCell>
      <TableCell className={cell("course")}>
        <span
          aria-hidden
          className="block pl-1 text-meta text-[#614e85] xl:hidden"
        >
          {t("Official course", "官方课号")}
        </span>
        <input
          aria-label={name(t("Official course", "官方课号"))}
          data-col="course"
          list="rmp-grid-courses"
          className={fieldStyle}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={fields.course}
          placeholder={t("Enter code", "填写课号")}
          onFocus={() => lookup(row.campus, fields.course || row.token)}
          onPaste={(e) => pasteColumn(e, "course")}
          onChange={(e) => {
            edit(row, { course: e.target.value });
            lookup(row.campus, e.target.value);
          }}
        />
      </TableCell>
      <TableCell className={cell("action")}>
        <span
          aria-hidden
          className="block pl-1 text-meta text-[#614e85] xl:hidden"
        >
          {t("Decision", "绑定操作")}
        </span>
        <ChoiceSelect
          aria-label={name(t("Decision", "绑定操作"))}
          data-col="action"
          className={cn(fieldStyle, "flex justify-between gap-1")}
          disabled={disabled}
          value={fields.action}
          onValueChange={(value) => edit(row, { action: value as GridAction })}
        >
          <option value="">{t("Choose…", "选择…")}</option>
          <option value="bind">{t("Bind", "绑定")}</option>
          <option value="unbind">{t("Unbind", "解绑")}</option>
          <option value="reject">{t("Reject", "拒绝")}</option>
        </ChoiceSelect>
      </TableCell>
      <TableCell className={cell("reason")}>
        <span
          aria-hidden
          className="block pl-1 text-meta text-[#614e85] xl:hidden"
        >
          {t("Reason", "修改理由")}
        </span>
        <input
          aria-label={name(t("Decision reason", "绑定理由"))}
          data-col="reason"
          className={fieldStyle}
          value={fields.reason}
          placeholder={t("Reason for change", "填写修改理由")}
          disabled={disabled}
          maxLength={2000}
          onPaste={(e) => pasteColumn(e, "reason")}
          onChange={(e) => edit(row, { reason: e.target.value })}
        />
      </TableCell>
      <TableCell className="border-border/70 text-right align-middle tabular-nums max-xl:col-start-4 max-xl:row-start-2 max-xl:p-0 max-xl:text-meta xl:border-l xl:px-2 xl:py-1">
        {row.reviewCount.toLocaleString()}
        <span className="block text-muted-foreground xl:hidden">
          {t("Reviews", "评价数")}
        </span>
      </TableCell>
      <TableCell className="text-center align-middle max-xl:col-start-4 max-xl:row-start-1 max-xl:p-0 xl:p-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={name(t("Open record", "打开记录"))}
          onClick={() => inspect(row)}
        >
          <Eye />
        </Button>
        {draft && (
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={locked}
            aria-label={name(t("Undo row", "撤销此行"))}
            onClick={() => undo(row)}
          >
            <RotateCcw />
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
});
