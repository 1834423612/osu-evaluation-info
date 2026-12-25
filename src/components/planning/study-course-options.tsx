"use client";
import { Iconify } from "@/components/ui/icons";
import { text, localizedCampus, type Locale } from "@/lib/i18n";
import { periodLabel } from "@/lib/planning/degree-policy";
import type { StudyAlternative } from "@/lib/planning/study-alternatives";
import { semesterLabel } from "@/lib/planning/workspace";

export function StudyCourseOptions({
  items,
  locale,
  compact = false,
}: {
  items: StudyAlternative[];
  locale: Locale;
  compact?: boolean;
}) {
  if (!items.length) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (code: string) => semesterLabel(periodLabel(code), locale);
  return (
    <section
      data-study-alternatives=""
      className="@container/options grid min-w-0 gap-2 rounded-xl border border-[#c9d9ea] bg-[#f1f6fc] p-3 text-control text-[#253f65] sm:p-4"
    >
      <h4 className="flex items-center gap-2 text-card-title font-semibold">
        <Iconify iconify="lucide:map" size={19} className="shrink-0" />
        {t("Other ways to take these courses", "跨校与其他修读时间")}
      </h4>
      <ul className="m-0 grid min-w-0 list-none divide-y divide-[#cddceb] p-0 @min-[810px]/options:auto-cols-fr @min-[810px]/options:grid-flow-col @min-[810px]/options:divide-x @min-[810px]/options:divide-y-0">
        {items.map((item) => (
          <li
            key={[item.code, item.term, item.campus].join("-")}
            data-study-option={item.kind}
            className="grid min-w-0 content-start gap-1 py-2 wrap-anywhere @min-[810px]/options:px-4 @min-[810px]/options:first:pl-0"
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <strong className="text-card-title font-semibold">
                {item.code}
              </strong>
              <span className="inline-flex items-center gap-1 text-meta font-medium">
                <Iconify
                  iconify={
                    item.kind === "earlier"
                      ? "lucide:calendar-clock"
                      : "lucide:map-pin"
                  }
                  size={14}
                />
                {item.kind === "earlier"
                  ? t("Could be earlier", "可查更早学期")
                  : item.kind === "visit"
                    ? t("Cross-campus in this plan", "本方案跨校修读")
                    : item.kind === "later"
                      ? t("Later on your route", "也可考虑延后")
                      : t("Another campus", "可查其他校区")}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {item.term !== item.scheduledTerm && (
                <>
                  <span className="text-meta">
                    {t("Planned", "当前安排")} · {term(item.scheduledTerm)}
                  </span>
                  <Iconify iconify="lucide:arrow-right" size={15} />
                </>
              )}
              <strong className="font-semibold">
                {term(item.term)} · {localizedCampus(item.campus, locale)} (
                {item.campus})
              </strong>
              <span className="text-meta">
                {item.hours}
                {t(item.hours === 1 ? " credit" : " credits", " 学分")}
              </span>
            </div>
            <p className="m-0 text-meta leading-relaxed">
              {item.forecast
                ? t("Estimate based on ", "预测依据 · ") +
                  term(item.observedTerm) +
                  t(" offerings.", " 开课记录。")
                : t("Listed in the published catalog.", "已列入当期目录。")}
              {item.needsRoom &&
                t(
                  " Review this term’s load before moving the course.",
                  "调整前需核对该学期是否有余量。",
                )}
            </p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 border-t border-[#cddceb] pt-2">
        <p className="m-0 min-w-0 flex-[1_1_16rem] text-meta leading-relaxed">
          {t(
            "An online section may avoid a commute. Check Distance Learning, prerequisites and campus permission when sections are published. No online section is confirmed here.",
            "想免去通勤，可以在班次公布后筛选线上授课（Distance Learning）。目前未确认有网课，还需核对先修和跨校许可。",
          )}
        </p>
        <a
          className="inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4"
          href="https://classes.osu.edu/"
          target="_blank"
          rel="noreferrer"
        >
          {compact
            ? t("Check sections", "核对班次")
            : t("Check OSU sections", "去 OSU 查班次")}{" "}
          <Iconify iconify="lucide:arrow-up-right" size={14} />
        </a>
      </div>
    </section>
  );
}
