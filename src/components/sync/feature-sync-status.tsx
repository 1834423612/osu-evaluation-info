"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Difference, SyncConflicts } from "./sync-conflicts";
import { MergePreviewContent } from "./merge-preview-content";
import {
  Cloud,
  CloudOff,
  CloudAlert,
  RefreshCw,
  CircleCheck,
  Pause,
} from "@/components/ui/icons";
import { authClient } from "@/lib/auth/client";
import {
  SYNC_EVENT,
  readSyncState,
  syncCycle,
  setFeatureSync,
  chooseConflict,
  previewMerge,
  enableSync,
  type MergePreview,
} from "@/lib/sync/client";
import type { SyncState } from "@/lib/sync/model";
import { syncFeatures, type SyncFeature } from "@/lib/sync/features";
import {
  PLANNING_EVENT,
  planningState,
  resolvePlanningConflict,
  syncPlanning,
  requestPlanningSync,
  type PlanningState,
} from "@/lib/planning/client-sync";
import {
  projectSyncPlan,
  domainConflictDifferences,
} from "@/lib/planning/sync-selection";
import { hasPendingSavedChanges } from "@/lib/sync/storage-status";
import { readSyncItems } from "@/lib/sync/workspace";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
export function FeatureSyncStatus({
  feature,
  locale,
  conflictsOnly = false,
}: {
  conflictsOnly?: boolean;
  feature: SyncFeature;
  locale: Locale;
}) {
  const { data: session } = authClient.useSession();
  const account = session?.user.emailVerified ? session.user.id : null;
  return (
    <SyncStatus
      key={account ?? "guest"}
      account={account}
      needsVerification={!!session && !session.user.emailVerified}
      feature={feature}
      locale={locale}
      conflictsOnly={conflictsOnly}
    />
  );
}
function SyncStatus({
  account,
  needsVerification,
  feature,
  locale,
  conflictsOnly,
}: {
  conflictsOnly: boolean;
  account: string | null;
  needsVerification: boolean;
  feature: SyncFeature;
  locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(6);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [state, setState] = useState<SyncState | null>(null),
    [plan, setPlan] = useState<PlanningState | null>(null),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(false);
  const t = (en: string, zh: string) => text(locale, en, zh);
  useEffect(() => {
    let live = true,
      revision = 0;
    const read = async () => {
      const stamp = ++revision;
      if (!account) {
        setState(null);
        setPlan(null);
        return;
      }
      try {
        const next = await readSyncState(account);
        const planning =
          feature === "favorites" ? null : planningState(account);
        if (!live || revision !== stamp) return;
        setState(next);
        setPlan(planning);
        setPending(
          feature === "favorites"
            ? hasPendingSavedChanges(next, readSyncItems())
            : JSON.stringify(
                projectSyncPlan(
                  planning?.plan ?? null,
                  planning?.base ?? null,
                  {
                    favorites: true,
                    planning: feature === "planning",
                    calendars: feature === "calendars",
                  },
                ),
              ) !== JSON.stringify(planning?.base ?? null),
        );
      } catch {
        if (live && revision === stamp) setPending(true);
      }
    };
    void read();
    for (const name of [
      SYNC_EVENT,
      PLANNING_EVENT,
      "course-atlas:preferences",
      "storage",
    ])
      window.addEventListener(name, read);
    return () => {
      live = false;
      for (const name of [
        SYNC_EVENT,
        PLANNING_EVENT,
        "course-atlas:preferences",
        "storage",
      ])
        window.removeEventListener(name, read);
    };
  }, [account, feature]);
  const differences = useMemo(
    () =>
      feature !== "favorites" && plan?.conflict
        ? domainConflictDifferences(
            plan.base,
            plan.plan,
            plan.conflict.remote,
            feature,
          )
        : [],
    [feature, plan],
  );
  const conflict =
    feature === "favorites"
      ? !!state && (!!state.conflicts.length || state.needsReview)
      : !!differences.length;
  const enabled = !!state?.enabled && syncFeatures(state)[feature];
  const problem =
    feature === "favorites" ? state?.problem : plan?.problem === "unavailable";
  const date = feature === "favorites" ? state?.lastSyncAt : plan?.syncedAt;
  const label = !account
    ? t("Local only", "仅本机")
    : !state || !state.initialized
      ? t("Checking sync", "核对同步中")
      : !enabled
        ? conflict
          ? t("Sync conflict · paused", "同步冲突 · 已暂停")
          : t("Sync paused", "同步已暂停")
        : conflict
          ? t("Resolve sync conflict", "处理同步冲突")
          : problem
            ? t("Sync needs attention", "同步待处理")
            : pending
              ? t("Waiting to sync", "等待同步")
              : date
                ? t("Synced", "已同步")
                : t("Checking sync", "核对同步中");
  const Icon =
    !enabled && !conflict
      ? CloudOff
      : conflict || problem
        ? CloudAlert
        : pending
          ? Cloud
          : CircleCheck;
  const title =
    feature === "favorites"
      ? t("Favorites sync", "收藏同步")
      : feature === "planning"
        ? t("Plan sync", "规划同步")
        : t("Calendar sync", "日历同步");
  async function run(action: () => Promise<void>) {
    if (!account || busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      notify(
        error instanceof Error && error.message === "conflict_changed"
          ? t(
              "The conflict changed. Review the current values.",
              "冲突已变化，请核对当前值。",
            )
          : t(
              "Sync could not finish. Your local changes are kept.",
              "同步暂未完成，本机改动仍保留。",
            ),
        "error",
      );
    } finally {
      setBusy(false);
    }
  }
  if (conflictsOnly && !conflict && !open) return null;
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="min-w-0 text-meta data-[conflict]:border-destructive data-[conflict]:bg-destructive/10 data-[conflict]:font-semibold data-[conflict]:text-destructive data-[conflict]:hover:bg-destructive/15"
        data-conflict={conflict || undefined}
        aria-label={label}
        aria-haspopup="dialog"
        title={title}
        data-analytics-action="sync_status_open"
        data-sync-feature={feature}
        onClick={() => setOpen(true)}
      >
        <Icon size={15} aria-hidden="true" />
        <span>{label}</span>
      </Button>
      <WorkspaceDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setPreview(null);
            setLimit(6);
          }
        }}
        closeLabel={t("Close", "关闭")}
        title={title}
        description={label}
        guard={false}
        detectFormChanges={false}
        wide={conflict || !!preview}
      >
        <div className="grid min-w-0 gap-2 sm:gap-3" data-telemetry-private>
          {!account ? (
            <Button asChild variant="outline" className="w-fit">
              <Link href="/account">
                {needsVerification
                  ? t("Verify email to sync", "验证邮箱后同步")
                  : t("Sign in to sync", "登录后同步")}
              </Link>
            </Button>
          ) : preview ? (
            <MergePreviewContent
              favoritesOnly
              preview={preview}
              locale={locale}
              disabled={busy}
              onConfirm={() =>
                void run(async () => {
                  await enableSync(account, preview, "favorites");
                  setPreview(null);
                  await syncCycle(account);
                })
              }
            />
          ) : (
            <>
              {date && (
                <p className="text-meta text-muted-foreground">
                  {t("Last synced · ", "上次同步 · ")}
                  {new Date(date).toLocaleString(
                    locale === "zh" ? "zh-CN" : "en-US",
                  )}
                </p>
              )}
              {state?.initialized && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    disabled={busy}
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void run(() => setFeatureSync(account, feature, !enabled))
                    }
                  >
                    {enabled ? <Pause size={15} /> : <Cloud size={15} />}
                    {enabled
                      ? t("Pause sync", "暂停同步")
                      : t("Resume sync", "恢复同步")}
                  </Button>
                  {enabled && !conflict && (
                    <Button
                      disabled={busy}
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void run(() =>
                          feature === "favorites"
                            ? syncCycle(account)
                            : syncPlanning(account, feature),
                        )
                      }
                    >
                      <RefreshCw size={15} />
                      {t("Sync now", "立即同步")}
                    </Button>
                  )}
                </div>
              )}
              {state && !state.initialized && feature !== "favorites" && (
                <Button
                  variant="outline"
                  className="w-fit"
                  onClick={requestPlanningSync}
                >
                  {t("Retry sync initialization", "重试初始化同步")}
                </Button>
              )}
              {state &&
                feature === "favorites" &&
                (!state.initialized || state.needsReview) && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    className="w-fit"
                    onClick={() =>
                      void run(async () =>
                        setPreview(await previewMerge(account)),
                      )
                    }
                  >
                    {t("Review favorites merge", "检查收藏合并")}
                  </Button>
                )}
              {feature === "favorites" && !!state?.conflicts.length && (
                <SyncConflicts
                  conflicts={state.conflicts}
                  locale={locale}
                  disabled={busy || !enabled}
                  onChoose={(conflict, choice) =>
                    void run(() => chooseConflict(account, conflict, choice))
                  }
                />
              )}
              {feature !== "favorites" &&
                plan?.conflict &&
                !!differences.length && (
                  <section
                    className="rounded-lg border border-destructive/35 bg-destructive/5 p-3"
                    aria-label={t("Conflicting changes", "冲突改动")}
                  >
                    <h3 className="text-card-title font-semibold text-destructive">
                      {t("Conflicting changes", "冲突改动")} (
                      {differences.length})
                    </h3>
                    <div className="max-h-96 min-w-0 overflow-y-auto overscroll-contain">
                      {differences.slice(0, limit).map((difference, index) => (
                        <Difference
                          key={index}
                          difference={difference}
                          locale={locale}
                        />
                      ))}
                    </div>
                    {differences.length > limit && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setLimit(limit + 12)}
                      >
                        {t("Show more fields", "查看更多字段")} (
                        {differences.length - limit})
                      </Button>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(["local", "cloud"] as const).map((choice) => (
                        <Button
                          key={choice}
                          variant="outline"
                          size="sm"
                          disabled={busy || !enabled}
                          onClick={() =>
                            void run(() =>
                              resolvePlanningConflict(
                                account,
                                feature,
                                choice,
                                {
                                  version: plan.conflict!.version,
                                  differences,
                                },
                              ),
                            )
                          }
                        >
                          {choice === "local"
                            ? t("Keep device values", "保留本机值")
                            : t("Use cloud values", "使用云端值")}
                        </Button>
                      ))}
                    </div>
                  </section>
                )}
            </>
          )}
        </div>
      </WorkspaceDialog>
    </>
  );
}
