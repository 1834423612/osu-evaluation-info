"use client";
import { SyncFeatureSettings } from "./sync-feature-settings";
import { SyncConflicts } from "./sync-conflicts";
import { syncPlanning } from "@/lib/planning/client-sync";
import { useActionNotice } from "@/hooks/use-action-notice";
import { useEffect, useState } from "react";
import {
  Cloud,
  RefreshCw,
  Pause,
  Check,
  AlertCircle,
} from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import type { SyncState } from "@/lib/sync/model";
import {
  readSyncState,
  previewMerge,
  enableSync,
  pauseSync,
  chooseConflict,
  syncCycle,
  SYNC_EVENT,
  type MergePreview,
} from "@/lib/sync/client";
export function SyncPanel({
  accountId,
  locale,
}: {
  accountId: string;
  locale: Locale;
}) {
  const [state, setState] = useState<SyncState | null>(null),
    [preview, setPreview] = useState<MergePreview | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useActionNotice();
  useEffect(() => {
    let live = true;
    const refresh = () => {
      void readSyncState(accountId)
        .then((s) => {
          if (live) setState(s);
        })
        .catch(() => {
          if (live)
            setNotice(
              text(
                locale,
                "Browser storage is unavailable. Export a backup before continuing.",
                "浏览器存储不可用，请先导出备份。",
              ),
            );
        });
    };
    refresh();
    window.addEventListener(SYNC_EVENT, refresh);
    return () => {
      live = false;
      window.removeEventListener(SYNC_EVENT, refresh);
    };
  }, [accountId, locale, setNotice]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      setState(await readSyncState(accountId));
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setNotice(
        text(
          locale,
          code === "quota"
            ? "Collection limit reached. Export a backup or select fewer items."
            : code === "unauthorized" || code === "account_changed"
              ? "Sign in again before syncing."
              : "Sync paused. Your local items and pending changes are kept. Try again online.",
          code === "quota"
            ? "已达到收藏上限，请导出备份或减少所选项目。"
            : code === "unauthorized" || code === "account_changed"
              ? "请重新登录后同步。"
              : "同步暂未完成，本机收藏和待同步改动仍保留，可联网后重试。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  const initialized = state?.initialized;
  return (
    <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
      <div className="mb-3 flex items-center justify-between gap-3 [&_h2]:m-0">
        <h2>
          <Cloud size={18} />
          {text(locale, "Cloud sync", "云端同步")}
        </h2>
        <span className="ui-components-ui-workspace-badge course-credits preview-summary-label helper-text inline-flex items-center gap-[5px] rounded-[20px] p-[4px_9px] text-meta text-muted-foreground [border:1px_solid_var(--line)]">
          {state?.enabled
            ? text(locale, "On", "已开启")
            : text(locale, "Off", "已关闭")}
        </span>
      </div>
      <p className="text-control leading-[1.65] text-muted-foreground">
        {initialized
          ? text(
              locale,
              "Account favorites stay separate from guest favorites.",
              "账号收藏与游客收藏分别保存。",
            )
          : text(
              locale,
              "Merge this browser’s favorites with your account.",
              "合并本机与账号中的收藏。",
            )}
      </p>
      {state?.lastSyncAt ? (
        <small>
          {text(locale, "Last synced · ", "上次同步 · ") +
            new Date(state.lastSyncAt).toLocaleString(
              locale === "zh" ? "zh-CN" : "en-US",
            )}
        </small>
      ) : null}
      <SyncFeatureSettings state={state} account={accountId} locale={locale} />
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        {!state?.enabled || state.needsReview ? (
          <Button
            variant="outline"
            disabled={busy || !state}
            onClick={() =>
              void run(async () => {
                if (initialized && !state?.needsReview) {
                  const p = await previewMerge(accountId);
                  await enableSync(accountId, p);
                  await syncCycle(accountId);
                } else setPreview(await previewMerge(accountId));
              })
            }
          >
            <Cloud size={15} />
            {state?.needsReview
              ? text(locale, "Review merge", "检查合并")
              : initialized
                ? text(locale, "Resume sync", "恢复同步")
                : text(locale, "Set up sync", "设置同步")}
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const results = await Promise.allSettled([
                    syncCycle(accountId),
                    syncPlanning(accountId),
                  ]);
                  const failed = results.find(
                    (result) => result.status === "rejected",
                  );
                  if (failed?.status === "rejected") throw failed.reason;
                })
              }
            >
              <RefreshCw size={15} />
              {text(locale, "Sync now", "立即同步")}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void run(() => pauseSync(accountId))}
            >
              <Pause size={15} />
              {text(locale, "Pause", "暂停")}
            </Button>
          </>
        )}
        {!initialized ? (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(async () => setPreview(await previewMerge(accountId)))
            }
          >
            {text(locale, "Merge once", "仅合并一次")}
          </Button>
        ) : null}
        {state?.outbox.length ? (
          <span className="ui-components-ui-workspace-badge course-credits preview-summary-label helper-text inline-flex items-center gap-[5px] rounded-[20px] p-[4px_9px] text-meta text-muted-foreground [border:1px_solid_var(--line)]">
            {state.outbox.length + text(locale, " pending", " 项待同步")}
          </span>
        ) : null}
      </div>
      {state?.problem && !notice ? (
        <p
          role="status"
          className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
        >
          {text(
            locale,
            state.problem === "offline"
              ? "Offline · changes are kept on this device."
              : state.problem === "quota"
                ? "Collection limit reached. Export a backup before removing items."
                : state.problem === "unauthorized"
                  ? "Sign in again to resume sync."
                  : "Waiting to retry · pending changes are kept.",
            state.problem === "offline"
              ? "当前离线，改动已保存在本机。"
              : state.problem === "quota"
                ? "已达到收藏上限，请先导出备份再清理。"
                : state.problem === "unauthorized"
                  ? "请重新登录以恢复同步。"
                  : "等待重试，待同步改动仍保留。",
          )}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
        >
          {notice}
        </p>
      ) : null}
      {state?.needsReview ? (
        <p className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]">
          <AlertCircle size={14} />
          {text(
            locale,
            "This device’s sync history expired. Review its items before merging again.",
            "此设备的同步历史已过期，请检查后重新合并。",
          )}
        </p>
      ) : null}
      {state?.conflicts.length ? (
        <SyncConflicts
          conflicts={state.conflicts}
          locale={locale}
          disabled={busy}
          onChoose={(key, choice) =>
            void run(() => chooseConflict(accountId, key, choice))
          }
        />
      ) : null}
      <WorkspaceDialog
        closeLabel={text(locale, "Close", "关闭")}
        open={!!preview}
        onOpenChange={(v) => {
          if (!v && !busy) setPreview(null);
        }}
        title={text(locale, "Merge favorites", "合并收藏")}
        description={text(
          locale,
          "Existing items are kept. Conflicting edits require your choice.",
          "保留已有收藏，冲突内容由你选择。",
        )}
      >
        {preview ? (
          <>
            <div className="grid grid-cols-[repeat(auto-fit,_minmax(min(100%,_290px),_1fr))] items-start gap-4">
              <div className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                <strong>{preview.outgoing}</strong>
                <p>{text(locale, "Device-only items", "仅本机有的项目")}</p>
              </div>
              <div className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                <strong>{preview.incoming}</strong>
                <p>{text(locale, "Cloud-only items", "仅云端有的项目")}</p>
              </div>
            </div>
            <p>
              {preview.conflicts +
                text(locale, " items need a choice", " 项需要选择版本")}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await enableSync(accountId, preview);
                    setPreview(null);
                    await syncCycle(accountId);
                  })
                }
              >
                <Check size={15} />
                {text(locale, "Merge & enable sync", "合并并开启同步")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await enableSync(accountId, preview, true);
                    setPreview(null);
                    await syncCycle(accountId);
                  })
                }
              >
                {text(locale, "Merge once", "仅合并一次")}
              </Button>
            </div>
          </>
        ) : null}
      </WorkspaceDialog>
    </section>
  );
}
