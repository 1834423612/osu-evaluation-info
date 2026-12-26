import type { ReactNode } from "react";
import { CourseGradeSummary } from "@/components/catalog/course-grade-summary";
import {
  SeasonMark,
  SubjectMark,
} from "@/components/planning/semester-visuals";
import { Iconify } from "@/components/ui/icons";
import {
  localizedCampus,
  localizedTermCode,
  text,
  type Locale,
} from "@/lib/i18n";
import type { SectionItem } from "@/lib/lists/sections";

export function GroupNumber({ index }: { index: number }) {
  return (
    <span
      aria-hidden
      className="grid h-10 w-8 shrink-0 place-content-center self-start rounded-t-sm bg-[#483753] pb-1 text-control font-semibold text-[#fff0cd] tabular-nums [clip-path:polygon(0_0,100%_0,100%_100%,50%_87%,0_100%)]"
    >
      {String(index + 1).padStart(2, "0")}
    </span>
  );
}

// A list may span terms. Keep the source section beside its own course even
// when the reader has selected a different semester for catalog links.
export function CourseHeading({
  item,
  index,
  locale,
  original = false,
  condensed = false,
  headingId,
  children,
}: {
  item: SectionItem;
  index: number;
  locale: Locale;
  original?: boolean;
  condensed?: boolean;
  headingId?: string;
  children?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 @lg/entries:gap-x-3">
      <div className="flex items-center gap-3 @lg/entries:row-span-2">
        <span
          className="hidden w-6 text-center text-meta text-muted-foreground tabular-nums @xs/entries:block"
          aria-hidden
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <SubjectMark subject={item.subject} />
      </div>
      <h3
        id={headingId}
        className="col-start-2 text-card-title font-bold wrap-anywhere @lg/entries:text-course-title"
      >
        {item.planned && !item.planned.code.startsWith("@")
          ? item.planned.code || text(locale, "New course", "新课程")
          : item.subject + " " + item.catalogNumber}
      </h3>
      {children && (
        <div className="col-start-3 row-start-1 flex items-center gap-2 @lg/entries:row-span-2 @lg/entries:gap-3">
          {children}
        </div>
      )}
      <p
        className={`col-span-full min-w-0 text-control wrap-anywhere text-[#453d4b] @lg/entries:col-start-2 @lg/entries:col-end-3 ${condensed ? "line-clamp-2" : ""}`}
      >
        {item.title}
      </p>
      <CourseFacts item={item} locale={locale} original={original} inSection />
    </div>
  );
}

export function CourseFacts({
  item,
  locale,
  original,
  inSection = false,
}: {
  item: SectionItem;
  locale: Locale;
  original: boolean;
  inSection?: boolean;
}) {
  const planned = item.planned ?? item.placement;
  if (!planned && !item.term && !item.campus && !item.classNumber) return null;
  return (
    <div className="col-span-full mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta wrap-anywhere text-muted-foreground tabular-nums @lg/entries:col-start-2">
      {original && (
        <span className="font-medium">
          {text(locale, "Original", "原记录")}
        </span>
      )}
      {planned && (
        <>
          <strong className="text-teal-800">
            {Number.isFinite(planned.hours) ? planned.hours : "—"}{" "}
            {text(locale, "credits", "学分")}
          </strong>
          {!!planned.areas.length && (
            <span>GE · {planned.areas.join(" / ")}</span>
          )}
          {planned.requirement && (
            <span className="rounded bg-indigo-50 px-1.5 text-indigo-800">
              BDP
            </span>
          )}
          {!!planned.options.length && (
            <span>
              {planned.options.length} {text(locale, "alternatives", "门备选")}
            </span>
          )}
          {item.transfer && <span>{text(locale, "Transfer", "外修")}</span>}
          {planned.review && (
            <span className="text-amber-800">
              {text(locale, "Needs review", "待复核")}
            </span>
          )}
        </>
      )}
      {item.term && (!inSection || !item.planned || original) && (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <SeasonMark term={item.term} size={22} />
          {localizedTermCode(item.term, locale)}
        </span>
      )}
      {item.campus && (!inSection || !item.planned || original) && (
        <span className="inline-flex min-w-0 items-center gap-1">
          <Iconify iconify="lucide:map-pin" className="shrink-0" size={15} />
          {localizedCampus(item.campus, locale)}
        </span>
      )}
      {item.classNumber && (
        <span>
          <span className="sr-only">{text(locale, "Section ", "班次 ")}</span>#
          {item.classNumber}
        </span>
      )}
      {item.campus && item.term && !item.transfer && (
        <CourseGradeSummary
          campus={item.campus}
          code={item.subject + " " + item.catalogNumber}
          term={item.term}
          locale={locale}
        />
      )}
    </div>
  );
}
