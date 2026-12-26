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

// The server decides eligibility. A partial or stale response must not turn
// an unverified claim into a clickable source or an available approval.
function officialLink(value: string) {
  if (typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    /(^|\.)(osu\.edu|ohio-state\.edu)$/.test(url.hostname)
  );
}

function verifiedChange(item: RecordItem) {
  const change = item.change;
  if (
    !item.eligible ||
    (item.kind !== "renumber" && item.kind !== "subject_change") ||
    !change ||
    !officialLink(change.proof) ||
    !officialLink(change.corroboration) ||
    change.from === change.to
  )
    return;
  const matched = item.claims.some((claim) => {
    if (claim.kind !== "evaluation" || claim.campus !== item.campus)
      return false;
    const evaluation = claim.subject + " " + claim.catalog;
    return (
      (item.code === change.to && evaluation === change.from) ||
      (item.code === change.from && evaluation === change.to)
    );
  });
  return matched ? change : undefined;
}

export function reviewCategory(
  item: RecordItem,
): "format" | "verified" | "complex" {
  if (item.eligible && item.kind === "format" && !item.change) return "format";
  return verifiedChange(item) ? "verified" : "complex";
}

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
    case "renumber":
    case "subject_change":
      if (!verifiedChange(item)) return t("Check evidence", "核查依据");
      return item.kind === "renumber"
        ? t("Renumbered", "课号变更")
        : t("Subject change", "学科变更");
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

function ChangeEvidence({
  change,
  t,
}: {
  change: NonNullable<RecordItem["change"]>;
  t: Translate;
}) {
  return (
    <div
      data-testid="review-change"
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md border border-blue-200/70 bg-blue-50/80 px-3 py-2 text-blue-950 dark:border-blue-400/30 dark:bg-blue-950/30 dark:text-blue-100"
    >
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1 text-meta font-medium">
          <Iconify iconify="lucide:badge-check" size={15} />
          {t("Verified change", "校方变更记录")}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 font-semibold tabular-nums">
          <span>
            <span className="sr-only">{t("From ", "变更前 ")}</span>
            {change.from}
          </span>
          <Iconify iconify="lucide:arrow-right" size={15} />
          <span>
            <span className="sr-only">{t("To ", "变更后 ")}</span>
            {change.to}
          </span>
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-meta font-medium">
        {[
          [change.proof, t("Change record", "变更依据")],
          [change.corroboration, t("University record", "校方佐证")],
        ].map(([href, label]) => (
          <a
            key={label}
            href={href}
            className="inline-flex min-h-10 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            target="_blank"
            rel="noopener noreferrer"
          >
            {label}
            <NewTabIcon />
          </a>
        ))}
      </div>
    </div>
  );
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
  const change = verifiedChange(item);
  const category = reviewCategory(item);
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
                <Iconify iconify="lucide:arrow-right-left" size={14} />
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
              change
                ? "bg-blue-100 text-blue-900"
                : category === "format"
                  ? "bg-[#def1eb] text-[#13594f]"
                  : "bg-[#fff0d0] text-[#804900]",
            )}
          >
            <Iconify
              iconify={
                change
                  ? "lucide:badge-check"
                  : category === "format"
                    ? "lucide:git-compare-arrows"
                    : "lucide:layers"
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
          {change ? (
            <ChangeEvidence change={change} t={t} />
          ) : (
            <div>
              {category === "format"
                ? t(
                    "The term, class, campus and subject agree. Verify the decimal ending against the source before restoring.",
                    "学期、班号、校区和学科一致。请对照原始来源确认课号仅差小数末尾的零。",
                  )
                : t(
                    "Keep this class separate until the source is corrected. Other verified classes stay visible.",
                    "需先核实并修正来源。此班继续隔离，其余已核实的班次仍可查看。",
                  )}
            </div>
          )}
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
  const selection = items.map((item) => ({
    item,
    category: reviewCategory(item),
  }));
  const formats = selection.filter(
    ({ category }) => category === "format",
  ).length;
  const verified = selection.filter(
    ({ category }) => category === "verified",
  ).length;
  // Show substantive changes before decimal padding without reordering the POST.
  const priority = { complex: 0, verified: 1, format: 2 };
  selection.sort((a, b) => priority[a.category] - priority[b.category]);
  const blocked = items.length - formats - verified;
  const allow = (d: Decision) =>
    items.every(
      (r) =>
        d !== r.state &&
        (d !== "release" || !blocked) &&
        (d !== "reopen" || r.state !== "pending"),
    );
  const explanations = {
    release: t(
      "Restore these classes under the verified course codes. Source files and planning rules stay unchanged.",
      "按已核实课号恢复这些班次。原始文件和排课规则保持不变。",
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
      items: items.map(({ key, digest, revision, change }) => ({
        key,
        digest,
        revision,
        ...(action === "release" && change ? { target: change.to } : {}),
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
      title={
        (action === "release"
          ? t("Restore history", "恢复历史班次")
          : t("Review classes", "处理班次")) +
        " · " +
        items.length
      }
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
        <div
          data-testid="review-breakdown"
          className="flex flex-wrap gap-2 text-meta font-medium tabular-nums"
        >
          {formats > 0 && (
            <span className="rounded-md bg-[#def1eb] px-2 py-1 text-[#13594f]">
              {t("Trailing zeros", "仅差尾零")} · {formats}
            </span>
          )}
          {verified > 0 && (
            <span className="rounded-md bg-blue-100 px-2 py-1 text-blue-900">
              {t("Verified changes", "已查证变更")} · {verified}
            </span>
          )}
          {blocked > 0 && (
            <span className="rounded-md bg-[#fff0d0] px-2 py-1 text-[#804900]">
              {t("Other conflicts", "其他冲突")} · {blocked}
            </span>
          )}
        </div>
        <ul
          className="max-h-32 overflow-y-auto rounded-md bg-muted px-3 py-2 text-meta tabular-nums"
          tabIndex={0}
          aria-label={t("Selected classes", "已选班次")}
        >
          {selection.map(({ item: r, category }) => (
            <li key={r.key} className="py-0.5 [overflow-wrap:anywhere]">
              {r.campus} · {termKey(r.term)} · #{r.number}　
              <strong>{category === "verified" ? r.change?.to : r.code}</strong>
              {category === "verified" && (
                <span className="block text-muted-foreground">
                  {r.change?.from} → {r.change?.to}
                </span>
              )}
              {category === "format" &&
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
            : blocked
              ? t(
                  "This selection includes unresolved conflicts. Select only trailing zeros or verified changes to restore history.",
                  "已选班次包含未核实的冲突。仅可恢复尾零差异或已查证变更。",
                )
              : verified
                ? t(
                    "Check each change against both official records before restoring.",
                    "恢复前，请对照变更依据和校方佐证核实每个变更。",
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
            : (action === "release"
                ? t("Confirm restoration", "确认恢复展示")
                : t("Confirm", "确认处理")) +
              " · " +
              items.length}
        </Button>
      </div>
    </WorkspaceDialog>
  );
}
