"use client";
import { MergePreviewContent } from "./merge-preview-content";
import { SyncFeatureSettings } from "./sync-feature-settings";
import { SyncConflicts } from "./sync-conflicts";
import { syncPlanning } from "@/lib/planning/client-sync";
import { useActionNotice } from "@/hooks/use-action-notice";
import { useEffect, useState } from "react";
import { Cloud, RefreshCw, Pause, AlertCircle } from "@/components/ui/icons";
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
          code === "conflict_changed"
            ? "The conflict changed. Review the current values."
            : code === "quota"
              ? "Collection limit reached. Export a backup or select fewer items."
              : code === "unauthorized" || code === "account_changed"
                ? "Sign in again before syncing."
                : "Sync paused. Your local items and pending changes are kept. Try again online.",
          code === "conflict_changed"
            ? "冲突已变化，请核对当前值。"
            : code === "quota"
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
    <section className="mb-7 w-full min-w-0 border-t-2 border-[#493949] pt-5 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title">
      <div className="mb-3 flex items-center justify-between gap-3 [&_h2]:m-0">
        <h2>
          <Cloud size={18} />
          {text(locale, "Cloud sync", "云端同步")}
        </h2>
        <span className="inline-flex min-h-7 shrink-0 items-center gap-1.5 self-center text-meta font-medium text-[#36645b]">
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
        <small className="mt-1 block text-meta text-muted-foreground">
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
          <span className="inline-flex min-h-7 shrink-0 items-center gap-1.5 self-center text-meta font-medium text-[#36645b]">
            {state.outbox.length + text(locale, " pending", " 项待同步")}
          </span>
        ) : null}
      </div>
      {state?.problem && !notice ? (
        <p
          role="status"
          className="border-l-[3px] border-[#c09354] bg-[#f7f1e6] px-3 py-2 text-control wrap-anywhere"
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
          className="border-l-[3px] border-[#c09354] bg-[#f7f1e6] px-3 py-2 text-control wrap-anywhere"
        >
          {notice}
        </p>
      ) : null}
      {state?.needsReview ? (
        <p className="border-l-[3px] border-[#c09354] bg-[#f7f1e6] px-3 py-2 text-control wrap-anywhere">
          <AlertCircle size={14} />
          {text(
            locale,
            "This device’s sync history expired. Review its items before merging again.",
            "此设备的同步历史已过期，请检查后重新合并。",
          )}
        </p>
      ) : null}
      {state?.conflicts.length &&
      (!state.enabled || state.features?.favorites === false) ? (
        <p
          role="status"
          className="mt-4 border-l-[3px] border-[#c09354] bg-[#f7f1e6] px-3 py-2 text-control"
        >
          {text(
            locale,
            "To choose a version, turn on Favorites & folders above.",
            "开启上方的“收藏与分类”同步后，即可选择要保留的版本。",
          )}
        </p>
      ) : null}
      {state?.conflicts.length ? (
        <SyncConflicts
          conflicts={state.conflicts}
          locale={locale}
          disabled={
            busy || !state.enabled || state.features?.favorites === false
          }
          onChoose={(conflict, choice) =>
            void run(() => chooseConflict(accountId, conflict, choice))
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
        {preview && (
          <MergePreviewContent
            preview={preview}
            locale={locale}
            disabled={busy}
            onConfirm={(mode) =>
              void run(async () => {
                await enableSync(accountId, preview, mode);
                setPreview(null);
                await syncCycle(accountId);
              })
            }
          />
        )}
      </WorkspaceDialog>
    </section>
  );
}
