"use client";
import { useState } from "react";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  editedFields,
  gridFields,
  gridKey,
  type GridAction,
  type GridDraft,
  type GridFields,
} from "@/lib/rmp/admin-draft";
export function FillRows({
  zh,
  count,
  close,
  apply,
}: {
  zh: boolean;
  count: number;
  close: () => void;
  apply: (patch: Partial<GridFields>) => void;
}) {
  const t = (a: string, b: string) => (zh ? b : a);
  const [action, setAction] = useState<GridAction>(""),
    [course, setCourse] = useState(""),
    [reason, setReason] = useState("");
  return (
    <WorkspaceDialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
      title={t("Fill selected rows", "批量填充所选行")}
      description={t(
        "Only filled fields will change in the selected rows.",
        "只修改所选行中已填写的字段。",
      )}
      closeLabel={t("Close", "关闭")}
    >
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          apply({
            ...(action && { action }),
            ...(course.trim() &&
              action !== "reject" &&
              action !== "unbind" && { course }),
            ...(reason.trim() && { reason }),
          });
        }}
      >
        <label>
          {t("Decision", "绑定操作")}
          <select
            className="block h-10 w-full rounded-md border border-border bg-card px-2"
            value={action}
            onChange={(e) => setAction(e.target.value as GridAction)}
          >
            <option value="">
              {t("Keep current decisions", "保留各行操作")}
            </option>
            <option value="bind">{t("Bind", "绑定")}</option>
            <option value="unbind">{t("Unbind", "解绑")}</option>
            <option value="reject">{t("Reject", "拒绝")}</option>
          </select>
        </label>
        <label>
          {t("Official course", "官方课号")}
          <Input
            disabled={action === "reject" || action === "unbind"}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
          />
        </label>
        <label>
          {t("Shared reason", "共用理由")}
          <Input
            value={reason}
            maxLength={2000}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <Button
          disabled={!count || !(action || course.trim() || reason.trim())}
          type="submit"
        >
          {t(
            "Stage changes for " + count + " rows",
            "暂存 " + count + " 行修改",
          )}
        </Button>
      </form>
    </WorkspaceDialog>
  );
}
export function SaveGridDialog({
  zh,
  drafts,
  saving,
  close,
  save,
}: {
  zh: boolean;
  drafts: GridDraft[];
  saving: boolean;
  close: () => void;
  save: () => void;
}) {
  const t = (a: string, b: string) => (zh ? b : a);
  const labels: Record<keyof GridFields, string> = {
    course: t("Course", "课号"),
    action: t("Decision", "操作"),
    reason: t("Reason", "理由"),
    links: t("Evidence", "证据"),
  };
  const value = (k: keyof GridFields, v: string) =>
    k === "action"
      ? (
          {
            bind: t("Bind", "绑定"),
            unbind: t("Unbind", "解绑"),
            reject: t("Reject", "拒绝"),
          } as Record<string, string>
        )[v] || "—"
      : v || "—";
  return (
    <WorkspaceDialog
      open
      wide
      detectFormChanges={false}
      onOpenChange={(v) => {
        if (!v && !saving) close();
      }}
      title={t("Save binding changes", "保存绑定修改")}
      description={t(
        "Review the changed fields before saving.",
        "请核对本次将写入的字段。",
      )}
      closeLabel={t("Close", "关闭")}
    >
      <ul className="m-0 grid max-h-[52vh] list-none gap-0 overflow-auto rounded-md border border-border p-0">
        {drafts.map(({ row, fields }) => (
          <li
            key={gridKey(row)}
            className="grid gap-1 border-b border-border p-3 last:border-0"
          >
            <strong>
              {row.token || "∅"} · {row.campus} · {row.name}
            </strong>
            {editedFields(row, fields).map((k) => (
              <div
                key={k}
                className="grid grid-cols-[5rem_1fr] items-baseline gap-x-2 text-sm"
              >
                <span className="text-muted-foreground">{labels[k]}</span>
                <div className="min-w-0 break-words">
                  <del className="mr-2 text-muted-foreground">
                    {value(k, gridFields(row)[k])}
                  </del>
                  <ins className="whitespace-pre-line text-foreground decoration-amber-600">
                    {value(k, fields[k])}
                  </ins>
                </div>
              </div>
            ))}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" disabled={saving} onClick={close}>
          {t("Back to grid", "返回表格")}
        </Button>
        <Button disabled={saving || !drafts.length} onClick={save}>
          {saving
            ? t("Saving…", "保存中…")
            : t(
                "Save " +
                  drafts.length +
                  (drafts.length === 1 ? " change" : " changes"),
                "确认保存 " + drafts.length + " 行",
              )}
        </Button>
      </div>
    </WorkspaceDialog>
  );
}
