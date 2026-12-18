"use client";
import { hasCourseFields } from "@/lib/catalog/course-query";
import { Iconify } from "@/components/ui/icons";
import type { CatalogResponse } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
export function SearchContext({
  result,
  locale,
  onChoose,
  onClearSubject,
  onSwitchMode,
  liveMode = false,
}: {
  result: CatalogResponse;
  locale: Locale;
  onChoose: (query: string, clearSubject?: boolean) => void;
  onClearSubject?: () => void;
  onSwitchMode?: (mode: "live" | "index") => void;
  liveMode?: boolean;
}) {
  const info = result.searchInfo;
  if (!info?.query) return null;
  const advanced = hasCourseFields(info.query);
  const subjects = info.suggestions.filter((item) => item.kind === "subject");
  const courses = info.suggestions.filter((item) => item.kind === "course");
  const numbers = info.suggestions.filter((item) => item.kind === "number");
  const groups = [
    {
      choices: subjects,
      label: text(locale, "Narrow by subject", "也可按学科查找"),
    },
    {
      choices: courses,
      label: advanced
        ? text(
            locale,
            "Try a similar search with these filters",
            "保留其他筛选，试试相近的查询",
          )
        : text(
            locale,
            "Similar available courses — choose to search",
            "相近的已开课程，可点击重新查询",
          ),
    },
    {
      choices: numbers,
      label: text(
        locale,
        "Search this number across subjects",
        "只按编号跨学科查找",
      ),
    },
  ];
  return (
    <section
      className="m-[0_0_18px] rounded-[9px] p-[13px_15px] [background:#f5faf7] [border:1px_solid_#cbd9d3] max-[640px]:p-3 [&_>_small]:mt-1 [&_>_small]:block [&_>_small]:text-meta [&_>_small]:leading-[1.7] [&_>_small]:text-muted-foreground [&_p]:m-[7px_0_0] [&_p]:text-meta [&_p]:leading-[1.8] [&_p]:text-secondary-foreground"
      data-search-context
      aria-label={text(
        locale,
        "Search interpretation and suggestions",
        "搜索说明与建议",
      )}
    >
      <div className="flex flex-wrap items-center gap-[7px] text-meta [color:#365e52] [&_>_span]:ml-auto [&_>_span]:rounded-[4px] [&_>_span]:bg-white [&_>_span]:p-[2px_6px] [&_>_span]:text-meta [&_>_span]:font-medium [&_>_span]:whitespace-nowrap [&_>_span]:[border:1px_solid_#d3e1da] [&_>_svg]:shrink-0 [&_strong]:min-w-0 [&_strong]:font-semibold [&_strong]:wrap-anywhere">
        <Iconify iconify="lucide:search" size={15} />
        <strong>
          {text(
            locale,
            `Results for “${info.query}”`,
            `“${info.query}”的搜索结果`,
          )}
        </strong>
        <span>
          {advanced
            ? text(locale, "Advanced search", "高级搜索")
            : info.kind === "subject"
              ? text(locale, "Subject", "学科")
              : info.kind === "course"
                ? text(locale, "Course code", "课程代码")
                : info.kind === "number"
                  ? text(locale, "Course number", "课程编号")
                  : text(locale, "Keywords", "关键词")}
        </span>
      </div>
      {info.conflict || info.fallbackReason || info.relaxed ? (
        <p>
          {info.conflict
            ? text(
                locale,
                "Query and subject filter differ.",
                "查询与学科筛选不一致。",
              )
            : info.fallbackReason
              ? text(
                  locale,
                  "Live search · Limited typo correction",
                  "官方实时查询 · 容错有限",
                )
              : text(locale, "Partial keyword matches", "部分关键词匹配")}
        </p>
      ) : null}
      {onSwitchMode && !advanced ? (
        <button
          type="button"
          className="mt-2 text-meta text-primary underline [text-underline-offset:3px]"
          onClick={() => onSwitchMode(liveMode ? "index" : "live")}
        >
          {liveMode
            ? text(locale, "Use tolerant catalog search", "使用容错目录搜索")
            : text(
                locale,
                "Check with live official search",
                "改用官方实时查询",
              )}
        </button>
      ) : null}
      {info.conflict && onClearSubject ? (
        <button
          className="mt-2 text-meta text-primary underline [text-underline-offset:3px]"
          type="button"
          onClick={onClearSubject}
        >
          {text(locale, "Remove subject filter", "移除学科筛选")}
        </button>
      ) : null}
      {!info.complete && result.hasMore ? (
        <small>
          {text(
            locale,
            "More matches may be available on subsequent pages.",
            "当前展示一组匹配结果，可翻页继续查找。",
          )}
        </small>
      ) : null}
      {groups.map(({ choices, label }) => {
        const expandable =
          choices[0]?.kind === "course" && result.courses.length > 0;
        const Group = expandable ? "details" : "div";
        return choices.length ? (
          <Group
            className="mt-3 pt-2.5 [border-top:1px_solid_#dbe5df] [&_>_div]:flex [&_>_div]:flex-wrap [&_>_div]:gap-1.5 [&_>_span]:mb-[7px] [&_>_span]:block [&_>_span]:text-meta [&_>_span]:text-muted-foreground [&_>_summary]:mb-[7px] [&_>_summary]:cursor-pointer [&_>_summary]:text-meta [&_>_summary]:[color:#365e52] [&_button]:inline-flex [&_button]:max-w-full [&_button]:items-center [&_button]:gap-1.5 [&_button]:rounded-[5px] [&_button]:bg-white [&_button]:p-[6px_8px] [&_button]:text-left [&_button]:text-meta [&_button]:leading-[1.6] [&_button]:wrap-anywhere [&_button]:[color:#365e52] [&_button]:[border:1px_solid_#cbd9d3] max-[640px]:[&_button]:w-full max-[640px]:[&_button]:justify-between [&_button_>_svg]:shrink-0 [&_button:hover]:[border-color:#7fa793] [&_button:hover]:[background:#ecf5ef]"
            key={`${info.query}:${label}`}
          >
            {expandable ? (
              <summary>
                {label} ({choices.length})
              </summary>
            ) : (
              <span>{label}</span>
            )}
            <div>
              {choices.slice(0, 6).map((choice) => (
                <button
                  key={choice.query}
                  type="button"
                  onClick={() =>
                    onChoose(choice.query, choice.kind === "number")
                  }
                  data-search-suggestion={choice.query}
                >
                  {choice.label}
                  <Iconify iconify="lucide:arrow-up-right" size={12} />
                </button>
              ))}
            </div>
          </Group>
        ) : null;
      })}
    </section>
  );
}
