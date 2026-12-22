import { requestConfirmation } from "@/components/ui/confirmation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { StateNotice } from "@/components/ui/workspace-panel";
import { text, type Locale } from "@/lib/i18n";
import type {
  ListDetail,
  ListHistory,
  MergePreview,
  RevisionKind,
} from "@/lib/lists/model";
import { useListRead, failure, postList } from "./client";
import { changeHeading, comparisonValue } from "./compare";
import { Problem } from "./shared";

export function History({
  row,
  locale,
  close,
  restored,
}: {
  row: ListDetail;
  locale: Locale;
  close: () => void;
  restored: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [pages, setPages] = useState<number[]>([]);
  const [against, setAgainst] = useState<number>();
  const [revision, setRevision] = useState<number>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const query = "id=" + row.id + "&history=1";
  const history = useListRead<ListHistory>(
    query + (pages.length ? "&before=" + pages.at(-1) : ""),
    !!revision,
  );
  const diff = useListRead<MergePreview>(
    query + "&revision=" + revision + (against ? "&against=" + against : ""),
    !revision || busy,
  );
  const labels: Record<RevisionKind, string> = {
    detach: t("Detached into a private list", "转为独立私有课单"),
    snapshot: t("Snapshot", "历史快照"),
    create: t("Created", "创建课单"),
    fork: t("Forked", "创建副本"),
    edit: t("Edited", "编辑课单"),
    propose: t("Proposed changes", "提交改进"),
    withdraw: t("Proposal closed", "提议已关闭"),
    decline: t("Declined", "提议未采纳"),
    accepted: t("Accepted by original", "原作者已合并"),
    merge: t("Merged proposal", "合并提议"),
    sync: t("Synced with original", "同步原课单"),
    restore: t("Restored", "恢复历史版本"),
  };
  const problem = error || (revision ? diff.error : history.error);
  const changes = diff.data?.changes;
  async function restore() {
    if (!revision || against || busy || !diff.data) return;
    if (
      !(await requestConfirmation(
        t(
          "Restore v" +
            revision +
            " as a new " +
            row.visibility +
            " version? Your byline and visibility will stay the same.",
          "将 v" +
            revision +
            " 恢复为新的" +
            (row.visibility === "public" ? "公开" : "私有") +
            "版本？署名和可见范围保持不变。",
        ),
      ))
    )
      return;
    setBusy(true);
    setError("");
    try {
      await postList({
        action: "restore",
        id: row.id,
        version: row.version,
        revision,
      });
      restored();
    } catch (e) {
      setError(failure(e));
      setBusy(false);
    }
  }
  return (
    <WorkspaceDialog
      open
      wide
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
      title={t("Version history", "版本历史")}
      description={t(
        "Only you can see the last 30 days of activity.",
        "仅你能查看最近 30 天的记录。",
      )}
      closeLabel={t("Close", "关闭")}
      detectFormChanges={false}
      className="rounded-xl bg-[#fffdf8] sm:max-w-[800px]"
    >
      {problem && (
        <Problem
          locale={locale}
          code={problem}
          retry={revision ? diff.refresh : history.refresh}
        />
      )}
      {revision ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#d7cabc] pb-2">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRevision(undefined);
                setError("");
              }}
            >
              <Iconify iconify="lucide:arrow-left" />
              {t("History", "历史记录")}
            </Button>
            <span className="text-control font-semibold tabular-nums">
              v{against ?? row.version} → v{revision}
            </span>
            {against ? (
              <Button
                variant="outline"
                onClick={() => {
                  setAgainst(undefined);
                  setError("");
                }}
              >
                {t("Compare with current", "与当前版本比较")}
              </Button>
            ) : (
              <Button
                disabled={
                  !changes?.length || busy || row.version !== diff.data?.version
                }
                onClick={() => void restore()}
              >
                <Iconify iconify="lucide:rotate-ccw" />
                {t("Restore", "恢复")} v{revision}
              </Button>
            )}
          </div>
          {!against && row.proposed && (
            <StateNotice>
              {t(
                "Restoring withdraws your open proposal.",
                "恢复版本会撤回当前提议。",
              )}
            </StateNotice>
          )}
          {diff.data && row.version !== diff.data.version && (
            <Problem locale={locale} code="conflict" />
          )}
          {!changes && !problem && (
            <StateNotice>{t("Comparing…", "正在比较…")}</StateNotice>
          )}
          {changes?.length === 0 && (
            <StateNotice>
              {against
                ? t(
                    "The two versions have the same content.",
                    "两个版本的内容相同。",
                  )
                : t(
                    "Content matches the current version.",
                    "内容与当前版本一致。",
                  )}
            </StateNotice>
          )}
          {changes?.map((change) => {
            const { group, course, section, field } = changeHeading(
              row,
              change,
              locale,
            );
            return (
              <div key={change.key} className="mb-4 text-control wrap-anywhere">
                <h3 className="mb-1 font-semibold">
                  {[group, course, section, field].filter(Boolean).join(" · ")}
                </h3>
                <div className="grid gap-px whitespace-pre-wrap sm:grid-cols-2">
                  <div className="min-w-0 bg-[#efeaf8] p-3">
                    <b className="block text-meta">
                      {against ? "v" + against : t("Current", "当前")}
                    </b>
                    {comparisonValue(change, "ours", locale)}
                  </div>
                  <div className="min-w-0 bg-[#def3e8] p-3">
                    <b className="block text-meta">
                      {against ? "v" + revision : t("After restore", "恢复后")}
                    </b>
                    {comparisonValue(change, "theirs", locale)}
                  </div>
                </div>
              </div>
            );
          })}
        </>
      ) : (
        <>
          {!history.data && !problem && (
            <StateNotice>{t("Loading history…", "读取历史记录…")}</StateNotice>
          )}
          {history.data && !history.data.revisions.length && (
            <StateNotice>
              {t("No activity in the last 30 days.", "最近 30 天暂无记录。")}
            </StateNotice>
          )}
          <div className="flex flex-wrap items-center justify-between gap-1 border-b border-[#d8d3cb] pb-2 text-control text-muted-foreground">
            <span>
              {t("Comparing with", "比较基准")} · v{against ?? row.version}
            </span>
            {against ? (
              <Button
                variant="ghost"
                size="sm"
                className="min-h-11"
                onClick={() => setAgainst(undefined)}
              >
                {t("Use current", "使用当前版本")}
              </Button>
            ) : (
              <span className="text-meta">
                {t(
                  "Pick a baseline to compare two past versions.",
                  "可另选基准，对比两个历史版本。",
                )}
              </span>
            )}
          </div>
          <ol className="ml-2 border-l border-[#cbbec9]">
            {history.data?.revisions.map((r) => (
              <li
                key={r.version}
                className="relative flex flex-wrap items-center gap-2 py-3 pl-5 text-control"
              >
                <Iconify
                  iconify={
                    r.kind === "merge" || r.kind === "accepted"
                      ? "lucide:git-branch"
                      : "lucide:git-commit-horizontal"
                  }
                  className="absolute top-3 -left-2.5 bg-[#fffdf8] text-primary"
                  size={20}
                />
                <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
                  <h3 className="font-semibold">
                    <span className="mr-2 text-primary tabular-nums">
                      v{r.version}
                    </span>
                    {labels[r.kind]}
                    {r.sourceVersion
                      ? (r.kind === "merge"
                          ? t(" · fork v", " · 副本 v")
                          : r.kind === "restore"
                            ? " · v"
                            : t(" · original v", " · 原课单 v")) +
                        r.sourceVersion
                      : ""}
                  </h3>
                  {r.message && (
                    <p className="my-1 whitespace-pre-wrap">{r.message}</p>
                  )}
                  <p className="mt-1 text-meta text-muted-foreground">
                    {r.title} · {r.itemCount}{" "}
                    {t(r.itemCount === 1 ? "item" : "items", "项")} ·{" "}
                    <time dateTime={r.createdAt}>
                      {new Date(r.createdAt).toLocaleString(locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </p>
                </div>
                {r.version === row.version ? (
                  <span className="text-meta font-semibold text-[#136546]">
                    {t("Current", "当前版本")}
                  </span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-11"
                      aria-pressed={against === r.version}
                      aria-label={t("Set baseline v", "设为基准 v") + r.version}
                      onClick={() =>
                        setAgainst(
                          against === r.version ? undefined : r.version,
                        )
                      }
                    >
                      {against === r.version
                        ? t("Baseline", "当前基准")
                        : t("Set baseline", "设为基准")}
                    </Button>
                    <Button
                      disabled={r.version === against}
                      variant="outline"
                      size="sm"
                      className="min-h-10"
                      onClick={() => setRevision(r.version)}
                    >
                      {t("Compare", "比较")} v{r.version}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <div className="mt-3 flex justify-between">
            {!!pages.length && (
              <Button
                variant="ghost"
                onClick={() => setPages(pages.slice(0, -1))}
              >
                {t("Newer", "较新版本")}
              </Button>
            )}
            {history.data?.more && (
              <Button
                className="ml-auto"
                variant="ghost"
                onClick={() =>
                  setPages([...pages, history.data!.revisions.at(-1)!.version])
                }
              >
                {t("Older", "更早版本")}
              </Button>
            )}
          </div>
        </>
      )}
    </WorkspaceDialog>
  );
}
