"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { NewTabIcon, termKey } from "@/components/catalog/history-sources";
import type {
  ReviewCase,
  ReviewEvent,
  Decision,
  Batch,
} from "@/lib/history/review";
import { cn } from "@/lib/utils";

type Translate = (en: string, zh: string) => string;
export type RecordItem = ReviewCase & { events: ReviewEvent[] };

function decisions(t: Translate) {
  return {
    pending: t("Pending", "待复核"),
    release: t("Restore history", "恢复展示"),
    investigate: t("Investigate", "跟进调查"),
    hold: t("Keep hidden", "保留隔离"),
    reopen: t("Return to pending", "退回复核"),
  };
}
function reason(item: RecordItem, t: Translate) {
  switch (item.kind) {
    case "format":
      return t("Trailing zero", "仅尾零不同");
    case "campus":
      return t("Campus mismatch", "校区不同");
    case "subject":
      return t("Subject mismatch", "学科不同");
    case "code":
      return t("Check course code", "核查课号");
    case "ambiguous":
      return t("Similar codes coexist", "相似课号并存");
    default:
      return t("Check identity", "核查课程身份");
  }
}

export function HistoryReviewCase({
  item,
  t,
  selected,
  disabled,
  onSelect,
  onOpen,
}: {
  item: RecordItem;
  t: Translate;
  selected: boolean;
  disabled: boolean;
  onSelect: (on: boolean) => void;
  onOpen: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const labels = decisions(t);
  const other = item.claims.find(
    (c) =>
      c.campus !== item.campus || c.subject + " " + c.catalog !== item.code,
  );
  const status = {
    pending: labels.pending,
    investigate: t("Investigating", "跟进中"),
    hold: t("Hidden", "已隔离"),
    release: t("Restored", "已恢复"),
  };
  return (
    <li
      data-testid="review-row"
      className={cn(
        "min-w-0 px-3 sm:px-5",
        selected ? "bg-[#eaf5f2]" : "hover:bg-muted/30",
      )}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 md:grid-cols-[auto_1fr_1fr_minmax(9rem,0.8fr)_auto]">
        <Checkbox
          aria-label={item.code + " #" + item.number}
          checked={selected}
          disabled={disabled}
          onCheckedChange={onSelect}
        />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <strong className="text-control font-semibold tabular-nums">
            {item.code}
          </strong>
          <div className="mt-0.5 text-meta text-muted-foreground tabular-nums">
            {item.campus} · {termKey(item.term)} · #{item.number}
          </div>
        </div>
        <div className="col-start-2 min-w-0 text-control [overflow-wrap:anywhere] md:col-start-auto">
          {other ? (
            <>
              <span className="text-meta text-muted-foreground">
                {other.kind === "catalog"
                  ? t("Catalog", "目录")
                  : t("Evaluation", "评教")}{" "}
                · {other.campus}
              </span>
              <div className="flex items-center gap-1.5 font-medium text-[#3b4e79] tabular-nums">
                <Iconify iconify="lucide:arrow-right" size={14} />
                <span>
                  {other.subject} {other.catalog}
                </span>
              </div>
            </>
          ) : (
            t("See evidence", "查看来源记录")
          )}
        </div>
        <div className="col-start-3 row-start-1 grid justify-items-end gap-1 md:col-start-auto md:row-start-auto md:justify-items-start">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-meta font-medium",
              item.eligible
                ? "bg-[#def1eb] text-[#13594f]"
                : "bg-[#fff0d0] text-[#804900]",
            )}
          >
            <Iconify
              iconify={
                item.eligible ? "lucide:git-compare-arrows" : "lucide:layers"
              }
              size={13}
            />
            {reason(item, t)}
          </span>
          <span className="text-meta text-muted-foreground">
            {item.changed
              ? t("Evidence changed", "证据已变更")
              : status[item.state]}
          </span>
        </div>
        <div className="col-start-3 flex flex-wrap justify-end gap-1 max-md:flex-col max-md:items-end md:col-start-auto">
          <Button
            size="sm"
            variant="ghost"
            data-testid="review-compare"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {t("Compare", "对照")}
            <Iconify
              iconify={expanded ? "lucide:chevron-up" : "lucide:chevron-down"}
            />
          </Button>
          {!disabled && (
            <Button variant="outline" size="sm" onClick={onOpen}>
              {t("Review", "处理")}
            </Button>
          )}
        </div>
      </div>
      {expanded && (
        <div className="mb-4 grid gap-3 rounded-lg border border-border bg-muted/45 p-3 text-control [overflow-wrap:anywhere] sm:ml-7">
          <div
            className={cn(
              "grid gap-2",
              item.claims.length > 1 ? "sm:grid-cols-3" : "sm:grid-cols-2",
            )}
          >
            <div className="rounded-md border-l-2 border-[#318270] bg-card p-3">
              <div className="text-meta text-muted-foreground">
                {t("History import", "历史文件")} · {item.campus}
              </div>
              <div className="my-1 font-semibold tabular-nums">{item.code}</div>
              {item.source ? (
                <a
                  className="text-meta text-[var(--dw-blue)] underline underline-offset-4"
                  href={item.source}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("Open source", "查看原始来源")}
                  <NewTabIcon />
                </a>
              ) : (
                t("Source unavailable", "暂无可用链接")
              )}
            </div>
            {item.claims.map((c, i) => (
              <div
                key={i}
                className="rounded-md border-l-2 border-[#6a83bd] bg-card p-3"
              >
                <div className="text-meta text-muted-foreground">
                  {c.kind === "catalog"
                    ? t("Published catalog", "已发布目录")
                    : t("Active evaluation", "当前评教记录")}{" "}
                  · {c.campus}
                </div>
                <div className="my-1 font-semibold tabular-nums">
                  {c.subject} {c.catalog}
                </div>
                <div className="text-meta text-muted-foreground">
                  {[
                    c.course_id && "ID " + c.course_id,
                    c.offering && t("Offering ", "开课编号 ") + c.offering,
                    c.career,
                    c.cancelled && t("Cancelled", "已取消"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
            ))}
          </div>
          <div>
            {item.eligible
              ? t(
                  "The term, class, campus and subject agree. Verify the decimal ending against the source before restoring.",
                  "学期、班号、校区和学科一致。请对照原始来源确认课号仅差小数末尾的零。",
                )
              : t(
                  "Keep this class separate until the source is corrected. Other verified classes stay visible.",
                  "需先核实并修正来源。此班继续隔离，其余已核实的班次仍可查看。",
                )}
          </div>
          {!!item.events.length && (
            <div className="grid gap-1 border-t border-border pt-2 text-meta">
              <strong>{t("Last five decisions", "最近五次处理")}</strong>
              {item.events.map((e) => (
                <div key={e.id}>
                  {new Date(e.created)
                    .toISOString()
                    .slice(0, 16)
                    .replace("T", " ")}{" "}
                  UTC · {e.actor} · <strong>{labels[e.decision]}</strong> ·{" "}
                  {e.note}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function HistoryDecision({
  items,
  t,
  onClose,
  onResult,
}: {
  items: RecordItem[];
  t: Translate;
  onClose: () => void;
  onResult: (status: number) => void;
}) {
  const [action, setAction] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const labels = decisions(t);
  const allow = (d: Decision) =>
    items.every(
      (r) =>
        d !== r.state &&
        (d !== "release" || r.eligible) &&
        (d !== "reopen" || r.state !== "pending"),
    );
  const explanations = {
    release: t(
      "Show verified history under the original course code. The evaluation code and planning rules stay unchanged.",
      "按历史文件中的课号恢复展示。评教课号和排课规则保持原样。",
    ),
    investigate: t(
      "Flag for follow-up while the conflict persists.",
      "冲突期间暂不展示，标记为需要跟进。",
    ),
    hold: t(
      "Close this case and keep the class hidden while the conflict persists.",
      "在本次冲突存续期间隔离此班，并结束复核。",
    ),
    reopen: t(
      "Withdraw the last decision. Hide the affected class until reviewed again.",
      "撤回上次处理，重新隔离并退回待复核。",
    ),
  };
  const valid =
    !!action && allow(action) && Array.from(note.trim()).length >= 4 && !saving;
  async function submit() {
    if (!valid || !action) return;
    setSaving(true);
    setError(false);
    const body: Batch = {
      decision: action,
      note: note.trim(),
      items: items.map(({ key, digest, revision }) => ({
        key,
        digest,
        revision,
      })),
    };
    try {
      const response = await fetch("/api/admin/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (
        (response.ok && (await response.json()).ok === true) ||
        [409, 401, 403].includes(response.status)
      ) {
        onResult(response.status);
        return;
      }
    } catch {
      /* Preserve input after network errors. */
    }
    setSaving(false);
    setError(true);
  }
  return (
    <WorkspaceDialog
      open
      title={t("Review classes", "处理班次") + " · " + items.length}
      description={t(
        "Decisions affect the selected classes together.",
        "本次处理对所有选中班次一起生效。",
      )}
      closeLabel={t("Close", "关闭")}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      dirty={!saving && !!note.trim()}
      detectFormChanges={false}
    >
      <div className="grid min-w-0 gap-4 text-control" data-telemetry-private>
        <ul
          className="max-h-32 overflow-y-auto rounded-md bg-muted px-3 py-2 text-meta tabular-nums"
          tabIndex={0}
          aria-label={t("Selected classes", "已选班次")}
        >
          {items.map((r) => (
            <li key={r.key} className="py-0.5 [overflow-wrap:anywhere]">
              {r.campus} · {termKey(r.term)} · #{r.number}　
              <strong>{r.code}</strong>
              {r.eligible &&
                " ↔ " + r.claims.find((c) => c.kind === "evaluation")?.catalog}
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          {(["release", "investigate", "hold", "reopen"] as const).map((d) => (
            <Button
              key={d}
              data-testid={"review-action-" + d}
              disabled={saving || !allow(d)}
              aria-pressed={action === d}
              variant="outline"
              className="min-h-10 whitespace-normal aria-pressed:border-[#216b5d] aria-pressed:bg-[#e0f1ec] aria-pressed:text-[#174f44]"
              onClick={() => setAction(d)}
            >
              {labels[d]}
            </Button>
          ))}
        </div>
        <p aria-live="polite" className="text-meta text-muted-foreground">
          {action
            ? explanations[action]
            : items.some((i) => !i.eligible)
              ? t(
                  "Only verified decimal padding differences can be restored.",
                  "仅课号小数末尾补零差异可恢复展示。",
                )
              : t("Choose an action above.", "请选择处理方式。")}
        </p>
        <label className="grid gap-1.5">
          {t("Reason · 4–300 characters", "处理依据 · 4 至 300 字")}
          <Textarea
            data-testid="review-note"
            rows={3}
            value={note}
            disabled={saving}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t(
              "What did you verify? Omit personal information.",
              "写明核对过的依据，请勿填写个人信息。",
            )}
          />
        </label>
        {error && (
          <p role="alert">
            {t(
              "Could not confirm the save. Refresh before retrying.",
              "暂时无法确认保存结果，请刷新核实。",
            )}
          </p>
        )}
        <Button data-testid="review-submit" disabled={!valid} onClick={submit}>
          {saving
            ? t("Saving…", "保存中…")
            : t("Confirm", "确认处理") + " · " + items.length}
        </Button>
      </div>
    </WorkspaceDialog>
  );
}
