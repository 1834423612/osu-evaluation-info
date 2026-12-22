import { ChoiceSelect } from "@/components/ui/choice-select";
import { useState } from "react";
import { AdminSearch } from "./admin-tools";
import { Button } from "@/components/ui/button";
import { ListFilter, X } from "@/components/ui/icons";
import { localizedCampus } from "@/lib/i18n";
import { gridReviewStates, gridStates } from "@/lib/rmp/admin-draft";
export type Filters = {
  q: string;
  course: string;
  professor: string;
  keyword: string;
  status: string;
  review: string;
  campus: string;
  page: number;
  pageSize: number;
  sort: string;
  direction: string;
};
const filterClass =
  "max-w-full min-h-9 cursor-pointer border-b border-dashed border-[#9787ad] bg-transparent px-1 text-control text-[#4d3678] focus-visible:outline-primary";
export function BindingFilters({
  filters,
  changeFilters,
  query,
  setQuery,
  zh,
}: {
  filters: Filters;
  changeFilters: (patch: Partial<Filters>) => void;
  query: string;
  setQuery: (value: string) => void;
  zh: boolean;
}) {
  const t = (en: string, cn: string) => (zh ? cn : en);
  const locale = zh ? "zh" : "en";
  const fields = [
    ["course", t("Course or title", "课程号或名称")],
    ["professor", t("Instructor", "教师")],
    ["keyword", t("Review text or evidence", "评价或证据关键词")],
  ] as const;

  const categories = [
    ["status", t("Status", "状态")],
    ["review", t("Review decision", "核对决定")],
    ["campus", t("Campus", "校区")],
    ...fields,
    ["sort", t("Sort", "排序")],
  ] as const;
  const [key, setKey] = useState<(typeof categories)[number][0]>("status");
  const [advanced, setAdvanced] = useState(false);
  const current = [
    ...(filters.status !== "all"
      ? [
          {
            name: gridStates[filters.status][zh ? 1 : 0],
            reset: { status: "all" },
          },
        ]
      : []),
    ...(filters.review !== "all"
      ? [
          {
            name: Object.entries(gridReviewStates).find(
              ([v]) => v === filters.review,
            )?.[1][zh ? 1 : 0],
            reset: { review: "all" },
          },
        ]
      : []),
    ...(filters.campus !== "ALL"
      ? [
          {
            name: localizedCampus(filters.campus, locale),
            reset: { campus: "ALL" },
          },
        ]
      : []),
    ...fields
      .filter(([k]) => filters[k])
      .map(([k, label]) => ({
        name: label + " · " + filters[k],
        reset: { [k]: "" },
      })),
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-3">
        <AdminSearch
          className="w-full max-w-xl sm:w-auto sm:min-w-64 sm:flex-1"
          locale={locale}
          label={t("Search bindings", "搜索绑定")}
          maxLength={120}
          value={query}
          onChange={setQuery}
          placeholder={t(
            "Course, instructor or OSU username",
            "搜索课号、教师或 OSU 用户名",
          )}
        />
        <Button
          size="sm"
          variant={advanced ? "secondary" : "ghost"}
          aria-expanded={advanced}
          aria-controls="binding-filters"
          onClick={() => setAdvanced(!advanced)}
        >
          <ListFilter />
          {t("More filters", "更多筛选")}
        </Button>
        {current.map(({ name, reset }) => (
          <button
            type="button"
            className="flex min-h-8 max-w-full items-center gap-1 text-left text-meta wrap-anywhere text-[#4d3678] hover:underline"
            key={Object.keys(reset)[0]}
            onClick={() => changeFilters(reset)}
          >
            <span className="sr-only">{t("Remove", "移除")} </span>
            {name}
            <X size={13} className="shrink-0" />
          </button>
        ))}
        {(current.length > 0 ||
          query ||
          filters.sort !== "priority" ||
          filters.direction !== "asc") && (
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              setQuery("");
              changeFilters({
                status: "all",
                review: "all",
                campus: "ALL",
                course: "",
                professor: "",
                keyword: "",
                q: "",
                sort: "priority",
                direction: "asc",
              });
            }}
          >
            {t("Clear filters", "清空筛选")}
          </Button>
        )}
      </div>
      <div
        id="binding-filters"
        hidden={!advanced}
        className="mt-2 border-l-[3px] border-[#9579bd] bg-[#f0ebf5] px-3 py-2"
      >
        <div
          role="group"
          aria-label={t("Filter by", "筛选条件")}
          className="flex flex-wrap items-center gap-x-4 border-b border-[#d6cade]"
        >
          {categories.map(([field, label]) => (
            <button
              key={field}
              type="button"
              aria-pressed={key === field}
              onClick={() => setKey(field)}
              className="min-h-9 border-b-2 border-transparent text-meta text-muted-foreground hover:text-foreground aria-pressed:border-[#563d85] aria-pressed:font-semibold aria-pressed:text-[#523379]"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex max-w-xl min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-control">
          {key === "status" ? (
            <ChoiceSelect
              className={filterClass}
              aria-label={t("State filter", "状态筛选")}
              value={filters.status}
              onValueChange={(value) => changeFilters({ status: value })}
            >
              {Object.entries(gridStates).map(([k, v]) => (
                <option key={k} value={k}>
                  {v[zh ? 1 : 0]}
                </option>
              ))}
            </ChoiceSelect>
          ) : key === "review" ? (
            <ChoiceSelect
              className={filterClass}
              aria-label={t("Review decision filter", "核对决定筛选")}
              value={filters.review}
              onValueChange={(value) => changeFilters({ review: value })}
            >
              {Object.entries(gridReviewStates).map(([key, labels]) => (
                <option key={key} value={key}>
                  {labels[zh ? 1 : 0]}
                </option>
              ))}
            </ChoiceSelect>
          ) : key === "campus" ? (
            <ChoiceSelect
              className={filterClass}
              aria-label={t("Campus filter", "校区筛选")}
              value={filters.campus}
              onValueChange={(value) => changeFilters({ campus: value })}
            >
              {["ALL", "COL", "MNS", "LMA", "MRN", "NWK", "WST"].map((k) => (
                <option key={k} value={k}>
                  {k === "ALL"
                    ? t("All campuses", "全部校区")
                    : localizedCampus(k, zh ? "zh" : "en")}
                </option>
              ))}
            </ChoiceSelect>
          ) : key === "sort" ? (
            <>
              <ChoiceSelect
                className={filterClass}
                aria-label={t("Sort order", "排序")}
                value={filters.sort}
                onValueChange={(value) =>
                  changeFilters({ sort: value, direction: "asc" })
                }
              >
                {Object.entries({
                  priority: t("Review priority", "核对优先级"),
                  updatedAt: t("Last updated", "更新时间"),
                  token: t("Source label", "原始标签"),
                  professor: t("Faculty", "教师"),
                  campus: t("Campus", "校区"),
                  state: t("Status", "状态"),
                  courseKey: t("Official course", "官方课号"),
                }).map(([k, label]) => (
                  <option value={k} key={k}>
                    {label}
                  </option>
                ))}
              </ChoiceSelect>
              <ChoiceSelect
                className={filterClass}
                aria-label={t("Direction", "排序方向")}
                value={filters.direction}
                onValueChange={(value) => changeFilters({ direction: value })}
              >
                <option value="asc">{t("Ascending", "升序")}</option>
                <option value="desc">{t("Descending", "降序")}</option>
              </ChoiceSelect>
            </>
          ) : (
            <input
              key={key + "-" + filters[key]}
              className="min-h-10 min-w-40 flex-1 rounded-md border border-[#9d8bae] bg-card px-3 text-control outline-offset-1 focus-visible:outline-2 focus-visible:outline-[#684394]"
              placeholder={t("Enter to apply", "输入后按回车应用")}
              aria-label={fields.find(([k]) => key === k)?.[1]}
              maxLength={
                key === "keyword" ? 200 : key === "professor" ? 120 : 80
              }
              defaultValue={filters[key]}
              onBlur={(e) => {
                if (e.target.value !== filters[key])
                  changeFilters({ [key]: e.target.value });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
          )}
        </div>
      </div>
    </>
  );
}
