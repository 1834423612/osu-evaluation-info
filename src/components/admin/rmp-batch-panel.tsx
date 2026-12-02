"use client";
import { CampusIcon } from "@/components/ui/campus-label";
import { useState } from "react";
import { Check, ListChecks, Trash2 } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { SearchField } from "@/components/ui/search-field";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { RmpReasonTemplates } from "./rmp-reason-templates";
import { usePreferences } from "@/hooks/use-preferences";
import type { RmpAdminRow } from "@/lib/rmp/admin-types";
import type { BatchIssue } from "@/lib/rmp/admin-batch";
import { retainRmpDraftIssues } from "@/lib/rmp/admin-draft";
type Entry = {
  row: RmpAdminRow;
  action: "bind" | "unbind" | "reject";
  target: string;
  reason: string;
  evidence: string;
};
const key = (row: { professorId: string; campus: string; token: string }) =>
  JSON.stringify([row.professorId, row.campus, row.token]);
const canonicalTarget = (target: string) =>
  target.toUpperCase().replace(/[^A-Z0-9.]/g, "");
const ready = (entry: Entry) =>
  /^[a-f0-9]{64}$/.test(entry.row.recordFingerprint ?? "") &&
  entry.reason.trim().length >= 3 &&
  (entry.action !== "bind" ||
    /^[A-Z]{2,20}\d{3,5}(?:\.\d{1,3})?[A-Z]{0,2}$/.test(
      canonicalTarget(entry.target),
    ));
