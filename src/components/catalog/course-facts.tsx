"use client";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Iconify, BookOpen, ReceiptText } from "@/components/ui/icons";
import type { CatalogCourse, CatalogFee } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
export function courseIdLabel(course: CatalogCourse) {
  return [
    ...new Set([...(course.courseIds ?? []), course.courseId].filter(Boolean)),
  ].join(" / ");
}
export function CourseIdentityFacts({
  course,
  locale,
  compact = false,
  showCourseId = true,
  className,
}: {
  course: CatalogCourse;
  locale: Locale;
  compact?: boolean;
  showCourseId?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const ids = courseIdLabel(course);
  const credits =
    course.creditsMin === course.creditsMax
      ? String(course.creditsMin)
      : `${course.creditsMin}–${course.creditsMax}`;
  return (
    <span
      className={cn(
        `filter-match-count inline-flex min-w-0 flex-wrap items-center text-meta leading-[1.5] text-muted-foreground ${compact ? "mt-0 flex-[1_1_auto] gap-[4px_9px]" : "mt-1.5 gap-1.5"}`,
        className,
      )}
      data-compact={compact ? "true" : undefined}
    >
      <span
        className={`ui-components-catalog-course-facts-factChip ui-components-catalog-course-facts-credit inline-flex min-w-0 items-center ${compact ? "min-h-5 gap-[3px] rounded-none border-0 bg-transparent p-0 whitespace-nowrap" : "min-h-6.5 gap-[5px] rounded-[6px] border border-border p-[3px_7px] [background:var(--subtle-surface)]"}`}
      >
        <Iconify
          iconify="lucide:graduation-cap"
          size={13}
          aria-hidden="true"
          className="text-primary"
        />
        {credits} {text(locale, "credits", "学分")}
      </span>
      {showCourseId && ids ? (
        <button
          className={`ui-components-catalog-course-facts-factChip inline-flex min-w-0 cursor-pointer items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${compact ? "min-h-5 gap-[3px] rounded-none border-0 bg-transparent p-0" : "min-h-6.5 gap-[5px] rounded-[6px] border border-border p-[3px_7px] [background:var(--subtle-surface)] hover:[border-color:var(--accent-border)] hover:bg-accent"}`}
          type="button"
          title={text(locale, "Copy course code", "复制课程代码")}
          aria-label={text(
            locale,
            `Copy course code ${ids}`,
            `复制课程代码 ${ids}`,
          )}
          onClick={async (event) => {
            event.stopPropagation();
            try {
              await navigator.clipboard.writeText(ids);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {
              /* Visible identifiers remain selectable. */
            }
          }}
        >
          <Iconify iconify="lucide:hash" size={12} aria-hidden="true" />
          {!compact ? <span>{text(locale, "Code", "课程代码")}</span> : null}
          <code className="[font-family:inherit] text-meta font-semibold wrap-anywhere text-foreground tabular-nums select-text">
            {ids}
          </code>
          {copied ? (
            <Iconify
              iconify="lucide:check"
              size={12}
              aria-hidden="true"
              className={compact ? "hidden" : undefined}
            />
          ) : (
            <Iconify
              iconify="lucide:copy"
              size={12}
              aria-hidden="true"
              className={compact ? "hidden" : undefined}
            />
          )}
        </button>
      ) : showCourseId && !compact ? (
        <span className="text-meta">
          {text(locale, "Code loading…", "课程代码加载中…")}
        </span>
      ) : null}
    </span>
  );
}
function feeAmount(fee: CatalogFee, locale: Locale) {
  return fee.amount === null
    ? text(locale, "See fee details", "查看费用")
    : `$${fee.amount.toLocaleString("en-US", { minimumFractionDigits: fee.amount % 1 ? 2 : 0 })}`;
}
export function FeePills({
  fees,
  locale,
}: {
  fees: CatalogFee[];
  locale: Locale;
}) {
  if (!fees.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-[4px_6px]">
      {fees.map((fee) => {
        const Icon = fee.kind === "textbook" ? BookOpen : ReceiptText;
        return (
          <span
            className="inline-flex items-center gap-1 rounded-[5px] p-[3px_6px] text-meta font-normal whitespace-nowrap [color:#80612b] [background:#fffcf7] [border:1px_solid_#eee4d1]"
            key={fee.description}
            title={fee.description}
          >
            <Icon className="[flex:0_0_auto]" size={11} aria-hidden="true" />
            {fee.kind === "textbook"
              ? text(locale, "Textbook", "教材")
              : text(locale, "Course fee", "课程费")}
            <strong className="font-semibold tabular-nums">
              {feeAmount(fee, locale)}
            </strong>
          </span>
        );
      })}
    </span>
  );
}
export function CourseFees({
  course,
  locale,
  compact = false,
}: {
  course: CatalogCourse;
  locale: Locale;
  compact?: boolean;
}) {
  const fees = [
    ...new Map(
      [
        ...(course.fees ?? []),
        ...course.sections.flatMap((s) => s.fees ?? []),
      ].map((f) => [f.description, f]),
    ).values(),
  ];
  if (!fees.length) return null;
  const limit = compact ? 2 : 3;
  const sectionSpecific = fees.some(
    (f) => !(course.fees ?? []).some((v) => v.description === f.description),
  );
  return (
    <div
      className={`flex flex-wrap items-center gap-[6px_9px] text-meta leading-[1.5]${compact ? "" : "m-[11px_0] rounded-[7px] p-[9px_11px] [background:#fffbf3] [border:1px_solid_#eee0c3]"}`}
      aria-label={text(locale, "Course fees", "课程费用")}
    >
      <FeePills fees={fees.slice(0, limit)} locale={locale} />
      {fees.length > limit ? (
        <details className="group/course-fees filter-match-count text-meta text-muted-foreground open:basis-full">
          <summary className="cursor-pointer group-open/course-fees:mb-[5px]">
            +{fees.length - limit} {text(locale, "fees", "项费用")}
          </summary>
          <FeePills fees={fees.slice(limit)} locale={locale} />
        </details>
      ) : null}
      {sectionSpecific ? (
        <small className="text-meta text-muted-foreground">
          {text(locale, "Varies by section", "按班次收取")}
        </small>
      ) : null}
    </div>
  );
}
