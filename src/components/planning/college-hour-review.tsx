"use client";

import { useMemo } from "react";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { collegeHours } from "@/lib/planning/degree-college";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";

export function CollegeHourReview({
  input,
  preview,
  locale,
}: {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
}) {
  const report = useMemo(() => collegeHours(input, preview), [input, preview]);
  if (!report) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const {
    upper,
    approved,
    regular,
    reviewCodes,
    unknownCodes,
    upperExceptions,
  } = report;
  const codes = (items: string[]) =>
    items.map((code, i) => (
      <span key={code} className="inline-block">
        {code}
        {i + 1 < items.length ? t(",", "、") : ""}
        {i + 1 < items.length && locale === "en" ? "\u00a0" : ""}
      </span>
    ));
  const rows = [
    [t("Upper division", "高阶课程"), upper],
    [t("ASC or ASC-approved", "文理学院及其认可课程"), approved],
    [t("Regular enrollment at Ohio State", "校内常规注册"), regular],
  ] as const;
  return (
    <details
      data-college-hours=""
      className="group/hours min-w-0 border-t border-border text-control"
    >
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-sm py-2 font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <Iconify
          iconify="lucide:chevron-down"
          size={15}
          className="shrink-0 -rotate-90 group-open/hours:rotate-0"
        />
        {t("Arts and Sciences estimates", "文理学院学分估算")}
        <span className="ms-auto text-meta font-medium tabular-nums">
          {t("Upper division", "高阶学分")} {upper.estimated} / {upper.minimum}
        </span>
      </summary>
      <div className="grid min-w-0 gap-2 pt-2 text-meta leading-relaxed text-muted-foreground">
        <dl className="m-0 grid gap-2">
          {rows.map(([label, m]) => (
            <div
              key={label}
              className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-0.5"
            >
              <dt className="text-control text-foreground">{label}</dt>
              <dd className="m-0 text-control font-semibold text-foreground tabular-nums">
                {m.estimated} / {m.minimum}
              </dd>
              <dd className="col-span-full m-0 flex flex-wrap gap-x-3 tabular-nums">
                <span>
                  {t("Earned", "已修")} {m.earned}
                </span>
                <span>
                  {t("In progress or planned", "在修或计划")} {m.planned}
                </span>
                <span>
                  {t("Tentative", "预测或暂定")} {m.forecast}
                </span>
                {m.review > 0 && (
                  <span className="font-medium text-amber-900">
                    {t("To verify separately", "另待核")} {m.review}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <p className="m-0">
          {t(
            "Estimates assume passing grades. Categories overlap. Verify your major’s own minimum, cross-listed courses and final-term enrollment with ASC.",
            "按课程均能通过估算，三项学分可重叠。请向学院核对专业高阶要求、跨学科同课异号和毕业学期注册资格。",
          )}
        </p>
        <p className="m-0">
          {t(
            "PHILOS 2500 and specified 2000-level courses in math and physical sciences, including CSE, can count as upper division. GENED 4001, EARTHSC 2911 and 2194 courses do not.",
            "PHILOS 2500 和指定的 2000 级数理课程（含 CSE）可计高阶学分。GENED 4001、EARTHSC 2911 和各学科 2194 不计入。",
          )}
        </p>
        {upperExceptions.length > 0 && (
          <p className="m-0">
            {t(
              "2000-level courses in the upper-division estimate include ",
              "本次高阶估算包含以下 2000 级课程 ",
            )}
            {codes(upperExceptions)}
          </p>
        )}
        {report.unallocated > 0 && (
          <p className="m-0 text-amber-900">
            {t(
              `${report.unallocated} prior credits lack course details and are left out of these estimates.`,
              `既往学分中有 ${report.unallocated} 学分缺少课程明细，未计入以上估算。`,
            )}
          </p>
        )}
        {report.priorConflict && (
          <p className="m-0 text-amber-900">
            {t(
              "Recorded courses exceed your starting credits. Check the starting total.",
              "已有课程明细超过起始学分，请核对起始总量。",
            )}
          </p>
        )}
        {unknownCodes.length > 0 && (
          <p className="m-0 break-words">
            {t(
              "Check the hours, campus or term for ",
              "请核对学分、校区或学期 ",
            )}
            {codes(unknownCodes)}
          </p>
        )}
        {reviewCodes.length > 0 && (
          <div>
            <p className="m-0">
              {t(
                "Ask ASC about outside courses used for GE or a declared minor, the teaching language of 2000-level courses, and transfer or exam credit. Transfer and exam credit do not establish regular enrollment.",
                "请向学院核对用于通识或已申报辅修的外院课、2000 级语言课的授课语言及转学或考试学分。转学与考试学分不算校内常规注册。",
              )}
            </p>
            <p className="m-0 break-words">
              <strong className="font-medium text-foreground">
                {t("To verify", "待核课程")}
              </strong>{" "}
              {codes(reviewCodes)}
            </p>
          </div>
        )}
        <a
          className="inline-flex min-h-11 w-fit items-center font-medium text-[#265e70] underline decoration-current/40 underline-offset-4 hover:decoration-current"
          href={report.source}
          target="_blank"
          rel="noreferrer"
        >
          {t(
            "2026–27 ASC degree requirements (PDF)",
            "文理学院 2026–27 学位要求（PDF）",
          )}
        </a>
      </div>
    </details>
  );
}
