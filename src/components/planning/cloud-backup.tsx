"use client";
import { useEffect, useState } from "react";
import { FeatureSyncStatus } from "@/components/sync/feature-sync-status";
import { Iconify } from "@/components/ui/icons";
import {
  PLANNING_EVENT,
  planningState,
  type PlanningState,
} from "@/lib/planning/client-sync";
import { SYNC_EVENT, readSyncState } from "@/lib/sync/client";
import { syncFeatures } from "@/lib/sync/features";
import {
  projectSyncPlan,
  domainConflictDifferences,
} from "@/lib/planning/sync-selection";
import { text, type Locale } from "@/lib/i18n";
export function CloudBackup({
  account,
  locale,
}: {
  account: string | null;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [state, setState] = useState<PlanningState | null>(null);
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    let active = true;
    const read = () => {
      try {
        setState(planningState(account));
      } catch {
        setState(null);
      }
      if (account)
        void readSyncState(account)
          .then((value) => {
            if (active)
              setEnabled(value.enabled && syncFeatures(value).planning);
          })
          .catch(() => {});
    };
    queueMicrotask(read);
    window.addEventListener(PLANNING_EVENT, read);
    window.addEventListener(SYNC_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      active = false;
      window.removeEventListener(PLANNING_EVENT, read);
      window.removeEventListener(SYNC_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, [account]);
  const pending =
    state &&
    JSON.stringify(
      projectSyncPlan(state.plan, state.base, {
        favorites: true,
        planning: true,
        calendars: false,
      }),
    ) !== JSON.stringify(state.base);
  return (
    <section
      className="my-3 rounded-xl border border-border bg-card p-3 sm:p-4 [&_a]:text-meta [&_a]:text-primary [&_h2]:m-[0_0_8px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_p]:text-meta [&_p]:leading-[1.7] [&_p]:text-muted-foreground [&_small]:text-meta [&_small]:text-muted-foreground"
      data-analytics-area="planning_sync"
    >
      <h2>
        <Iconify iconify="lucide:cloud" size={18} className="text-success" />
        {t("Account sync", "账号同步")}
      </h2>
      <p role="status">
        {!account
          ? t(
              "Sign in with a verified account to sync your plan and favorites automatically.",
              "登录已验证的账号后，自动同步规划与收藏。",
            )
          : !enabled
            ? t(
                "Plan sync is paused on this device.",
                "此设备的规划同步已暂停。",
              )
            : state?.problem === "unavailable" ||
                (state?.conflict &&
                  domainConflictDifferences(
                    state.base,
                    state.plan,
                    state.conflict.remote,
                    "planning",
                  ).length)
              ? t(
                  "Sync needs attention. Open plan sync to review or retry.",
                  "同步需要处理，请打开规划同步以核对或重试。",
                )
              : pending || !state?.syncedAt
                ? t(
                    "Saved on this device. Waiting to sync changes…",
                    "已保存在此设备，正在等待同步变更…",
                  )
                : t(
                    "Plan changes sync automatically across your devices.",
                    "规划变更已自动同步，可在其他设备继续使用。",
                  )}
      </p>
      {state?.syncedAt && (
        <small>
          {t("Last synced", "上次同步")}{" "}
          {new Date(state.syncedAt).toLocaleString(
            locale === "zh" ? "zh-CN" : "en-US",
          )}
        </small>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <FeatureSyncStatus feature="planning" locale={locale} />
      </div>
      <div className="mt-3 flex items-start gap-2.5 pt-3 text-muted-foreground [border-top:1px_solid_var(--line)] [&_p]:m-0 [&_svg]:mt-0.5 [&_svg]:shrink-0">
        <Iconify iconify="lucide:shield-check" size={17} />
        <p>
          {state?.templateStatus === "saved"
            ? t(
                "De-identified program requirements archived automatically.",
                "去个人化的专业要求已自动归档。",
              )
            : state?.templateStatus === "account-required"
              ? t(
                  "Verify your institutional email in Account to complete automatic template archiving.",
                  "在账户中验证学校邮箱后，即可完成通用专业要求自动归档。",
                )
              : t(
                  "Imported program requirements are queued for automatic archiving. Templates exclude personal course attempts, grades and semester plans.",
                  "导入的专业要求将自动整理归档。通用模板会移除个人修读记录、成绩和学期安排。",
                )}
        </p>
      </div>
    </section>
  );
}
