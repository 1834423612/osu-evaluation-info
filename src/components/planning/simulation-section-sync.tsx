"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import type { SectionChanges, SectionPlan } from "@/lib/planning/section-links";
import { PlanningDialog } from "./planning-surface";

export function SimulationSectionSync({
  review,
  locale,
  source,
  disabled,
  onConfirm,
}: {
  review: SectionChanges;
  locale: Locale;
  source?: SectionPlan;
  disabled: boolean;
  onConfirm: (review: SectionChanges) => void;
}) {
  const [open, setOpen] = useState(false);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const title = t("Apply to timetable", "套用到课表");
  if (!review.changes.length)
    return (
      <span
        className="inline-flex min-h-8 items-center gap-1 text-meta font-medium text-emerald-800"
        data-timetable-current
      >
        <Iconify iconify="lucide:check" size={15} />
        {t("Matches timetable", "与课表一致")}
      </span>
    );
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-sync-sections
        className="h-auto min-h-9 border-sky-200 px-2 whitespace-normal text-sky-900 hover:bg-sky-50 max-sm:h-auto"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Iconify iconify="lucide:calendar-days" size={15} />
        {title}
      </Button>
      {open && (
        <PlanningDialog
          open
          guard={false}
          detectFormChanges={false}
          onOpenChange={setOpen}
          title={title}
          description={t(
            "Review the class numbers. Only this plan will change. Ohio State registrations and saved calendar groups stay the same.",
            "请核对课程编号。仅更新当前方案的班次，学校注册记录和已保存的日程组不受影响。",
          )}
          closeLabel={t("Close", "关闭")}
        >
          <div className="rr-block grid min-w-0 gap-3" data-telemetry-private>
            <p className="text-control font-semibold wrap-anywhere">
              {source?.title ?? t("My academic plan", "我的学业规划")} ·{" "}
              {semesterLabel(review.term, locale)}
            </p>
            <ul className="divide-y divide-border rounded-xl bg-slate-50 px-3">
              {review.changes.map((c) => (
                <li
                  key={c.code}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3"
                >
                  <span className="flex items-center gap-1.5">
                    <strong className="text-control font-medium">
                      {c.code}
                    </strong>
                    <span className="text-meta text-slate-600">
                      {c.campus} ·{" "}
                      {c.registered
                        ? t("Registered", "已注册")
                        : t("Preview", "预排")}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-meta tabular-nums">
                    <span className="wrap-anywhere text-muted-foreground">
                      {c.before.map((n) => "#" + n).join(" · ") ||
                        t("Not set", "未选择")}
                    </span>
                    <Iconify iconify="lucide:arrow-right" size={14} />
                    <span className="font-semibold wrap-anywhere text-sky-800">
                      {c.after.map((n) => "#" + n).join(" · ") ||
                        t("From record", "按导入记录")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {review.changes.some((c) => !c.registered) && (
              <p className="text-meta leading-relaxed text-slate-600">
                {t(
                  "Preview courses remain unregistered.",
                  "预排课程仍为未注册状态。",
                )}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                {t("Cancel", "取消")}
              </Button>
              <Button
                type="button"
                data-apply-sections
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  onConfirm(review);
                }}
              >
                {t("Confirm changes", "确认更新")}
              </Button>
            </div>
          </div>
        </PlanningDialog>
      )}
    </>
  );
}
