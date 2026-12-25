"use client";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { text, localizedCampus, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";
import type { StudyAlternative } from "@/lib/planning/study-alternatives";
import type { TryStudyEdit } from "./study-choices";
import { SeasonMark } from "./semester-visuals";

type Props = {
  items: StudyAlternative[];
  locale: Locale;
  busy: boolean;
  adjust: TryStudyEdit;
  draft?: boolean;
};
export function StudyCourseOptions({
  items,
  locale,
  busy,
  adjust,
  draft,
}: Props) {
  const [open, setOpen] = useState(false);
  const [error, fail] = useState("");
  const [pending, setPending] = useState("");
  if (!items.length) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (v: string) => semesterLabel(periodLabel(v), locale);
  const { code, scheduledTerm, scheduledCampus } = items[0];
  const earliest = items
    .filter((i) => i.term < scheduledTerm)
    .sort((a, b) => a.term.localeCompare(b.term))[0];
  const away = items.some((i) => i.home !== i.campus);
  const label = earliest
    ? t("Earlier", "可提前") + " · " + term(earliest.term)
    : away
      ? t("Other campuses", "可跨校")
      : t("Later term", "可延后");
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        fail("");
      }}
    >
      <SheetTrigger asChild>
        <button
          type="button"
          data-study-alternatives={code}
          className="inline-flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg px-1 text-left text-meta font-semibold text-[#224d80] hover:bg-[#e9f2ff]"
          aria-label={
            code +
            " · " +
            label +
            " · " +
            items.length +
            t(" options", " 个选项")
          }
        >
          <Iconify
            iconify={away ? "lucide:map-pin" : "lucide:calendar-clock"}
            size={15}
          />
          {label}
          {away && earliest && t(" · Campus", " · 跨校")}
          <span className="rounded-md bg-[#e8f0fc] px-1.5 tabular-nums">
            {items.length}
          </span>
          <Iconify iconify="lucide:chevron-right" size={14} />
        </button>
      </SheetTrigger>
      <SheetContent className="w-full max-w-lg gap-0 bg-white">
        <SheetHeader className="gap-2 pb-3">
          <SheetTitle className="text-section-title">
            {code} · {items.length}
            {t(" options", " 个可试排方案")}
          </SheetTitle>
          <SheetDescription>
            {t("Now", "当前")} · {term(scheduledTerm)} ·{" "}
            {localizedCampus(scheduledCampus, locale)} ({scheduledCampus})
          </SheetDescription>
        </SheetHeader>
        <div className="grid min-h-0 content-start gap-3 overflow-y-auto overscroll-contain px-4 pb-4">
          {items.map((item) => {
            const id = item.term + item.campus;
            const cross = item.campus !== item.home;
            return (
              <button
                type="button"
                key={id}
                disabled={busy}
                data-study-option={id}
                onClick={async () => {
                  fail("");
                  setPending(id);
                  const problem = await adjust(
                    draft
                      ? { kind: "draft", code, term: item.term }
                      : {
                          kind: "place",
                          code,
                          term: item.term,
                          campus: item.campus,
                          from: scheduledTerm,
                        },
                  );
                  setPending("");
                  if (problem) fail(problem);
                  else setOpen(false);
                }}
                className="group grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl border border-[#cbd9e9] bg-[#f6f9fd] p-3 text-left text-control transition-colors hover:border-[#336092] hover:bg-[#edf4fc] disabled:opacity-70"
              >
                <SeasonMark term={item.term} />
                <span className="grid gap-1">
                  <strong className="text-card-title text-[#163c63]">
                    {term(item.term)}
                  </strong>
                  <span>
                    {localizedCampus(item.campus, locale)} ({item.campus}) ·{" "}
                    {item.hours}
                    {t(" cr", " 学分")}
                  </span>
                </span>
                <Iconify
                  iconify={
                    pending === id
                      ? "lucide:loader-circle"
                      : "lucide:arrow-right"
                  }
                  className={
                    pending === id
                      ? "motion-safe:animate-spin"
                      : "text-[#24527f] motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
                  }
                  size={18}
                />
                <span className="col-span-full flex flex-wrap items-center gap-1.5 text-meta">
                  <span className="rounded-md bg-white px-2 py-1 font-medium text-[#224d80]">
                    {item.kind === "earlier"
                      ? t("Earlier", "提前")
                      : item.kind === "later"
                        ? t("Later", "延后")
                        : t("Same term", "同学期")}
                  </span>
                  {cross && (
                    <span className="rounded-md bg-[#fae8e7] px-2 py-1 font-medium text-[#962839]">
                      {t("Visit", "跨校")} · {item.home} → {item.campus}
                    </span>
                  )}
                  {item.needsRoom && (
                    <span className="text-amber-900">
                      {t("Needs rebalancing", "需重排腾出余量")}
                    </span>
                  )}
                  <span className="text-muted-foreground">
                    {item.forecast
                      ? t("Forecast from ", "预测依据 · ") +
                        term(item.observedTerm)
                      : t("Published", "已有开课记录")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-auto grid gap-2 border-t border-border p-4 text-meta leading-relaxed">
          {error && (
            <p role="alert" className="m-0 font-semibold text-[#9a301d]">
              {error}
            </p>
          )}
          <span role="status">
            {pending
              ? t("Rechecking the full schedule…", "正在复核全部学期…")
              : t(
                  "Select a term to recalculate. Only a compatible schedule will replace the preview.",
                  "点击方案重新计算，满足排课条件后才更新预览。",
                )}
          </span>
          {(away || draft) && (
            <span className="text-muted-foreground">
              {t(
                "Columbus online sections also require campus-change eligibility. Check for Distance Learning when sections open.",
                "哥伦布线上班同样需要转校区资格。班次公布后请核对是否提供线上课（Distance Learning）。",
              )}{" "}
              <a
                href="https://classes.osu.edu/"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-[#24527f] underline"
              >
                {t("OSU sections", "查看班次")} ↗
              </a>
            </span>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
