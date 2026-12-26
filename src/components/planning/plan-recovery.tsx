"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { type RecoveryItem, retentionMs } from "@/lib/planning/plan-recovery";
import type { PlanRecovery } from "./use-plan-recovery";
import { PlanningDialog } from "./planning-surface";

type Props = {
  recovery: PlanRecovery;
  locale: Locale;
  select: (id: string | null) => void;
  disabled: boolean;
};
function actionTitle(item: RecoveryItem, locale: Locale) {
  return item.kind === "transfer"
    ? text(locale, "Plan transferred", "资料已迁移")
    : item.kind === "plan"
      ? text(locale, "Plan deleted", "资料已删除")
      : text(locale, "Removed from plan", "已从规划中移除");
}
function titles(item: RecoveryItem, locale: Locale) {
  return item.parts
    .map((p) => p.title || text(locale, "My academic plan", "我的学业规划"))
    .join(" · ");
}

function Undo({
  item,
  recovery,
  locale,
  restore,
}: {
  item: RecoveryItem;
  recovery: PlanRecovery;
  locale: Locale;
  restore: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [left, setLeft] = useState(12);
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const { pending, dismiss } = recovery;
  useEffect(() => {
    if (!left) return dismiss();
    if (paused || focused || pending) return;
    const timer = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left, paused, focused, pending, dismiss]);
  const available = recovery.direct(item);
  return createPortal(
    <div
      role="status"
      data-plan-undo=""
      data-telemetry-private=""
      data-floating-obstacle=""
      className="rr-block fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-1/2 z-[90] flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-2 overflow-hidden rounded-xl border border-teal-200 bg-[#153e3a] px-2 py-2 text-control text-white shadow-lg sm:gap-3 sm:px-3"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setPaused(true);
      }}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <div className="min-w-0">
        <strong>{actionTitle(item, locale)}</strong>
        <span className="block max-w-64 truncate text-meta text-teal-100">
          {recovery.temporary === item.id
            ? t("This page only", "仅当前页面可撤回")
            : titles(item, locale)}
        </span>
      </div>
      <span
        aria-hidden="true"
        className="ms-1 shrink-0 text-meta text-teal-100 tabular-nums"
      >
        {left}s
      </span>
      <Button
        variant="ghost"
        type="button"
        size="sm"
        className="shrink-0 bg-teal-50 px-2 text-teal-950 hover:bg-white"
        data-recovery-undo=""
        disabled={pending}
        onClick={available ? restore : () => recovery.show(true)}
      >
        <Iconify
          iconify={available ? "lucide:rotate-ccw" : "lucide:history"}
          size={14}
        />
        {available ? t("Undo", "撤回") : t("Trash", "回收站")}
      </Button>
      <Button
        variant="ghost"
        type="button"
        size="icon-sm"
        aria-label={t("Dismiss", "关闭提示")}
        data-recovery-dismiss=""
        onClick={dismiss}
        className="size-8 shrink-0 hover:bg-white/10 hover:text-white"
      >
        <Iconify iconify="lucide:x" size={15} />
      </Button>
      <span
        aria-hidden="true"
        style={{ transform: "scaleX(" + left / 12 + ")" }}
        className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-teal-200 motion-safe:transition-transform motion-safe:duration-1000 motion-safe:ease-linear"
      />
    </div>,
    document.body,
  );
}

