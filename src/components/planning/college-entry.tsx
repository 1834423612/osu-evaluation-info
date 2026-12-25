import { useId } from "react";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import {
  entryGuidance,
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
    <div
      data-entry-id={note.id}
      className="grid min-w-0 gap-0.5 py-1.5 wrap-anywhere"
    >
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
  onCampus,
}: {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
  onCampus?: () => void;
}) {
  const heading = useId();
  const groups = entryGuidance(input, preview, locale);
  const path = input.options.entryPath;
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (
    !groups.relevantNow.length &&
    !groups.upcoming.length &&
    !groups.referenceOnly.length
  )
    return null;
  const selected =
    path === "current_osu"
      ? t("Current OSU student", "OSU 在校生")
      : path === "external_transfer"
        ? t("External transfer", "外校转入")
        : null;
  function rows(key: keyof typeof groups) {
    return (
      <ul data-entry-group={key} className="divide-y divide-border">
        {groups[key].map((note) => (
          <li key={note.id}>
            <EntryNote note={note} locale={locale} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section
      data-entry-guidance
      aria-labelledby={heading}
      className="min-w-0 scroll-mt-[calc(var(--app-header-height)+8rem)] border-y border-border py-3"
    >
      <h3 id={heading} className="text-card-title font-semibold">
        {text(locale, "Major admission and registration", "专业录取与选课手续")}
      </h3>
      <p className="m-0 mt-1 text-meta text-muted-foreground">
        {selected
          ? t("Based on selected status", "按所选身份显示") + " · " + selected
          : t(
              "Choose a route in plan settings. Neither is assumed.",
              "请在规划设置中选择身份。以下为两个可选入口。",
            )}
      </p>
      {groups.relevantNow.length > 0 && rows("relevantNow")}
      {onCampus &&
        groups.relevantNow.some((note) => note.id === "campus-change") && (
          <button
            type="button"
            onClick={onCampus}
            className="inline-flex min-h-11 items-center gap-1 text-meta font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {t("Review campus and registration rules", "查看校区与注册限制")}
            <Iconify iconify="lucide:arrow-down" size={14} />
          </button>
        )}
      {(["upcoming", "referenceOnly"] as const).map(
        (key) =>
          groups[key].length > 0 && (
            <details key={[input.tree.program.code, path, key].join("/")}>
              <summary className="min-h-11 cursor-pointer rounded-sm py-3 text-meta font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                {key === "upcoming"
                  ? t("Upcoming steps", "后续手续")
                  : t(
                      "Other entry routes and reference",
                      "其他入学路径与参考资料",
                    )}{" "}
                ({groups[key].length})
              </summary>
              {rows(key)}
            </details>
          ),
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
