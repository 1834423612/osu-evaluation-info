import { useState } from "react";
import { requestConfirmation } from "@/components/ui/confirmation";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { browserUuid } from "@/lib/uuid";
import {
  assignToTerm,
  courseKey,
  ordinaryItem,
  reorderTerm,
  semesterSections,
} from "@/lib/lists/sections";
import { Order, SectionHeader, SectionRow } from "./section-row";
import type {
  Study,
  StudyCourse,
  ListGroup,
  ListItem,
} from "@/lib/lists/model";
import type { Pathway } from "@/lib/lists/pathway-schedule";
import { text, type Locale } from "@/lib/i18n";
import { currentSemester, semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";
import { semesterCatalogCode } from "@/lib/planning/simulation";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SeasonMark } from "@/components/planning/semester-visuals";
import { StudyFinder } from "./study-finder";
import {
  StudyCourseEditor,
  TermChoice,
  studyTerms,
} from "./study-course-editor";

type Version = Study["versions"][number];
export function initialTerm(term: string) {
  const clean = term.trim().replaceAll(" ", "");
  const match = /^(20\d{2})年?(春季?|夏季?|秋季?)$/.exec(clean);
  const code = match
    ? "1" +
      match[1].slice(2) +
      { 春: 2, 夏: 4, 秋: 8 }[match[2][0] as "春" | "夏" | "秋"]
    : /^(Autumn|Spring|Summer)20\d{2}$/.test(clean)
      ? semesterCatalogCode(clean)
      : clean;
  return studyTerms.includes(code)
    ? code
    : semesterCatalogCode(currentSemester());
}

