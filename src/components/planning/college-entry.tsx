import { useId } from "react";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import {
  collegeEntry,
  type CollegeEntryNote,
} from "@/lib/planning/college-entry";
import { entryReviewed } from "@/lib/planning/college-entry-rules";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";

function EntryNote({
  note,
  locale,
}: {
  note: CollegeEntryNote;
  locale: Locale;
}) {
  return (
    <div className="grid min-w-0 gap-0.5 py-1.5 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h4 className="text-control leading-snug font-semibold">
          {note.title}
        </h4>
        <a
          href={note.source}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1 rounded-sm text-meta font-medium text-primary underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
        >
          {text(locale, "OSU source", "OSU 原文")}
          <span className="sr-only"> · {note.title}</span>
          <Iconify iconify="lucide:arrow-up-right" size={14} />
        </a>
      </div>
      <p className="m-0 max-w-[78ch] text-control leading-relaxed">
        {note.detail}
      </p>
    </div>
  );
}
export function CollegeEntry({
  input,
  preview,
  locale,
}: {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
}) {
  const heading = useId();
  const [first, ...rest] = collegeEntry(input, preview, locale);
  if (!first) return null;
  return (
    <section
      aria-labelledby={heading}
      className="min-w-0 border-y border-border py-3"
    >
      <h3 id={heading} className="text-card-title font-semibold">
        {text(locale, "Major admission and registration", "专业录取与选课手续")}
      </h3>
      <EntryNote note={first} locale={locale} />
      {rest.length > 0 && (
        <details key={input.tree.program.code}>
          <summary className="min-h-11 cursor-pointer rounded-sm py-3 text-meta font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring">
            {text(
              locale,
              `Other entry routes and requirements (${rest.length})`,
              `其他入读途径与要求（${rest.length}）`,
            )}
          </summary>
          <ul className="divide-y divide-border">
            {rest.map((note) => (
              <li key={note.id}>
                <EntryNote note={note} locale={locale} />
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="m-0 text-meta leading-relaxed text-muted-foreground">
        {text(
          locale,
          "Policy summaries only. Confirm your route and term with OSU. Reviewed ",
          "仅为政策摘要，请向 OSU 核对适用路径及学期。核对日期 ",
        )}
        <time dateTime={entryReviewed}>{entryReviewed}</time>
      </p>
    </section>
  );
}