export function RmpBatchPanel({
  selected,
  onApplied,
  compact = false,
}: {
  selected: RmpAdminRow[];
  onApplied: () => void;
  development?: boolean;
  compact?: boolean;
}) {
  const { locale } = usePreferences(),
    zh = locale === "zh",
    t = (en: string, cn: string) => (zh ? cn : en);
  const [open, setOpen] = useState(false),
    [entries, setEntries] = useState<Entry[]>([]),
    [sharedReason, setSharedReason] = useState("");
  const [sharedTarget, setSharedTarget] = useState(""),
    [sharedAction, setSharedAction] = useState<Entry["action"]>("bind");
  const [dirty, setDirty] = useState(false),
    [phase, setPhase] = useState<"edit" | "review">("edit"),
    [confirmed, setConfirmed] = useState(false),
    [saving, setSaving] = useState(false);
  const [issues, setIssues] = useState<BatchIssue[]>([]),
    [error, setError] = useState("");
  const begin = () => {
    setEntries(
      selected.map((row) => ({
        row,
        action: "bind",
        target:
          row.courseKey ??
          (row.candidates.length === 1 ? row.candidates[0] : ""),
        reason: "",
        evidence: "",
      })),
    );
    setSharedReason("");
    setSharedTarget("");
    setSharedAction("bind");
    setDirty(false);
    setPhase("edit");
    setConfirmed(false);
    setError("");
    setIssues([]);
    setOpen(true);
  };
  const update = (index: number, change: Partial<Entry>) => {
    const remaining = retainRmpDraftIssues(issues, [entries[index].row]);
    setIssues(remaining);
    if (!remaining.length) setError("");
    setEntries((old) =>
      old.map((entry, i) => (i === index ? { ...entry, ...change } : entry)),
    );
    setDirty(true);
    setConfirmed(false);
  };
  const fillAll = (reason: string) => {
    const remaining = retainRmpDraftIssues(
      issues,
      entries.map((entry) => entry.row),
    );
    setIssues(remaining);
    if (!remaining.length) setError("");
    setSharedReason(reason);
    setEntries((old) => old.map((entry) => ({ ...entry, reason })));
    setDirty(true);
    setConfirmed(false);
  };
  const valid = entries.length > 0 && entries.every(ready);
  async function apply() {
    if (!confirmed || !valid || saving || issues.length) return;
    setSaving(true);
    setError("");
    setIssues([]);
    try {
      const response = await fetch("/api/admin/rmp/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          confirmed: true,
          items: entries.map(({ row, action, target, reason, evidence }) => ({
            professorId: row.professorId,
            campus: row.campus,
            token: row.token,
            action,
            courseKey: action === "bind" ? canonicalTarget(target) : null,
            expectedVersion: row.version,
            recordFingerprint: row.recordFingerprint,
            reason,
            evidenceUrls: evidence
              .split("\n")
              .map((url) => url.trim())
              .filter(Boolean),
          })),
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        setIssues(body.issues ?? []);
        throw Error(body.error ?? "unavailable");
      }
      setDirty(false);
      setOpen(false);
      setEntries([]);
      onApplied();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "unavailable");
    } finally {
      setSaving(false);
    }
  }
  const conflictKeys = new Set(issues.map(key));
  const rejected = [
    "batch_conflict",
    "batch_invalid",
    "invalid",
    "origin",
    "forbidden",
    "machine_token_cannot_apply",
    "conflict",
    "stale",
    "scope",
    "revoked",
    "expired",
  ].includes(error);
  return (
    <>
      <Button
        variant={compact ? "ghost" : "outline"}
        disabled={!selected.length}
        onClick={begin}
      >
        {!compact ? <ListChecks size={16} /> : null}
        {compact
          ? t("Bind / edit", "绑定 / 编辑")
          : `${t("Batch decisions", "批量处理")} (${selected.length})`}
      </Button>
      <WorkspaceDialog
        open={open}
        onOpenChange={setOpen}
        title={t("Batch course decisions", "批量课程决定")}
        description={t(
          "Set targets, review each group, then confirm the batch.",
          "设置目标，核对各组后确认整批保存。",
        )}
        closeLabel={t("Close", "关闭")}
        wide
        dirty={dirty}
        detectFormChanges={false}
      >
        <div className="space-y-4 text-body text-foreground">
          <p className="course-credits preview-summary-label helper-text text-meta text-muted-foreground">
            {t(
              "Each decision covers this profile, campus and original label, including future reviews. Leave mixed groups unbound.",
              "每条决定覆盖同一档案、校区及原始标签，包括之后的评论；混合课程的评论组请保留未绑定。",
            )}
          </p>
          {phase === "edit" ? (
            <>
              <div className="sticky top-0 z-10 space-y-3 border-b border-border bg-card pb-4">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="grid min-w-36 gap-1.5 text-control">
                    {t("Action for all", "整批操作")}
                    <ChoiceSelect
                      value={sharedAction}
                      onValueChange={(value) =>
                        setSharedAction(value as Entry["action"])
                      }
                    >
                      <option value="bind">
                        {t("Bind course", "绑定课程")}
                      </option>
                      <option value="unbind">{t("Unbind", "解绑")}</option>
                      <option value="reject">
                        {t("Reject association", "拒绝关联")}
                      </option>
                    </ChoiceSelect>
                  </label>
                  <label className="grid min-w-36 flex-1 gap-1.5 text-control">
                    {t("Shared target course", "整批目标课程")}
                    <SearchField
                      value={sharedTarget}
                      maxLength={40}
                      disabled={sharedAction !== "bind"}
                      onValueChange={setSharedTarget}
                      placeholder="MATH 1131"
                    />
                  </label>
                  <Button
                    variant="outline"
                    disabled={
                      sharedAction === "bind" && !canonicalTarget(sharedTarget)
                    }
                    onClick={() => {
                      const remaining = retainRmpDraftIssues(
                        issues,
                        entries.map((entry) => entry.row),
                      );
                      setIssues(remaining);
                      if (!remaining.length) setError("");
                      setEntries((old) =>
                        old.map((entry) => ({
                          ...entry,
                          action: sharedAction,
                          ...(sharedAction === "bind"
                            ? { target: sharedTarget }
                            : {}),
                        })),
                      );
                      setDirty(true);
                      setConfirmed(false);
                    }}
                  >
                    {t("Fill action & target", "填入操作和目标")}
                  </Button>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="grid min-w-48 flex-1 gap-1.5 text-control">
                    {t("Shared reason · editable", "共用理由 · 可编辑")}
                    <SearchField
                      value={sharedReason}
                      maxLength={2000}
                      onValueChange={(value) => {
                        setSharedReason(value);
                        setDirty(true);
                      }}
                    />
                  </label>
                  <Button
                    variant="outline"
                    disabled={sharedReason.trim().length < 3}
                    onClick={() => fillAll(sharedReason)}
                  >
                    {t("Fill every reason", "填入全部理由")}
                  </Button>
                </div>
                <RmpReasonTemplates zh={zh} onSelect={fillAll} />
              </div>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[40rem] border-collapse text-control">
                  <thead className="course-credits preview-summary-label helper-text bg-muted text-meta text-muted-foreground">
                    <tr>
                      <th className="p-3 text-left">
                        {t("Profile / group", "档案 / 评论组")}
                      </th>
                      <th className="p-3 text-left">
                        {t("Action / target", "操作 / 目标")}
                      </th>
                      <th className="p-3 text-left">
                        {t("Reason / evidence", "理由 / 证据")}
                      </th>
                      <th>
                        <span className="sr-only">{t("Remove", "移除")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry, index) => (
                      <tr
                        key={key(entry.row)}
                        data-batch-entry
                        data-conflict={
                          conflictKeys.has(key(entry.row)) || undefined
                        }
                        className="border-t border-border align-top data-[conflict]:bg-destructive/5"
                      >
                        <td className="p-3">
                          <strong className="block">{entry.row.name}</strong>
                          <span className="course-credits preview-summary-label helper-text block text-meta text-muted-foreground">
                            #{entry.row.professorId} ·{" "}
                            <span className="inline-flex items-center gap-1 align-middle">
                              <CampusIcon value={entry.row.campus} />
                              {entry.row.campus}
                            </span>{" "}
                            · {entry.row.token || "∅"}
                          </span>
                          <span className="course-credits preview-summary-label helper-text block text-meta text-muted-foreground">
                            {entry.row.reviewCount} {t("reviews", "条评论")} · v
                            {entry.row.version}
                          </span>
                          <span className="block text-meta">
                            {t("Current:", "当前：")}{" "}
                            {entry.row.courseKey ?? "—"}
                          </span>
                        </td>
                        <td className="min-w-48 space-y-2 p-3">
                          <ChoiceSelect
                            aria-label={t(
                              `Action for ${entry.row.name}`,
                              `${entry.row.name} 的操作`,
                            )}
                            value={entry.action}
                            onValueChange={(value) =>
                              update(index, {
                                action: value as Entry["action"],
                              })
                            }
                          >
                            <option value="bind">
                              {t("Bind course", "绑定课程")}
                            </option>
                            <option value="unbind">
                              {t("Unbind", "解绑")}
                            </option>
                            <option value="reject">
                              {t("Reject association", "拒绝关联")}
                            </option>
                          </ChoiceSelect>
                          <SearchField
                            aria-label={t(
                              `Target for ${entry.row.name}`,
                              `${entry.row.name} 的目标课程`,
                            )}
                            value={entry.target}
                            maxLength={40}
                            disabled={entry.action !== "bind"}
                            list={`rmp-batch-candidates-${index}`}
                            onValueChange={(target) =>
                              update(index, { target })
                            }
                          />
                          <datalist id={`rmp-batch-candidates-${index}`}>
                            {entry.row.candidates.map((course) => (
                              <option key={course} value={course} />
                            ))}
                          </datalist>
                          {entry.row.candidates.length > 1 ? (
                            <div className="flex flex-wrap gap-1">
                              {entry.row.candidates.map((course) => (
                                <Button
                                  key={course}
                                  size="sm"
                                  variant={
                                    canonicalTarget(entry.target) === course
                                      ? "secondary"
                                      : "ghost"
                                  }
                                  onClick={() =>
                                    update(index, {
                                      action: "bind",
                                      target: course,
                                    })
                                  }
                                >
                                  {course}
                                </Button>
                              ))}
                            </div>
                          ) : null}
                        </td>
                        <td className="min-w-56 space-y-2 p-3">
                          <textarea
                            className="min-h-16 w-full rounded-md border border-border bg-card px-3 py-2 text-control"
                            aria-label={t(
                              `Reason for ${entry.row.name}`,
                              `${entry.row.name} 的理由`,
                            )}
                            value={entry.reason}
                            maxLength={2000}
                            rows={2}
                            onChange={(event) =>
                              update(index, { reason: event.target.value })
                            }
                          />
                          <details>
                            <summary className="course-credits preview-summary-label helper-text cursor-pointer text-meta text-muted-foreground">
                              {t("Evidence URLs", "证据链接")}
                            </summary>
                            <textarea
                              className="mt-2 w-full rounded-md border border-border bg-card px-3 py-2 text-control"
                              aria-label={t(
                                `Evidence links for ${entry.row.name}`,
                                `${entry.row.name} 的证据链接`,
                              )}
                              value={entry.evidence}
                              maxLength={24012}
                              rows={2}
                              placeholder="https://…"
                              onChange={(event) =>
                                update(index, { evidence: event.target.value })
                              }
                            />
                          </details>
                        </td>
                        <td className="p-1">
                          <Button
                            variant="ghost"
                            aria-label={t(
                              `Remove ${entry.row.name} from batch`,
                              `从批次移除 ${entry.row.name}`,
                            )}
                            onClick={() => {
                              setEntries((old) =>
                                old.filter((_, i) => i !== index),
                              );
                              const remaining = issues.filter(
                                (issue) => key(issue) !== key(entry.row),
                              );
                              setIssues(remaining);
                              if (!remaining.length) setError("");
                              setDirty(true);
                            }}
                          >
                            <Trash2 size={15} />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[30rem] text-control">
                  <thead>
                    <tr>
                      <th className="p-3 text-left">
                        {t("Profile / group", "档案 / 评论组")}
                      </th>
                      <th className="p-3 text-left">
                        {t("Current → target", "当前 → 目标")}
                      </th>
                      <th className="p-3 text-left">{t("Reason", "理由")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => (
                      <tr
                        key={key(entry.row)}
                        className="border-t border-border"
                      >
                        <td className="p-3">
                          <strong>{entry.row.name}</strong>
                          <span className="course-credits preview-summary-label helper-text block text-meta text-muted-foreground">
                            <span className="inline-flex items-center gap-1 align-middle">
                              <CampusIcon value={entry.row.campus} />
                              {entry.row.campus}
                            </span>{" "}
                            · {entry.row.token || "∅"} · #
                            {entry.row.professorId}
                          </span>
                        </td>
                        <td className="p-3">
                          {entry.row.courseKey ?? "—"} →{" "}
                          {entry.action === "bind"
                            ? entry.target
                            : entry.action === "unbind"
                              ? t("Unbound", "未绑定")
                              : t("Rejected", "已拒绝")}
                        </td>
                        <td className="p-3">{entry.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <label className="flex min-h-11 items-start gap-3 text-control">
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-primary"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                <span>
                  {t(
                    `I reviewed all ${entries.length} groups, targets and reasons. Apply the whole batch.`,
                    `我已核对全部 ${entries.length} 组评论、目标和理由，确认整批应用。`,
                  )}
                </span>
              </label>
            </>
          )}
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-control"
            >
              <strong>
                {rejected
                  ? t("No batch changes were saved.", "整批变更均未保存。")
                  : t(
                      "Batch result could not be confirmed.",
                      "无法确认整批保存结果。",
                    )}
              </strong>
              <p>
                {error === "batch_conflict"
                  ? t(
                      "Versions or evidence changed. Refresh and review affected groups.",
                      "版本或证据已变化，请刷新并重新核对受影响的评论组。",
                    )
                  : t(
                      "Check access, official targets, reasons and HTTPS links.",
                      "请检查权限、官方课程目标、理由及 HTTPS 链接。",
                    )}
              </p>
              {issues.map((issue) => (
                <p key={key(issue)} className="text-meta">
                  <span className="inline-flex items-center gap-1 align-middle">
                    <CampusIcon value={issue.campus} />
                    {issue.campus}
                  </span>{" "}
                  · {issue.token || "∅"} · #{issue.professorId}: {issue.code}
                </p>
              ))}
            </div>
          ) : null}
          <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card pt-3">
            <span className="course-credits preview-summary-label helper-text text-meta text-muted-foreground">
              {entries.filter(ready).length} / {entries.length}{" "}
              {t("groups ready", "组可提交")}
            </span>
            <div className="flex flex-wrap gap-2">
              {phase === "edit" ? (
                <Button
                  disabled={!valid}
                  onClick={() => {
                    setPhase("review");
                    setConfirmed(false);
                    if (!issues.length) setError("");
                  }}
                >
                  {t("Review batch", "核对整批")}
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    disabled={saving}
                    onClick={() => {
                      setPhase("edit");
                      setConfirmed(false);
                    }}
                  >
                    {t("Back to edit", "返回编辑")}
                  </Button>
                  <Button
                    disabled={!confirmed || saving || issues.length > 0}
                    onClick={() => void apply()}
                  >
                    <Check size={16} />
                    {saving
                      ? t("Saving…", "保存中…")
                      : t("Confirm and apply batch", "确认并应用整批")}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </WorkspaceDialog>
    </>
  );
}
