"use client";

import { CampusLabel } from "@/components/ui/campus-label";
import { Iconify } from "@/components/ui/icons";
import { useAdminAccess } from "@/hooks/use-admin-access";
import type { HistoryCampus, HistoryCourse } from "@/lib/history/offerings";
import {
  campusOptions,
  localizedTermCode,
  text,
  type Locale,
} from "@/lib/i18n";
import { NewTabIcon, termKey } from "./history-sources";

type Context = { campus: HistoryCampus; code: string; locale: Locale };

// Mounted only alongside a course conflict or an excluded class number.
export function HistoryConflictReview({ campus, code, locale }: Context) {
  const { admin } = useAdminAccess();
  if (!admin) return null;
  return (
    <a
      data-history-review=""
      className="inline-flex min-h-9 w-fit items-center rounded-sm text-meta font-medium text-[var(--dw-blue)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
      href={"/admin/history?" + new URLSearchParams({ campus, q: code })}
      target="_blank"
      rel="noreferrer"
    >
      {text(locale, "Review in admin", "在管理后台核查")}
      <NewTabIcon />
    </a>
  );
}

function reasonLabel(reason: HistoryCourse["conflictReason"], locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  switch (reason) {
    case "multiple_careers":
      return t(
        "This code spans multiple academic levels.",
        "同一课号对应多种学生类型",
      );
    case "multiple_offerings":
      return t(
        "This code matches multiple catalog entries in one term.",
        "同一学期有多条课程目录记录使用这个课号",
      );
    case "career_mismatch":
      return t(
        "Past records are for a different academic level.",
        "历史记录与当前课程的学生类型不符",
      );
    case "identity_mismatch":
      return t(
        "A catalog entry points to a different course.",
        "课程目录中的同一课号指向不同课程",
      );
    case "section_mismatch":
      return t(
        "Sources link the same class number to different courses.",
        "不同来源把同一班号归到了不同课程",
      );
    default:
      return t(
        "We cannot match these records to a single course.",
        "这些记录无法匹配到唯一课程",
      );
  }
}

function DisputedTerms({ terms, locale }: { terms: string[]; locale: Locale }) {
  const latest = 3;
  const label = (term: string) => (
    <span
      key={term}
      data-disputed-term={term}
      title={localizedTermCode(term, locale)}
      className="rounded border border-[var(--dw-line)] bg-[var(--dw-bg)] px-1.5 py-0.5 font-medium text-foreground tabular-nums"
    >
      {termKey(term)}
    </span>
  );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-meta">
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <Iconify iconify="lucide:calendar-days" size={14} />
        {text(locale, "Affected terms", "涉及学期")}
      </span>
      {terms.slice(0, latest).map(label)}
      {terms.length > latest && (
        <details className="min-w-0 open:basis-full">
          <summary className="w-fit cursor-pointer rounded-sm py-2 font-medium text-[var(--dw-blue)] focus-visible:outline-2 focus-visible:outline-ring">
            {text(locale, "Older terms", "更早学期")} · {terms.length - latest}
          </summary>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {terms.slice(latest).map(label)}
          </div>
        </details>
      )}
    </div>
  );
}

export function HistoryConflict({
  campus,
  code,
  locale,
  record,
  changeCampus,
}: Context & {
  record: HistoryCourse;
  changeCampus: (campus: HistoryCampus) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  // Only the explicit conflict metadata may be shown. Never infer coverage
  // from a rejected observation, even if an older endpoint sent one.
  const terms = Array.isArray(record.conflictTerms)
    ? [
        ...new Set(
          record.conflictTerms.filter(
            (term) => typeof term === "string" && /^1\d{2}[248]$/.test(term),
          ),
        ),
      ]
        .sort()
        .reverse()
    : [];
  return (
    <div
      data-history-conflict=""
      className="grid min-w-0 gap-3 rounded-lg border border-[var(--dw-line)] bg-[var(--dw-surface)] p-3 @min-[30rem]/details:p-4"
    >
      <div role="status" data-history-empty="" className="grid min-w-0 gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-meta">
          <strong className="inline-flex min-w-0 items-center gap-1.5 text-[var(--dw-blue)]">
            <Iconify iconify="lucide:layers" size={16} />
            {code}
          </strong>
          <CampusLabel value={campus} locale={locale} />
        </div>
        <div>
          <h3 className="font-semibold">
            {reasonLabel(record.conflictReason, locale)}
          </h3>
          <p className="mt-0.5 text-meta leading-relaxed text-muted-foreground">
            {t(
              "Grades and enrollment are hidden here to keep different courses separate.",
              "为避免混入其他课程的数据，暂不显示此校区的成绩和注册人数。",
            )}
          </p>
        </div>
        {terms.length > 0 && <DisputedTerms terms={terms} locale={locale} />}
      </div>
      <div className="grid min-w-0 gap-1.5 border-t border-[var(--dw-line)] pt-2.5 text-meta">
        <p className="font-medium">
          {t("Check another campus", "查看其他校区")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {campusOptions
            .filter(({ value }) => value !== campus.toLowerCase())
            .map(({ value }) => {
              const next = value.toUpperCase() as HistoryCampus;
              return (
                <button
                  key={value}
                  type="button"
                  data-switch-campus={next}
                  className="min-h-11 cursor-pointer rounded-md border border-[var(--dw-line)] bg-[var(--dw-bg)] px-2.5 font-medium text-[var(--dw-blue)] hover:border-current focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={() => changeCampus(next)}
                >
                  <CampusLabel value={value} locale={locale} />
                </button>
              );
            })}
        </div>
      </div>
      <HistoryConflictReview {...{ campus, code, locale }} />
    </div>
  );
}
