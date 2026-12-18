import type { SearchEvidence } from "@/lib/search/types";
import { text, type Locale } from "@/lib/i18n";
export function SearchMatch({
  evidence,
  locale,
}: {
  evidence?: SearchEvidence;
  locale: Locale;
}) {
  if (
    !evidence ||
    (evidence.mode === "exact" &&
      !evidence.fields.includes("prereq") &&
      !evidence.fields.includes("description") &&
      !evidence.instructorNames?.length)
  )
    return null;
  const prerequisite = evidence.fields.includes("prereq");
  const description =
    evidence.fields.includes("description") &&
    !evidence.fields.includes("title");
  return (
    <div
      className="flex flex-wrap items-baseline gap-[5px_10px] p-[9px_24px] text-meta leading-[1.6] wrap-anywhere [color:#486452] [background:#f5f8f5] [border-bottom:1px_solid_#e5e8e5] max-[640px]:p-[9px_16px] [&_p]:m-0 [&_p]:w-full [&_p]:text-meta [&_p]:leading-[1.7] [&_p]:text-secondary-foreground"
      data-search-match={evidence.mode}
    >
      <span className="shrink-0 font-semibold">
        {prerequisite
          ? text(locale, "Listed in prerequisites", "先修要求")
          : evidence.instructorNames?.length
            ? evidence.mode === "fuzzy"
              ? text(locale, "Similar instructor name", "相近的教师姓名")
              : text(locale, "Matching instructor", "匹配的授课教师")
            : evidence.mode === "relaxed"
              ? text(locale, "Partial match", "部分关键词匹配")
              : evidence.mode === "fuzzy"
                ? text(locale, "Close match", "相近匹配")
                : description
                  ? text(locale, "Description match", "介绍片段匹配")
                  : text(locale, "Prefix match", "前缀匹配")}
      </span>
      {evidence.instructorNames?.length ? (
        <span>{evidence.instructorNames.join(" · ")}</span>
      ) : null}
      {evidence.corrections.length ? (
        <span>
          {evidence.corrections
            .slice(0, 3)
            .map((item) => `${item.from} → ${item.to}`)
            .join(" · ")}
        </span>
      ) : null}
      {(prerequisite || description) && evidence.snippet ? (
        <p>{evidence.snippet}</p>
      ) : null}
    </div>
  );
}
