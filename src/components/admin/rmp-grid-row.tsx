"use client";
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
      "border-l border-border/70 p-0 align-middle",
      changed.includes(field) &&
        "bg-amber-100/80 shadow-[inset_2px_0_#aa6406] dark:bg-amber-950",
    );
  const fieldStyle =
    "block min-h-10 w-full rounded-none border-0 bg-transparent px-2.5 py-1 text-control text-foreground focus:bg-card focus:outline-2 focus:-outline-offset-2 focus:outline-primary disabled:opacity-65";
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
        "group text-control",
        selected && "bg-accent/45",
        issue && "bg-destructive/5",
      )}
    >
      <TableCell className="sticky left-0 z-[2] w-10 border-r border-border bg-card p-0 text-center align-middle">
        <input
          className="size-4 cursor-pointer align-middle accent-primary"
          type="checkbox"
          checked={selected}
          disabled={locked}
          aria-label={name(t("Select row", "选择行"))}
          onChange={() => select(row)}
        />
      </TableCell>
      <TableCell className="sticky left-10 z-[2] border-r border-border bg-card px-2 py-1.5 align-middle shadow-[1px_0_var(--line)]">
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
          <span className="truncate">
            {row.token || t("(empty)", "（空标签）")}
          </span>
        </button>
        <span className="block text-xs text-muted-foreground tabular-nums">
          {t("Row", "行")} {index}
        </span>
      </TableCell>
      <TableCell className="px-2.5 py-1.5 align-middle">
        <button
          type="button"
          onClick={() => inspect(row)}
          className="block max-w-full truncate text-left font-medium hover:underline"
        >
          {row.name}
        </button>
        <span
          title={row.department + " · #" + row.professorId}
          className="block truncate text-xs text-muted-foreground"
        >
          {row.department ? row.department + " · " : ""}#{row.professorId}
        </span>
      </TableCell>
      <TableCell className="px-2.5 py-1 align-middle text-xs font-medium">
        {row.campus}
      </TableCell>
      <TableCell className="px-2 py-1 align-middle">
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
        <select
          aria-label={name(t("Decision", "绑定操作"))}
          data-col="action"
          className={fieldStyle}
          disabled={disabled}
          value={fields.action}
          onChange={(e) => edit(row, { action: e.target.value as GridAction })}
        >
          <option value="">{t("Choose…", "选择…")}</option>
          <option value="bind">{t("Bind", "绑定")}</option>
          <option value="unbind">{t("Unbind", "解绑")}</option>
          <option value="reject">{t("Reject", "拒绝")}</option>
        </select>
      </TableCell>
      <TableCell className={cell("reason")}>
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
      <TableCell className="border-l border-border/70 px-2 py-1 text-right align-middle tabular-nums">
        {row.reviewCount.toLocaleString()}
      </TableCell>
      <TableCell className="p-1 text-center align-middle">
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
