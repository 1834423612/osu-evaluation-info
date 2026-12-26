import { planFirst } from "@/lib/lists/studio";
import { studySchema } from "@/lib/lists/model";
import { useMemo, useState } from "react";
import { useCourseView } from "@/hooks/use-course-view";
import { StudyReader } from "./study-reader";
import { ReadingGroup } from "./reading-group";
import { SeasonMark } from "@/components/planning/semester-visuals";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { StateNotice } from "@/components/ui/workspace-panel";
import { text, type Locale } from "@/lib/i18n";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { SearchField } from "@/components/ui/search-field";
import { suggestions } from "@/lib/lists/suggestions";
import { semesterCode, filterGroups } from "@/lib/lists/editor";
import type { ListDetail, ListContent } from "@/lib/lists/model";
import { listSections } from "@/lib/lists/sections";

export function SectionReader({
  content,
  locale,
  row,
  initial = 0,
}: {
  initial?: number;
  content: ListContent;
  locale: Locale;
  row?: ListDetail;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const [selected, select] = useState(initial);
  const hasPlan = useMemo(
    () => !!content.study && studySchema.safeParse(content.study).success,
    [content.study],
  );
  const [targetTerm, setTargetTerm] = useState("");
  const [reader, setReader] = useCourseView("listReader");
  const tools =
    hasPlan &&
    !!content.study &&
    (reader ? reader === "plan" : planFirst(content.study));
  const [order = "author", setOrder] = useCourseView("listOrder");
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useCourseView("listNotes");
  const showNotes = notes ? notes === "visible" : !row;
  const study = content.study;
  const version = study?.versions[selected];
  const sections = listSections(content, selected, locale);
  const groups = filterGroups(sections, query, order);
  const terms = suggestions("term", "", locale);
  return (
    <div
      className="@container/browse min-w-0 space-y-5 lg:col-start-1 lg:row-start-1"
      data-study-reader={study ? "" : undefined}
    >
      {study && version && (
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!tools && (
              <h2
                id="versions-heading"
                className="text-section-title font-bold wrap-anywhere text-[#3d3047]"
              >
                {version.name}
              </h2>
            )}
            <Button
              type="button"
              className="min-h-11 rounded-xl"
              size="sm"
              variant="outline"
              aria-pressed={tools}
              onClick={() => setReader(tools ? "sections" : "plan")}
            >
              <Iconify
                iconify={tools ? "lucide:list" : "lucide:git-compare-arrows"}
              />
              {tools
                ? t("Sections & notes", "分区与批注")
                : row
                  ? t("Compare & save", "对比与另存")
                  : t("Plan view", "专业课单视图")}
            </Button>
          </div>
          {!tools && study.versions.length > 1 && (
            <div
              role="group"
              aria-labelledby="versions-heading"
              className="flex min-w-0 gap-2 overflow-x-auto pb-1"
            >
              {study.versions.map((v, i) => (
                <Button
                  key={i}
                  type="button"
                  size="sm"
                  variant="outline"
                  data-variant={i}
                  aria-pressed={selected === i}
                  className="min-h-11 shrink-0 rounded-lg aria-pressed:border-[#483753] aria-pressed:bg-[#483753] aria-pressed:text-white"
                  onClick={() => select(i)}
                >
                  {v.name}
                </Button>
              ))}
            </div>
          )}
          {!tools && version.note && (
            <p className="text-control wrap-anywhere whitespace-pre-wrap text-muted-foreground">
              {version.note}
            </p>
          )}
        </div>
      )}
      {tools && study ? (
        <>
          <StudyReader
            study={study}
            title={content.title}
            locale={locale}
            initialVariant={selected ? "version-" + (selected + 1) : "standard"}
            preview={!row}
            onVariant={select}
          />
          {content.groups
            .filter((g) => g.items.length)
            .map((group, groupIndex) => (
              <ReadingGroup
                key={group.id}
                group={group}
                groupIndex={groupIndex}
                row={row}
                locale={locale}
                targetTerm=""
                showNotes
              />
            ))}
        </>
      ) : (
        <>
          {row && sections.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-control @2xl/browse:grid-cols-[minmax(0,1fr)_auto_auto] @2xl/browse:gap-x-3">
              <label className="flex min-w-0 cursor-text items-center gap-2 rounded-xl border border-[#dcd6cf] bg-white px-3 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
                <Iconify
                  iconify="lucide:search"
                  size={17}
                  className="shrink-0 text-muted-foreground"
                />
                <SearchField
                  aria-label={t("Search this list", "课单内搜索")}
                  value={query}
                  onValueChange={setQuery}
                  className="min-h-11 w-full min-w-0 bg-transparent outline-none! placeholder:text-muted-foreground"
                  placeholder={t("Search list", "课单内搜索")}
                />
              </label>
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11 rounded-lg text-muted-foreground aria-pressed:bg-[#fff0cc] aria-pressed:text-[#674517]"
                aria-pressed={showNotes}
                onClick={() => setNotes(showNotes ? "hidden" : "visible")}
              >
                <Iconify iconify="lucide:pencil" />
                {showNotes
                  ? t("Hide notes", "隐藏批注")
                  : t("Show notes", "显示批注")}
              </Button>
              <div className="col-span-full flex min-w-0 flex-wrap items-center justify-between gap-x-1 @2xl/browse:col-span-1 @2xl/browse:gap-x-2">
                <ChoiceSelect
                  value={targetTerm}
                  onValueChange={setTargetTerm}
                  aria-label={t("Catalog semester", "查课学期")}
                  optionIcon={(value) => <SeasonMark term={value} size={24} />}
                  className="min-h-11! max-w-full border-transparent bg-transparent px-1! text-control hover:bg-muted"
                >
                  <option value="">{t("Original terms", "原始学期")}</option>
                  {terms.map((term) => (
                    <option key={term.value} value={semesterCode(term.value)}>
                      {term.value}
                    </option>
                  ))}
                </ChoiceSelect>
                <ChoiceSelect
                  aria-label={t("Sort courses", "课程排序")}
                  value={order}
                  onValueChange={setOrder}
                  className="min-h-11! max-w-full border-transparent bg-transparent px-1! text-control hover:bg-muted"
                >
                  <option value="author">
                    {t("Original order", "原始排序")}
                  </option>
                  <option value="rated">{t("Top rated", "评分优先")}</option>
                  <option value="code">{t("Course code", "课程代码")}</option>
                </ChoiceSelect>
              </div>
              {!!targetTerm && (
                <p className="col-span-full text-meta text-muted-foreground">
                  {t(
                    "Course links search this semester. Original sections may not be offered.",
                    "课程链接将查询所选学期。原班次当期不一定开设。",
                  )}
                </p>
              )}
            </div>
          )}
          {query.trim() && !groups.length && (
            <StateNotice>
              {t("No matching courses or notes.", "没有匹配的课程或批注。")}
            </StateNotice>
          )}
          {groups.map((group, groupIndex) => (
            <ReadingGroup
              key={group.id}
              group={group}
              groupIndex={groupIndex}
              row={row}
              locale={locale}
              targetTerm={targetTerm}
              showNotes={showNotes}
            />
          ))}
        </>
      )}
    </div>
  );
}
