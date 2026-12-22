import type { ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import type { Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { SeasonMark, SubjectMark } from "./semester-visuals";

export function SemesterHeading({
  term,
  locale,
  summary,
  credits,
  unit,
  over = false,
  heading: Title = "h3",
}: {
  term: string;
  locale: Locale;
  summary: ReactNode;
  credits: ReactNode;
  unit: string;
  over?: boolean;
  heading?: "h2" | "h3";
}) {
  return (
    <header className="flex items-center gap-2.5 py-3.5">
      <SeasonMark term={term} size={36} />
      <div className="min-w-0 flex-1">
        <Title className="text-card-title leading-tight font-semibold text-slate-900">
          {semesterLabel(term, locale)}
        </Title>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta leading-snug text-slate-600">
          {summary}
        </div>
      </div>
      <div
        data-floating-obstacle
        data-over={over}
        className="max-w-[36%] text-right leading-tight text-slate-900 tabular-nums data-[over=true]:text-amber-800"
      >
        <strong className="block text-section-title leading-none font-semibold">
          {credits}
        </strong>
        <small className="mt-1 block text-meta leading-tight text-slate-600">
          {unit}
        </small>
      </div>
    </header>
  );
}

// Keep credits on the same right edge even when a title wraps or the row is editable.
export function SemesterLine({
  subject,
  code,
  title,
  credits,
  meta,
  actions,
}: {
  subject?: string | null;
  code: ReactNode;
  title?: ReactNode;
  credits: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5">
      {subject ? (
        <SubjectMark subject={subject} size={32} />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-[10px] bg-amber-50 text-amber-800"
        >
          <Iconify iconify="lucide:square-dashed" size={18} />
        </span>
      )}
      <div className="min-w-0">
        <div className="flex min-h-5 items-center gap-1">
          <div className="min-w-0 text-control leading-snug font-semibold wrap-anywhere text-slate-900">
            {code}
          </div>
          {actions}
          <span
            data-floating-obstacle
            className="course-credits ms-auto shrink-0 ps-1 text-meta leading-snug font-semibold text-slate-700 tabular-nums"
          >
            {credits}
          </span>
        </div>
        {(title || meta) && (
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta leading-snug wrap-anywhere text-slate-600">
            {title && <p>{title}</p>}
            {meta && (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-600">
                {title && (
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                )}
                {meta}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
