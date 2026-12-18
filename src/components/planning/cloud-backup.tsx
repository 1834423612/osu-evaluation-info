"use client";
import { useEffect, useState } from "react";
import { FeatureSyncStatus } from "@/components/sync/feature-sync-status";
import { Iconify } from "@/components/ui/icons";
import {
  PLANNING_EVENT,
  planningState,
  type PlanningState,
} from "@/lib/planning/client-sync";
import { SYNC_EVENT } from "@/lib/sync/client";
import { text, type Locale } from "@/lib/i18n";

export function CloudBackup({
  account,
  locale,
  expanded = true,
}: {
  account: string | null;
  locale: Locale;
  expanded?: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [details, setDetails] = useState<Pick<
    PlanningState,
    "templateStatus" | "syncedAt"
  > | null>(null);
  useEffect(() => {
    if (!expanded || !account) return;
    let active = true;
    const read = () => {
      if (!active) return;
      try {
        const { templateStatus, syncedAt } = planningState(account);
        setDetails({ templateStatus, syncedAt });
      } catch {
        setDetails(null);
      }
    };
    queueMicrotask(read);
    const events = [PLANNING_EVENT, SYNC_EVENT, "storage"];
    for (const event of events) window.addEventListener(event, read);
    return () => {
      active = false;
      for (const event of events) window.removeEventListener(event, read);
    };
  }, [account, expanded]);
  const archive = details?.templateStatus;
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-3 py-3 text-meta leading-relaxed text-muted-foreground empty:hidden sm:px-4"
      data-analytics-area="planning_sync"
    >
      {/* The page header already shows normal sync status. A conflict must
          remain actionable here even when the source list is collapsed. */}
      <FeatureSyncStatus
        feature="planning"
        locale={locale}
        conflictsOnly={!expanded}
      />
      {expanded && (
        <>
          <p role="status" className="min-w-0 flex-1 basis-44 wrap-anywhere">
            {!account
              ? t(
                  "Sign in with a verified account to sync plans and favorites.",
                  "登录已验证的账号后可同步规划与收藏。",
                )
              : details?.syncedAt
                ? t("Last synced ", "上次同步 ") +
                  new Date(details.syncedAt).toLocaleString(
                    locale === "zh" ? "zh-CN" : "en-US",
                  )
                : t(
                    "Manage automatic plan sync on this device.",
                    "管理此设备的规划自动同步。",
                  )}
          </p>
          <div className="grid basis-full grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1">
            <Iconify
              iconify="lucide:shield-check"
              size={16}
              aria-hidden="true"
              className="mt-0.5"
            />
            <p>
              {t(
                "Private backups include all plans. Backups and account sync include imported grades and grade notes. Names, student IDs, emails and original PDFs are excluded.",
                "私密备份包含所有方案。备份和账号同步包含识别出的成绩与成绩备注，不保存姓名、学号、邮箱或原始 PDF。",
              )}
            </p>
            <p className="col-start-2">
              {t(
                "Shared plans omit grades. Automatic program archives exclude personal course records, grades and schedules.",
                "分享规划不含成绩。自动归档的通用专业要求不含个人修读记录、成绩或学期安排。",
              )}
              {account && archive && (
                <span className="ms-1 font-medium text-foreground">
                  {archive === "saved"
                    ? t("Program requirements archived.", "专业要求已归档。")
                    : archive === "account-required"
                      ? t(
                          "Verify your school email in Account to complete archiving.",
                          "请在账户中验证学校邮箱以完成归档。",
                        )
                      : t(
                          "Archiving will retry automatically.",
                          "归档稍后自动重试。",
                        )}
                </span>
              )}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