export function PlanRecoveryNotice({
  recovery,
  locale,
  select,
  disabled,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { open, show, entries, notice, pending, error } = recovery;
  const [purge, setPurge] = useState<string | null>(null);
  async function restore(item: RecoveryItem, copy = false) {
    let target = item.parts[0].id;
    const ok = await recovery.restore(
      item,
      copy
        ? (name) => {
            const id = browserUuid();
            target = id;
            return {
              id,
              title: (
                t("Recovered · ", "恢复 · ") +
                (name || t("My academic plan", "我的学业规划"))
              ).slice(0, 60),
            };
          }
        : undefined,
    );
    if (ok) {
      setPurge(null);
      show(false);
      select(target);
    }
  }
  const failure = t(
    "Could not update this plan. Check the latest changes, available space and plan limit.",
    "无法更新资料，请检查最新修改、可用空间及资料数量上限。",
  );
  return (
    <>
      {error && !open && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg bg-amber-50 p-3 text-control text-amber-950"
        >
          {failure}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("Dismiss", "关闭提示")}
            onClick={() => show(false)}
          >
            <Iconify iconify="lucide:x" size={15} />
          </Button>
        </div>
      )}
      {!open && !disabled && notice && (
        <Undo
          key={notice.id}
          item={notice}
          recovery={recovery}
          locale={locale}
          restore={() => void restore(notice)}
        />
      )}
      <PlanningDialog
        open={open}
        onOpenChange={(v) => {
          setPurge(null);
          show(v);
        }}
        title={t("Recently deleted and transferred", "回收站与迁移记录")}
        description={t(
          "This browser keeps up to 8 changes for 7 days, space permitting. If storage is full, up to 8 extra changes are kept only until you leave or refresh.",
          "本机最多保存 8 条记录，保留 7 天。空间不足时，当前页面可临时保留最多 8 条，离开或刷新后失效。",
        )}
        guard={false}
        detectFormChanges={false}
        closeLabel={t("Close", "关闭")}
      >
        <div
          data-plan-recovery=""
          data-telemetry-private=""
          className="rr-block grid min-w-0 gap-3 text-control"
        >
          {!entries.length && (
            <p className="rounded-xl bg-muted p-5 text-center text-muted-foreground">
              {t(
                "No recent removals or transfers.",
                "暂无可恢复的删除或迁移记录。",
              )}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950"
            >
              {failure}
            </p>
          )}
          {entries.map((item) => {
            const direct = recovery.direct(item);
            const expires = new Date(item.at + retentionMs);
            const language = locale === "zh" ? "zh-CN" : "en-US";
            const date = (d: Date) =>
              d.toLocaleString(language, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              });
            const deleting = purge === item.id;
            return (
              <article
                data-temporary-recovery={
                  recovery.isTemporary(item.id) ? "" : undefined
                }
                key={item.id}
                className="grid min-w-0 gap-2 rounded-xl border border-border bg-card p-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="rounded-lg bg-teal-50 p-2 text-teal-800">
                    <Iconify
                      iconify={
                        item.kind === "transfer"
                          ? "lucide:arrow-right-left"
                          : "lucide:history"
                      }
                      size={18}
                    />
                  </span>
                  <div className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 text-meta text-muted-foreground">
                      {actionTitle(item, locale)} · {date(new Date(item.at))}
                    </span>
                    <strong className="block wrap-anywhere">
                      {titles(item, locale)}
                    </strong>
                    <span className="text-meta text-muted-foreground">
                      {recovery.isTemporary(item.id)
                        ? t(
                            "Only available on this page.",
                            "仅限当前页面恢复。",
                          )
                        : t("Expires ", "到期 ") + date(expires)}
                    </span>
                  </div>
                </div>
                {deleting ? (
                  <p className="mb-0 rounded-lg bg-amber-50 px-3 py-2 text-meta text-amber-950">
                    {t(
                      "Permanently remove this recovery point? You cannot restore it again.",
                      "永久删除这条回收记录？删除后无法恢复。",
                    )}
                  </p>
                ) : (
                  !direct && (
                    <p className="mb-0 rounded-lg bg-amber-50 px-3 py-2 text-meta text-amber-950">
                      {t(
                        "This plan changed. Restore a separate copy to keep your newer edits.",
                        "资料有新修改，将恢复为独立副本，保留最新编辑。",
                      )}
                    </p>
                  )
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending || disabled}
                    type="button"
                    onClick={() => setPurge(deleting ? null : item.id)}
                  >
                    {deleting
                      ? t("Cancel", "取消")
                      : t("Delete forever", "永久删除")}
                  </Button>
                  {deleting ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={pending || disabled}
                      type="button"
                      onClick={() => void recovery.forget(item.id)}
                    >
                      {t("Confirm deletion", "确认永久删除")}
                    </Button>
                  ) : (
                    <Button
                      data-recovery-restore=""
                      type="button"
                      className="bg-[#205d56] text-white hover:bg-[#184942]"
                      size="sm"
                      disabled={pending || disabled}
                      onClick={() => void restore(item, !direct)}
                    >
                      <Iconify iconify="lucide:rotate-ccw" size={15} />
                      {direct
                        ? item.kind === "transfer"
                          ? t("Undo transfer", "撤回迁移")
                          : t("Restore", "恢复")
                        : t("Restore as copy", "恢复为副本")}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </PlanningDialog>
    </>
  );
}
