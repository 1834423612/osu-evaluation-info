"use client";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useState } from "react";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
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
        className="grid gap-4"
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
        <fieldset>
          <legend className="mb-2 text-control font-semibold">
            {t("Decision", "绑定操作")}
          </legend>
          <RadioGroup
            name="action"
            aria-label={t("Decision", "绑定操作")}
            value={action}
            onValueChange={(next) => setAction(next as GridAction)}
            className="flex flex-wrap gap-x-4 gap-y-1"
          >
            {(
              [
                ["", t("Keep current decisions", "保留各行操作")],
                ["bind", t("Bind", "绑定")],
                ["unbind", t("Unbind", "解绑")],
                ["reject", t("Reject", "拒绝")],
              ] as const
            ).map(([id, label]) => (
              <label
                key={id}
                className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-control has-[[aria-checked=true]]:font-semibold has-[[aria-checked=true]]:text-[#594386]"
              >
                <RadioGroupItem value={id} />
                {label}
              </label>
            ))}
          </RadioGroup>
        </fieldset>
        <label className="grid gap-1.5 text-control font-medium">
          {t("Official course", "官方课号")}
          <Input
            className="border-[#9f8cac]"
            placeholder={t(
              "Course code, e.g. MATH1151",
              "输入课号，例如 MATH1151",
            )}
            disabled={action === "reject" || action === "unbind"}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
          />
        </label>
        <label className="grid gap-1.5 text-control font-medium">
          {t("Shared reason", "共用理由")}
          <Textarea
            rows={3}
            className="border-[#9f8cac]"
            placeholder={t(
              "Explain this change for all selected rows",
              "为所选记录填写共同修改理由",
            )}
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
      <ul className="m-0 grid max-h-[52vh] list-none gap-0 overflow-auto border-y border-border p-0">
        {drafts.map(({ row, fields }) => (
          <li
            key={gridKey(row)}
            className="grid min-w-0 gap-2 border-b border-border py-3 wrap-anywhere last:border-0"
          >
            <strong>
              {row.token || "∅"} · {row.campus} · {row.name}
            </strong>
            {editedFields(row, fields).map((k) => (
              <div
                key={k}
                className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-x-2 text-sm"
              >
                <span className="text-muted-foreground">{labels[k]}</span>
                <div className="grid min-w-0 gap-1 wrap-anywhere sm:grid-cols-2">
                  <del className="border-l-[3px] border-[#bd5868] bg-[#fff0ef] px-2 py-1 whitespace-pre-line text-muted-foreground">
                    {value(k, gridFields(row)[k])}
                  </del>
                  <ins className="border-l-[3px] border-[#287561] bg-[#e9f8ed] px-2 py-1 whitespace-pre-line text-[#164835] no-underline">
                    {value(k, fields[k])}
                  </ins>
                </div>
              </div>
            ))}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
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