export function StudyCourses({
  version,
  locale,
  groups,
  change,
  study,
  reference,
  period,
  selected,
  activate,
  source,
}: {
  version: Version;
  locale: Locale;
  groups: ListGroup[];
  change: (patch: Partial<Version>, groups?: ListGroup[]) => void;
  study: Study;
  reference?: Pathway;
  period: string;
  selected: number;
  source: { key: number; item?: ListItem };
  activate: (term: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { courses } = version;
  const [focused, focus] = useState<number | null>(null);
  const [notice, announce] = useState("");
  const sections = semesterSections(study, selected, locale, period);
  const when = studyTerms.indexOf(period);
  const full = courses.length >= 100 || sections.length > 24;
  const groupFull = groups.reduce((n, g) => n + g.items.length, 0) >= 300;
  function move(term: string) {
    if (term === period) return;
    focus(null);
    announce("");
    activate(term);
  }
  function add(course: StudyCourse, source?: ListItem, manual = false) {
    if (full) return;
    const match =
      source && courseKey(source) === course.code ? source : undefined;
    const next = assignToTerm(course, match);
    const remaining = match
      ? groups.map((g) => ({
          ...g,
          items: g.items.filter((item) => item.id !== match.id),
        }))
      : undefined;
    change({ courses: [...courses, next] }, remaining);
    focus(manual ? courses.length : null);
    announce(
      manual
        ? ""
        : course.code +
            t(" added to ", " 已加入 ") +
            semesterLabel(periodLabel(period), locale),
    );
  }
  function toGroup(course: StudyCourse, index: number, id: string) {
    const target = groups.find((g) => g.id === id);
    if (!target || groupFull) return;
    const original = course.origin?.id;
    const nextId =
      original &&
      !groups.some(
        (g) =>
          g.id === original || g.items.some((item) => item.id === original),
      )
        ? original
        : browserUuid();
    const item = ordinaryItem(course, study.campus, nextId);
    focus(null);
    change(
      { courses: courses.filter((_, i) => i !== index) },
      groups.map((g) =>
        g === target ? { ...g, items: [...g.items, item] } : g,
      ),
    );
    requestAnimationFrame(() =>
      document.getElementById("list-note-" + item.id)?.focus(),
    );
  }
  function close() {
    focus(null);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>('[data-edit-study="' + focused + '"]')
        ?.focus({ preventScroll: true }),
    );
  }
  return (
    <>
      {sections.map(({ id, period: term, title, items }, groupIndex) => {
        const active = term === period;
        const total = +items
          .reduce((sum, c) => sum + (c.planned?.hours || 0), 0)
          .toFixed(2);
        const start = t("Add courses to ", "添加课程至 ") + title;
        return (
          <section
            key={id}
            id={id}
            data-list-section={term}
            data-active-semester={active || undefined}
            className="@container/entries min-w-0 scroll-mt-36"
            aria-label={title}
          >
            <SectionHeader index={groupIndex}>
              <span className="hidden @sm/entries:block">
                <SeasonMark term={term} size={32} />
              </span>
              {active ? (
                <div className="flex min-w-0 flex-1 items-center gap-1 py-1.5 text-[#3d3047]">
                  <Button
                    type="button"
                    size="icon-sm"
                    className="min-h-11"
                    variant="ghost"
                    aria-label={t("Previous semester", "上一学期")}
                    disabled={when <= 0}
                    onClick={() => move(studyTerms[when - 1])}
                  >
                    <Iconify iconify="lucide:chevron-left" />
                  </Button>
                  <div className="min-w-0 flex-1 @sm/entries:max-w-56">
                    <TermChoice
                      value={period}
                      label={t("Editing term", "编排学期")}
                      locale={locale}
                      onChange={move}
                    />
                  </div>
                  <Button
                    type="button"
                    size="icon-sm"
                    className="min-h-11"
                    variant="ghost"
                    aria-label={t("Next semester", "下一学期")}
                    disabled={when >= studyTerms.length - 1}
                    onClick={() => move(studyTerms[when + 1])}
                  >
                    <Iconify iconify="lucide:chevron-right" />
                  </Button>
                </div>
              ) : (
                <h3 className="min-w-0 flex-1 px-1 text-card-title font-semibold text-[#3d3047] @lg/entries:text-course-title">
                  {title}
                </h3>
              )}
              <span
                className="mr-2 hidden shrink-0 text-meta text-muted-foreground tabular-nums @sm/entries:block"
                data-study-hours={active ? term : undefined}
              >
                {total} {t("credits", "学分")}
              </span>
            </SectionHeader>
            {active && (
              <div className="min-w-0 pt-3">
                <div className="mb-2 flex items-center justify-between px-1 text-meta text-muted-foreground tabular-nums @sm/entries:hidden">
                  <span>
                    {items.length}{" "}
                    {t(items.length === 1 ? "course" : "courses", "门课")}
                  </span>
                  <span>
                    {total} {t("credits", "学分")}
                  </span>
                </div>
                {full ? (
                  <p role="status">
                    {t(
                      "This version is full. Remove a course or use an existing term.",
                      "这个版本已达上限，请移除课程或使用已有学期。",
                    )}
                  </p>
                ) : (
                  <StudyFinder
                    key={period + study.campus + source.key}
                    initialSource={groups
                      .flatMap((g) => g.items)
                      .find((item) => item.id === source.item?.id)}
                    period={period}
                    locale={locale}
                    study={study}
                    version={version}
                    groups={groups}
                    reference={reference}
                    add={add}
                    manual={(code, title, source) =>
                      add(
                        {
                          code,
                          title,
                          period,
                          hours: 0,
                          areas: [],
                          requirement: "",
                          next: [],
                          options: [],
                          review: true,
                        },
                        source,
                        true,
                      )
                    }
                  />
                )}
                <span className="sr-only" role="status">
                  {notice}
                </span>
              </div>
            )}
            <ol className="divide-y divide-[#e5dfd8] @lg/entries:px-1">
              {items.map((item, position) => {
                const i = item.courseIndex;
                const course = item.planned;
                const expanded = focused === i;
                const code = course.code.startsWith("@")
                  ? t("Reserved", "预留")
                  : course.code || t("New course", "新课程");
                return (
                  <SectionRow
                    key={item.id}
                    item={item}
                    index={position}
                    locale={locale}
                    showAnnotation={
                      !study.program || expanded || !!item.note || !!item.score
                    }
                    change={(patch) =>
                      change({
                        courses: courses.map((c, j) =>
                          i === j ? { ...c, ...patch } : c,
                        ),
                      })
                    }
                    editor={
                      expanded && (
                        <StudyCourseEditor
                          course={course}
                          index={i}
                          locale={locale}
                          version={version}
                          change={change}
                          close={close}
                          move={move}
                        />
                      )
                    }
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11 min-w-11 px-1! text-primary"
                      data-edit-study={i}
                      aria-expanded={expanded}
                      aria-label={t("Edit ", "编辑 ") + code}
                      onClick={() => focus(expanded ? null : i)}
                    >
                      <Iconify iconify="lucide:pencil" size={15} />
                      <span className="max-[360px]:sr-only">
                        {t("Edit", "编辑")}
                      </span>
                    </Button>
                    {!!groups.length &&
                      !item.transfer &&
                      !course.code.startsWith("@") &&
                      course.code.includes(" ") &&
                      course.title && (
                        <ChoiceSelect
                          className="min-h-11! max-w-full border-transparent bg-transparent px-1! text-meta text-primary hover:bg-accent"
                          disabled={groupFull}
                          value=""
                          onValueChange={(id) => toGroup(course, i, id)}
                          aria-label={t(
                            "Move " + code + " to group",
                            "移动 " + code + " 至分区",
                          )}
                        >
                          <option disabled value="">
                            {t("Move to…", "移至分区…")}
                          </option>
                          {groups.map((g, n) => (
                            <option key={g.id} value={g.id}>
                              {n + sections.length + 1} ·{" "}
                              {g.title || t("Untitled", "未命名")}
                            </option>
                          ))}
                        </ChoiceSelect>
                      )}
                    <Order
                      locale={locale}
                      index={position}
                      count={items.length}
                      name={code}
                      move={(direction) => {
                        focus(null);
                        change({ courses: reorderTerm(courses, i, direction) });
                      }}
                      remove={async () => {
                        if (
                          !(await requestConfirmation(
                            t(
                              "Remove this course from the semester?",
                              "从本学期移除这门课？",
                            ),
                          ))
                        )
                          return;
                        focus(null);
                        change({
                          courses: courses.filter((_, j) => i !== j),
                          ...(item.transfer && { transfer: undefined }),
                        });
                      }}
                    />
                  </SectionRow>
                );
              })}
            </ol>
            {!active && (
              <div className="border-b border-dashed border-zinc-300 py-2">
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={start}
                  className="min-h-11 pl-0! text-primary"
                  onClick={() => move(term)}
                >
                  <span className="grid size-7 place-items-center rounded-full bg-[#fbe2e3]">
                    <Iconify iconify="lucide:plus" />
                  </span>
                  {t("Add courses", "添加课程")}
                </Button>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
