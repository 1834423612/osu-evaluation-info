import { useEffect, useRef, useState } from "react";
import type { Study, StudyCourse, ListGroup } from "@/lib/lists/model";
import type { Pathway } from "@/lib/lists/pathway-schedule";
import { text, type Locale } from "@/lib/i18n";
import { currentSemester, semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";
import { semesterCatalogCode } from "@/lib/planning/simulation";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import {
  SeasonMark,
  SubjectMark,
} from "@/components/planning/semester-visuals";
import { StudyFinder } from "./study-finder";
import {
  StudyCourseEditor,
  TermChoice,
  studyTerms,
} from "./study-course-editor";

type Version = Study["versions"][number];
function initialTerm(term: string) {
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
  term,
}: {
  version: Version;
  locale: Locale;
  groups: ListGroup[];
  change: (patch: Partial<Version>) => void;
  study: Study;
  reference?: Pathway;
  term: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { courses } = version;
  const [focused, focus] = useState<number | null>(null);
  const [period, select] = useState(
    () => courses[0]?.period ?? initialTerm(term),
  );
  const [notice, announce] = useState("");
  const section = useRef<HTMLDivElement>(null);
  const rows = courses
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.period === period);
  const periods = [...new Set(courses.map((c) => c.period))].sort();
  const activeTerm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = activeTerm.current;
    const lane = node?.parentElement;
    if (!node || !lane) return;
    const term = node.getBoundingClientRect();
    const viewport = lane.getBoundingClientRect();
    // Keep the selected semester in view without scrolling the entire editor.
    if (term.left < viewport.left) lane.scrollLeft += term.left - viewport.left;
    else if (term.right > viewport.right)
      lane.scrollLeft += term.right - viewport.right;
  }, [period, periods.length]);
  const label = (code: string) => semesterLabel(periodLabel(code), locale);
  const hours = (value: string) =>
    +courses
      .filter((c) => c.period === value)
      .reduce((sum, c) => sum + (Number.isFinite(c.hours) ? c.hours : 0), 0)
      .toFixed(2);
  const when = studyTerms.indexOf(period);
  const full = courses.length >= 100 || (!rows.length && periods.length >= 24);
  function move(to: string) {
    focus(null);
    announce("");
    select(to);
  }
  function add(course: StudyCourse, manual = false) {
    if (full) return;
    change({ courses: [...courses, course] });
    focus(manual ? courses.length : null);
    announce(
      manual ? "" : course.code + t(" added to ", " 已加入 ") + label(period),
    );
  }
  function close() {
    const row = focused;
    focus(null);
    requestAnimationFrame(() => {
      const root = section.current;
      (
        root?.querySelector<HTMLButtonElement>(
          '[data-edit-study="' + row + '"]',
        ) ?? root?.querySelector<HTMLInputElement>('input[type="search"]')
      )?.focus({ preventScroll: true });
    });
  }
  return (
    <div
      ref={section}
      className="grid min-w-0 grid-cols-1 gap-3"
      data-study-schedule=""
    >
      {periods.length > 0 && (
        <div
          className="flex min-w-0 gap-2 overflow-x-auto pb-1"
          role="group"
          aria-label={t("Scheduled terms", "已有学期")}
        >
          {periods.map((k) => (
            <button
              type="button"
              key={k}
              ref={period === k ? activeTerm : undefined}
              aria-pressed={period === k}
              onClick={() => move(k)}
              className="flex min-h-14 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-left text-meta hover:border-teal-500 aria-pressed:border-teal-700 aria-pressed:bg-teal-50 aria-pressed:text-teal-950 max-[360px]:gap-1.5 max-[360px]:px-1.5"
            >
              <SeasonMark term={k} size={30} />
              <span className="grid font-medium">
                {label(k)}
                <span className="font-normal text-slate-600 tabular-nums">
                  {hours(k)} {t("credits", "学分")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-2.5 sm:p-4">
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-1">
            <Button
              type="button"
              size="icon-sm"
              className="min-h-10"
              variant="ghost"
              aria-label={t("Previous semester", "上一学期")}
              disabled={when <= 0}
              onClick={() => move(studyTerms[when - 1])}
            >
              <Iconify iconify="lucide:chevron-left" />
            </Button>
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <span className="hidden sm:inline-flex">
                <SeasonMark term={period} size={36} />
              </span>
              <TermChoice
                value={period}
                label={t("Editing term", "编排学期")}
                locale={locale}
                onChange={move}
              />
            </span>
            <Button
              type="button"
              size="icon-sm"
              className="min-h-10"
              variant="ghost"
              aria-label={t("Next semester", "下一学期")}
              disabled={when >= studyTerms.length - 1}
              onClick={() => move(studyTerms[when + 1])}
            >
              <Iconify iconify="lucide:chevron-right" />
            </Button>
          </div>
          <p className="flex min-w-0 items-center justify-between gap-3 px-1 text-meta text-muted-foreground tabular-nums">
            <span>
              {rows.length}{" "}
              {t(rows.length === 1 ? "course" : "courses", "门课")}
            </span>
            <strong
              className="text-control text-teal-900"
              data-study-hours={period}
            >
              {hours(period)} {t("credits", "学分")}
            </strong>
          </p>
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
            key={period + study.campus}
            period={period}
            locale={locale}
            study={study}
            version={version}
            groups={groups}
            reference={reference}
            add={add}
            manual={(code, title) =>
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
                true,
              )
            }
          />
        )}
        <span className="sr-only" role="status">
          {notice}
        </span>
        {!!rows.length && (
          <ul className="min-w-0 divide-y divide-slate-100 border-t border-slate-100">
            {rows.map(({ c, i }) => (
              <li key={i} className="grid min-w-0 grid-cols-1">
                <button
                  type="button"
                  data-edit-study={i}
                  aria-expanded={focused === i}
                  onClick={() => focus(focused === i ? null : i)}
                  className="group/row flex min-w-0 items-center gap-2 rounded-lg px-1 py-3 text-left hover:bg-slate-50 aria-expanded:bg-teal-50"
                >
                  <span className="hidden sm:inline-flex">
                    <SubjectMark subject={c.code.split(" ")[0]} size={32} />
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <strong className="text-control font-semibold text-slate-900">
                        {c.code.startsWith("@")
                          ? t("Reserved", "预留")
                          : c.code || t("New course", "新课程")}
                      </strong>
                      {c.areas.length > 0 && (
                        <span className="text-meta font-medium text-teal-800">
                          {c.areas.join(" / ")}
                        </span>
                      )}
                      {c.review && (
                        <span className="text-meta text-amber-800">
                          {t("Needs review", "待复核")}
                        </span>
                      )}
                    </span>
                    <span className="text-meta leading-snug wrap-anywhere text-slate-600">
                      {c.title}
                    </span>
                  </span>
                  <span className="text-control font-semibold text-slate-800 tabular-nums">
                    {Number.isFinite(c.hours) ? c.hours : "—"}
                  </span>
                  <Iconify
                    iconify="lucide:pencil"
                    size={14}
                    className="shrink-0 text-slate-500 group-hover/row:text-teal-800"
                  />
                </button>
                {focused === i && (
                  <StudyCourseEditor
                    course={c}
                    index={i}
                    locale={locale}
                    version={version}
                    change={change}
                    close={close}
                    move={move}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
