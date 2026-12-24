"use client";
import { useId, useMemo } from "react";
import { PlanningEvidence } from "./planning-evidence";
import { SeasonMark, SubjectMark } from "./semester-visuals";
import { StudyImpact } from "./study-impact";
import { StudyTiming } from "./study-timing";
import { publicUrl } from "@/lib/planning/curriculum";
import { StudyOverview } from "./study-overview";
import { DegreeChecklist, areas } from "./degree-checklist";
import { CampusReview } from "./campus-review";
import { studyRelevance } from "@/lib/planning/study-relevance";
import { regionalCompletion } from "@/lib/planning/regional-programs";
import { campusFeasibility } from "@/lib/planning/campus-feasibility";
import { academicRows } from "@/lib/planning/academic-evidence";
import { academicCampus } from "@/lib/planning/schedule";
import { homeFor } from "@/lib/planning/study-campus";
import { text, type Locale, localizedCampus } from "@/lib/i18n";
import { Iconify } from "@/components/ui/icons";
import { semesterLabel } from "@/lib/planning/workspace";
import {
  periodLabel,
  readyProposal,
  type StudyPlan,
  type StudyInput,
  type StudyIssue,
} from "@/lib/planning/reference-solver";

import { fieldHandbook } from "@/lib/planning/degree-practicum";
function issueText(issue: StudyIssue, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (issue.distribution) {
    const { actual, target, comparison, metric, selector } = issue.distribution;
    const op =
      comparison === "at_most"
        ? t("at most", "最多")
        : comparison === "exactly"
          ? t("exactly", "恰好")
          : t("at least", "至少");
    const unit =
      metric === "credits" ? t("credits", "学分") : t("courses", "门课");
    return [
      selector,
      t(
        `Planned ${actual} · ${op} ${target} ${unit}`,
        `预计 ${actual} ${unit} · ${op} ${target} ${unit}`,
      ),
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return {
    practicum: t(
      "Confirm the field assignment and hours with the college",
      "请向学院确认实习安排与注册学分",
    ),
    distribution: t("Check course distribution", "请核对课程分类要求"),
    condition: t("Conditions to verify", "需复核适用条件"),
    check: t("Additional check", "附加核查"),
    unavailable: t(
      "Not enough eligible choices in this catalog and time range",
      "当前目录及时间范围内可用选项不足",
    ),
    manual: t("Requires individual review", "需人工确认"),
    duplicate: t("Overlapping choice or exclusion", "选项重复或互斥"),
    capacity: t(
      "No feasible term found within these limits",
      "在现有条件下未找到可行学期",
    ),
    prior: t("Review prerequisite alternatives", "请复核先修选项"),
    standing: t("Credits required before this course", "修读前需累计学分"),
    unknown_load: t(
      "Existing credits unknown. This term stays unchanged.",
      "已有课程学分不明，保留该学期原状",
    ),
    locked: t(
      "Existing plan or registration, completion unconfirmed",
      "已安排或注册，尚未确认完成",
    ),
    campus: t("Check campus availability", "请核对校区"),
    alternative: t(
      "Unselected alternative. Choose it in the group or remove it before adding here.",
      "备选组内尚未选用。请先在组内选定，或从组内移出后再排课。",
    ),
    load_conflict: t(
      "Credits or level differ from the catalog. Check the semester before adding courses.",
      "学分或学段与目录不一致，请核对后再向该学期添加课程。",
    ),
    outside: t(
      "Outside this preview. Include the term to check this planned course.",
      "本次未包含该学期。请扩大范围或纳入暑期后再核对这门计划课。",
    ),
    optional: t("Conditional group", "按条件适用"),
    limit: t(
      "Too many combinations. Check this group separately.",
      "组合过多，请单独核对这组要求。",
    ),
  }[issue.kind];
}

function Issues({
  items,
  locale,
  open = false,
  heading,
}: {
  items: StudyIssue[];
  locale: Locale;
  open?: boolean;
  heading: string;
}) {
  if (!items.length) return null;
  const list = (
    <ul
      className={
        open
          ? "grid max-h-80 divide-y divide-slate-200 overflow-auto text-control"
          : "grid divide-y divide-slate-200 text-control"
      }
    >
      {items.map((i, k) => (
        <li key={k} className="grid gap-0.5 py-2 wrap-anywhere">
          <strong className="font-medium">{i.title}</strong>
          <span className="text-meta text-muted-foreground">
            {issueText(i, locale)}
            {!!i.options?.length && (
              <span className="block">
                {text(locale, "Other options to check", "待查备选课")} ·{" "}
                {i.options.join(", ")}
              </span>
            )}
            {!!i.distribution?.codes.length && (
              <span className="block">
                {text(locale, "Counts here", "计入此项")} ·{" "}
                {i.distribution.codes.join(", ")}
              </span>
            )}
            {i.detail &&
              " · " +
                (i.detail === "columbus-visit"
                  ? text(
                      locale,
                      "Check 30 eligible credits before this term and keep Columbus below half the term load, or move this draft to a later term.",
                      "请核对此前能否累计 30 个符合条件的学分，且主校学分少于本学期的一半。也可以延后这门草稿课。",
                    )
                  : i.detail === "catalog-match"
                    ? text(
                        locale,
                        "Suggested from the published catalog",
                        "从已发布目录中推测的选项",
                      )
                    : i.detail)}
          </span>
        </li>
      ))}
    </ul>
  );
  return open ? (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white px-3">
      <h4 className="py-3 text-control font-medium">
        {heading} · {items.length}
      </h4>
      {list}
    </section>
  ) : (
    <PlanningEvidence
      title={heading}
      description={text(
        locale,
        "Review these items before saving.",
        "保存前请核对这些项目。",
      )}
      summary={items.length}
    >
      {list}
    </PlanningEvidence>
  );
}

export function StudyPreview({
  preview,
  input,
  locale,
  active,
  onUncap,
}: {
  active: boolean;
  onUncap: (next: StudyPlan, input: StudyInput) => void;
  preview: StudyPlan;
  input: StudyInput;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (code: string) => semesterLabel(periodLabel(code), locale);
  const { tree, catalog, options } = input;
  const id = useId();
  const jump = (section: string) => {
    const el = document.getElementById(id + section);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "start" });
  };
  const affinity = studyRelevance(tree.program, options.degree);
  const nodes = new Map(tree.nodes.map((n) => [n.path, n]));
  const courses = useMemo(
    () =>
      new Map(
        [catalog, ...(input.catalogs ?? [])].flatMap((batch) =>
          batch.offerings.map(
            (o) => [[o.code, o.term, o.campus].join("|"), o] as const,
          ),
        ),
      ),
    [catalog, input.catalogs],
  );
  const recorded = useMemo(
    () =>
      academicRows(input.plan, undefined, "workload").filter(
        (r) => !["withdrawn", "failed", "dropped"].includes(r.course.status),
      ),
    [input.plan],
  );
  const count = preview.picks.filter(readyProposal).length;
  const demands = {
    coding: t("Coding", "编程"),
    quantitative: t("Math & data", "数学与数据"),
    lab: t("Lab", "实验"),
    laboratory: t("Lab or fieldwork", "实验与实践"),
    reading: t("Reading", "阅读"),
    writing: t("Writing", "写作"),
    studio: t("Studio", "创作与设计"),
    named: t("Your course list", "手动指定"),
    related: t("Builds on a challenging course", "延续较吃力课程的内容"),
  };
  const location = regionalCompletion(tree.program, catalog.campus);
  const showCampuses =
    catalog.campus !== "COL" ||
    Object.values(options.campuses ?? {}).some(
      (site) => site !== catalog.campus,
    ) ||
    !!options.regional?.length ||
    (location.state !== "listed" && location.state !== "unknown") ||
    preview.gaps.some((g) => g.kind === "campus");
  const audit = useMemo(
    () => (showCampuses ? campusFeasibility(input, preview) : null),
    [input, preview, showCampuses],
  );
  const move = audit?.transition;
  const changes = audit?.phases.filter(
    (phase, i, all) => phase.home !== (all[i - 1]?.home ?? catalog.campus),
  );
  const beforeMove = move
    ? Number((move.earned + move.projected).toFixed(6))
    : 0;
  const checkMove =
    !!move?.term &&
    tree.program.career === "UGRD" &&
    !(options.degree ?? options.campusPlan)?.campusApproved;
  const reason = (path: string) => {
    const [, group, ...tail] = path.split("/");
    if (group === "elective")
      return t("Free elective toward your credit target", "补充学分的选修建议");
    if (group === "prepare")
      return t("Preparation for ", "为后续课程作准备 · ") + tail.join("/");
    return areas[group] ? t(...areas[group]) : nodes.get(path)?.title;
  };
  const limits = preview.picks.filter((p) => p.review.length > 0);
  const campus = localizedCampus(catalog.campus.toLowerCase(), locale);
  const credits = (n: number) => Number(n.toFixed(3));
  const creditLabel = (n: number) =>
    credits(n) + t(credits(n) === 1 ? " credit" : " credits", " 学分");
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted-foreground">
        <span className="font-medium text-foreground">
          {(options.degree || options.campusPlan) && (
            <>
              {t("Entered ", "入学 ")}
              {term((options.degree ?? options.campusPlan)!.entry)} ·{" "}
            </>
          )}
          {campus}
          {changes?.map(({ home, terms }) => (
            <span key={terms[0]}>
              {" "}
              → {localizedCampus(home, locale)} ({term(terms[0])})
            </span>
          ))}
        </span>
        <span>
          {t("Audit version ", "审核版本 ")}
          {tree.version.label}
        </span>
        <span>
          {t("Catalog published ", "目录发布于 ")}
          {catalog.publishedAt?.slice(0, 10)}
        </span>
        {tree.program.career === "UGRD" && (
          <a
            className="text-[#155e55] underline underline-offset-2"
            target="_blank"
            rel="noreferrer"
            href="https://registrar.osu.edu/policies-information/university-policy/buckeyes-guide-to-academic-policies/"
          >
            {t("Starting credits ", "起始学分 ")}
            {preview.priorCredits} · {t("Standing rules", "年级规则")} ↗
          </a>
        )}
      </div>
      {checkMove && (
        <div
          data-transfer-note=""
          className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md border-s-2 border-amber-600 bg-amber-50 px-3 py-2 text-control leading-relaxed text-amber-950"
        >
          <div className="min-w-0 flex-1 basis-56">
            <strong>
              {t("Before the move", "转校前")} · {beforeMove} / 30{" "}
              {t("estimated credits", "预估学分")}
            </strong>{" "}
            {beforeMove < 30
              ? move.pendingHours > 0
                ? t(
                    "If the " +
                      move.pending.length +
                      " courses with unconfirmed origin count, the estimate is " +
                      credits(beforeMove + move.pendingHours) +
                      ". Verify them with your advisor.",
                    "另有 " +
                      move.pending.length +
                      " 门课来源待核，若修完且可计入，预计共 " +
                      credits(beforeMove + move.pendingHours) +
                      " 学分。请与顾问核对。",
                  )
                : t(
                    "Check prior credit or move later. This plan is " +
                      credits(30 - beforeMove) +
                      " credits short.",
                    "按当前记录还差 " +
                      credits(30 - beforeMove) +
                      " 学分，请核对既往学分或推迟转校。",
                  )
              : t(
                  "Check eligible credits, GPA and approval.",
                  "还需确认可计学分、GPA 和转校审批。",
                )}{" "}
            {t(
              "Columbus suggestions stay in draft.",
              "哥伦布校区的建议暂存为草稿。",
            )}
          </div>
          <button
            type="button"
            aria-controls={id + "campus"}
            onClick={() => jump("campus")}
            className="min-h-10 cursor-pointer font-medium text-[#155e55] underline underline-offset-2"
          >
            {t("Check eligibility", "查看转校条件")}
          </button>
        </div>
      )}
      <StudyOverview input={input} preview={preview} locale={locale} />
      <div className="grid gap-2 text-control" role="status">
        <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
          <span>
            <strong className="text-[#195c4c]">{count}</strong>{" "}
            {t("ready to add", "门可直接加入")}
          </span>
          <span>
            <strong>{preview.picks.length - count}</strong>{" "}
            {options.degree || options.campusPlan
              ? t("draft only", "门仅可另存为待核草稿")
              : t("forecast only", "门仅作预测参考")}
          </span>
          <span>
            <strong>{preview.matched.length}</strong>{" "}
            {t("already on record", "门在方案中")}
          </span>
        </div>
        <span className="text-meta leading-relaxed text-muted-foreground">
          {options.degree
            ? t(
                "Assumes one major. Check class times, grades, residency and permissions separately.",
                "按单个专业计算。班次时间、成绩、校内修读要求和选课许可需另行核对。",
              )
            : t(
                "Covers this program only. University requirements need a separate check.",
                "仅覆盖所选项目。全校要求需另行核对。",
              )}
          {preview.limited &&
            t(
              " Search was bounded. A better combination may exist.",
              " 搜索量有上限，可能存在更合适的组合。",
            )}
        </span>
      </div>
      {(showCampuses || !!preview.degree?.length) && (
        <nav
          aria-label={t("Preview sections", "预览内容")}
          className="flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-border py-1 text-control"
        >
          {[
            ...(preview.terms.length
              ? [
                  [
                    "terms",
                    t("Schedule", "学期课表") + " · " + preview.terms.length,
                    "lucide:calendar-days",
                  ],
                ]
              : []),
            ...(showCampuses
              ? [["campus", t("Campus review", "校区检查"), "lucide:map-pin"]]
              : []),
            ...(preview.degree?.length
              ? [
                  [
                    "degree",
                    t("Degree checklist", "毕业要求清单"),
                    "lucide:list-checks",
                  ],
                ]
              : []),
          ].map(([key, label, icon]) => (
            <button
              type="button"
              key={key}
              aria-controls={id + key}
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 font-medium text-[#195c4c] hover:bg-[#e4f3ed] focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => jump(key)}
            >
              <Iconify iconify={icon} size={16} />
              {label}
            </button>
          ))}
        </nav>
      )}
      {preview.sequence && (
        <section
          className="grid min-w-0 gap-2 text-control wrap-anywhere"
          data-study-sequence=""
        >
          <p role="status" className="text-muted-foreground">
            {preview.sequence.status === "review"
              ? t(
                  "Some sequence evidence is missing or conflicting. Those choices keep their original order.",
                  "部分顺序依据缺失或存在冲突，相关课程保留原顺序。",
                )
              : preview.sequence.changes.length
                ? t(
                    "Reviewed examples broke a timing tie without changing the course load.",
                    "已参考审核过的样例调整同等负担课程的先后顺序。",
                  )
                : t(
                    "Reviewed examples did not change the order.",
                    "审核过的样例没有改变课程顺序。",
                  )}
          </p>
          {preview.sequence.changes.map((change) => (
            <div
              key={change.claim}
              className="grid gap-1 border-l-2 border-border pl-3"
            >
              <span>
                {change.course} · {term(change.previous[0])} →{" "}
                {term(change.current[0])}
              </span>
              <span>
                {change.before} · {term(change.previous[1])} →{" "}
                {term(change.current[1])}
              </span>
              {publicUrl.safeParse(change.source).success && (
                <a
                  href={change.source}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  {t("Example sequence", "顺序样例")} ↗
                </a>
              )}
              <span className="text-meta text-muted-foreground">
                {tree.edition} · {catalog.publication} ·{" "}
                {preview.sequence?.release}
              </span>
            </div>
          ))}
        </section>
      )}
      <StudyTiming
        key={preview.key + "-timing"}
        {...{ input, preview, locale, active }}
      />
      <StudyImpact
        key={preview.key}
        {...{ input, preview, locale, jump, active, onUncap }}
      />
      {audit && (
        <div
          id={id + "campus"}
          tabIndex={-1}
          className="min-w-0 scroll-mt-[calc(var(--app-header-height)+6rem)] focus-visible:outline-2 focus-visible:outline-ring"
        >
          <CampusReview input={input} review={audit} locale={locale} />
        </div>
      )}
      {!!preview.degree?.length && (
        <div
          id={id + "degree"}
          tabIndex={-1}
          className="min-w-0 scroll-mt-[calc(var(--app-header-height)+6rem)] rounded-lg border border-border bg-card p-3 focus-visible:outline-2 focus-visible:outline-ring @min-[600px]/ref:p-4"
        >
          <DegreeChecklist rows={preview.degree} locale={locale} />
        </div>
      )}
      <Issues
        items={preview.gaps}
        locale={locale}
        heading={t("Unplaced or unresolved", "未排入或待解决")}
        open
      />
      <Issues
        items={preview.checks}
        locale={locale}
        heading={t("Conditions and existing plans", "规则条件及已有安排")}
      />
      {!!limits.length && (
        <PlanningEvidence
          title={t("Course conditions to review", "需核对课程条件")}
          description={t(
            "Check the catalog and program requirements before enrolling.",
            "选课前请核对课程目录与专业要求。",
          )}
          summary={limits.length}
        >
          <ul className="grid divide-y divide-slate-200">
            {limits.map((p) => (
              <li className="grid gap-1 py-2 wrap-anywhere" key={p.code}>
                <strong className="font-semibold">{p.code}</strong>
                {p.review.map((s, i) => (
                  <span className="text-meta text-muted-foreground" key={i}>
                    {s}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </PlanningEvidence>
      )}
      {preview.terms.length > 0 && (
        <div
          id={id + "terms"}
          tabIndex={-1}
          className="scroll-mt-[calc(var(--app-header-height)+6rem)] overflow-hidden rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-ring"
        >
          <div className="flex flex-wrap justify-between gap-1 bg-[#eaf3f0] px-3 py-2 text-meta font-medium text-[#245747]">
            <span>
              {t("Term load", "学期负荷")} · {t("Cap ", "上限 ")}
              {options.limit}
            </span>
            <span>{t("Includes existing work", "含已安排课程")}</span>
          </div>
          <div className="grid min-w-0 gap-2 border-b border-border px-3 py-3">
            <div
              role="group"
              data-floating-obstacle
              aria-label={t("Jump to a semester", "跳转到学期")}
              className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,3.375rem),1fr))] gap-1 pb-1"
            >
              {preview.terms.map((row) => {
                const workload = row.load + (row.reservedHours ?? 0);
                const known = Math.max(
                  0,
                  Math.min(100, (row.knownCredits / options.limit) * 100),
                );
                const extra = Math.max(
                  0,
                  Math.min(
                    100 - known,
                    ((workload - row.knownCredits) / options.limit) * 100,
                  ),
                );
                const name = term(row.term);
                const value = row.blocked
                  ? t("Kept unchanged", "保持原状")
                  : credits(workload);
                const label = [
                  name,
                  t("Known credits", "已知学分") +
                    " " +
                    credits(row.knownCredits),
                  extra > 0
                    ? t("Including forecast", "含预测负荷") + " " + value
                    : null,
                  row.heavy > 0
                    ? t("Demanding", "吃力课程") + " " + row.heavy
                    : null,
                  row.blocked ? value : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const season =
                  row.term[3] === "2"
                    ? t("SP", "春")
                    : row.term[3] === "4"
                      ? t("SU", "夏")
                      : t("AU", "秋");
                return (
                  <button
                    type="button"
                    key={row.term}
                    aria-controls={id + row.term}
                    title={label}
                    aria-label={label}
                    onClick={() => jump(row.term)}
                    className="group grid min-w-0 cursor-pointer justify-items-center gap-1 rounded-md p-1 text-center text-meta tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <span
                      className={
                        workload > options.limit
                          ? "font-semibold text-destructive"
                          : "font-medium"
                      }
                    >
                      {row.blocked ? "—" : value}
                    </span>
                    <span
                      aria-hidden="true"
                      className="flex h-14 w-6 flex-col-reverse overflow-hidden rounded-sm bg-muted group-hover:ring-1 group-hover:ring-foreground"
                    >
                      <span
                        className="w-full bg-[#397a69]"
                        style={{ height: known + "%" }}
                      />
                      <span
                        className="w-full bg-[#c18c44]"
                        style={{ height: extra + "%" }}
                      />
                    </span>
                    <span className="whitespace-nowrap text-muted-foreground">
                      {locale === "en"
                        ? season + " " + row.term.slice(1, 3)
                        : row.term.slice(1, 3) + " " + season}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-[#397a69]" />
                {t("Known credits", "已知学分")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-[#c18c44]" />
                {t("Forecast load only", "仅预测负荷")}
              </span>
              <span className="ml-auto">
                {t("Select a term for details", "选择学期查看明细")}
              </span>
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-1 items-start gap-3 bg-slate-50 p-2 @min-[790px]/ref:grid-cols-2 @min-[790px]/ref:[&>section:last-child:nth-child(odd)]:col-span-2">
            {preview.terms.map((row) => {
              const workload = row.load + (row.reservedHours ?? 0);
              const items = preview.picks.filter((p) => p.term === row.term);
              const home = homeFor(input, row.term);
              const fixed = recorded.filter(
                (r) => r.term === periodLabel(row.term),
              );
              const estimated = !catalog.terms.includes(row.term);
              const known = Math.max(
                0,
                Math.min(100, (row.knownCredits / options.limit) * 100),
              );
              const extra = Math.max(
                0,
                Math.min(
                  100 - known,
                  ((workload - row.knownCredits) / options.limit) * 100,
                ),
              );
              return (
                <section
                  key={row.term}
                  id={id + row.term}
                  tabIndex={-1}
                  className="@container/term grid min-w-0 scroll-mt-[calc(var(--app-header-height)+6rem)] content-start gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-3 shadow-xs focus:outline-2 focus:-outline-offset-2 focus:outline-ring"
                  aria-label={term(row.term)}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h4 className="mr-auto flex flex-wrap items-center gap-2 text-card-title font-semibold text-slate-900">
                      <SeasonMark term={row.term} />
                      {term(row.term)}
                      <span className="text-meta font-normal text-muted-foreground">
                        {localizedCampus(home, locale)}
                      </span>
                      {estimated && (
                        <span className="text-meta font-normal text-amber-800">
                          {t("Unpublished", "未发布")}
                        </span>
                      )}
                    </h4>
                    {row.heavy > 0 && (
                      <span className="text-meta text-[#774912]">
                        {t("Demanding ", "吃力课程 ")}
                        {row.heavy}
                      </span>
                    )}
                    <span
                      data-floating-obstacle
                      className="text-meta font-medium tabular-nums"
                    >
                      {row.blocked
                        ? t("Kept unchanged", "保持原状")
                        : workload > row.knownCredits ||
                            (estimated && items.length)
                          ? t("Est. load ", "预估负荷 ") + credits(workload)
                          : creditLabel(row.knownCredits)}
                    </span>
                  </div>
                  <div
                    className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full bg-[#428575]"
                      style={{ width: known + "%" }}
                    />
                    <div
                      className="h-full bg-[#ce9f60]"
                      style={{ width: extra + "%" }}
                    />
                  </div>
                  {row.practicum && (
                    <p className="m-0 border-s-2 border-amber-600 bg-amber-50 px-2 py-1.5 text-meta leading-relaxed text-amber-950">
                      <strong>{row.practicum.code}</strong>
                      {" · "}
                      {t(
                        "Reserve " +
                          row.reservedHours +
                          " hours alongside " +
                          row.practicum.seminar +
                          ". Confirm the placement before adding it. ",
                        "与 " +
                          row.practicum.seminar +
                          " 同修，已预留 " +
                          row.reservedHours +
                          " 学分的负荷。确认实习后再添加。",
                      )}
                      <a
                        className="font-medium underline underline-offset-2"
                        href={fieldHandbook}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("Field handbook", "实习手册")}
                      </a>
                    </p>
                  )}
                  {!!fixed.length && (
                    <div className="grid min-w-0 gap-1 rounded-md bg-[var(--subtle-surface)] px-2 py-1.5 text-meta">
                      <span className="font-medium">
                        {t("Already scheduled", "已有安排")} ·{" "}
                        {row.locked > 0
                          ? creditLabel(row.locked)
                          : t("Check hours", "核对学分")}
                      </span>
                      <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-muted-foreground">
                        {fixed.map(({ course, term: placed, semester }, i) => {
                          const location = academicCampus(
                            input.plan,
                            course,
                            placed,
                            semester,
                          );
                          return (
                            <li key={i} className="wrap-anywhere">
                              {course.subject && course.number
                                ? course.subject + " " + course.number
                                : course.title}
                              {location !== home && (
                                <span className="font-medium text-primary">
                                  {t(" · Cross-campus · ", " · 跨校修读 · ") +
                                    localizedCampus(location, locale) +
                                    " (" +
                                    location +
                                    ")"}
                                </span>
                              )}
                              {course.userStatus === "registered"
                                ? t(" · Registered", " · 已注册")
                                : course.status === "completed"
                                  ? t(" · Completed", " · 已修")
                                  : course.status === "in-progress"
                                    ? t(" · In progress", " · 在修")
                                    : t(" · Draft", " · 计划")}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  <div className="grid min-w-0 items-start gap-x-4 @min-[760px]/term:grid-cols-2">
                    {items.map((p) => {
                      const at = p.campus ?? home;
                      const course = courses.get(
                        [p.code, p.observedTerm, at].join("|"),
                      );
                      const node = nodes.get(p.path);
                      const subjectMatch = affinity.interest(p.code);
                      const topic =
                        p.path.startsWith("degree/") &&
                        !p.path.startsWith("degree/prepare/") &&
                        affinity.topic(course?.title ?? "");
                      return (
                        <PlanningEvidence
                          key={p.code}
                          title={
                            p.code + " · " + t("Course conditions", "课程条件")
                          }
                          description={[
                            term(row.term),
                            localizedCampus(at, locale),
                            course?.title,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          trigger={
                            <button
                              type="button"
                              data-course-evidence
                              className="grid min-h-12 min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 rounded-lg border-b border-slate-100 px-1 py-2.5 text-left text-control hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-primary"
                            >
                              <SubjectMark
                                subject={p.code.split(" ")[0]}
                                size={32}
                              />
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 leading-snug">
                                  <strong className="font-semibold wrap-anywhere text-slate-900">
                                    {p.code}
                                  </strong>
                                  {at !== home && (
                                    <span className="text-meta font-medium text-primary">
                                      {t("Cross-campus · ", "跨校修读 · ")}
                                      {localizedCampus(at, locale)} ({at})
                                    </span>
                                  )}
                                  {p.heavy && (
                                    <span className="text-meta text-amber-800">
                                      {t("Demanding", "吃力")}
                                    </span>
                                  )}
                                  {(p.review.length > 0 || p.conditional) && (
                                    <span className="text-meta text-muted-foreground">
                                      {t("Review", "待核")}
                                    </span>
                                  )}
                                </span>
                                {course?.title && (
                                  <span className="mt-0.5 block text-meta leading-snug wrap-anywhere text-slate-600">
                                    {course.title}
                                  </span>
                                )}
                              </span>
                              <span className="flex items-center gap-1 text-meta font-medium text-slate-700 tabular-nums">
                                {p.credits === null
                                  ? t("Est. ", "约 ") +
                                    creditLabel(p.estimatedHours ?? 0)
                                  : creditLabel(p.credits)}

                                <Iconify
                                  iconify="lucide:chevron-right"
                                  size={14}
                                  aria-hidden
                                />
                              </span>
                            </button>
                          }
                        >
                          <div className="grid min-w-0 gap-3 text-control leading-relaxed wrap-anywhere">
                            {p.review.map((note, index) => (
                              <p
                                key={index}
                                className="rounded-lg bg-amber-50 p-2 text-amber-900"
                              >
                                {note}
                              </p>
                            ))}
                            {!!p.demands?.length && (
                              <strong className="font-medium text-amber-800">
                                {p.demands.map((d) => demands[d]).join(" · ")}
                              </strong>
                            )}
                            {p.code === "EXP 1100.01" && p.conditional && (
                              <span>
                                {t(
                                  "Exploration survey needs permission. Confirm that your advisor accepts this option before replacing your college survey.",
                                  "Exploration 新生课需许可。请先向顾问确认能否满足学院的新生课要求。",
                                )}
                              </span>
                            )}
                            {p.conditional && (
                              <span>
                                {t(
                                  "Keep as a draft until eligibility and prerequisites are confirmed.",
                                  "待适用条件和先修要求确认后再正式安排，当前仅可保留为草稿。",
                                )}
                              </span>
                            )}
                            {p.minimumPrior !== undefined && (
                              <span>
                                {t(
                                  "Needs " +
                                    p.minimumPrior +
                                    " credits beforehand. Later terms assume earlier courses are passed.",
                                  "修读前需满 " +
                                    p.minimumPrior +
                                    " 学分。后续学期按此前安排均顺利修完估算。",
                                )}
                              </span>
                            )}
                            {p.introductory && (
                              <span>
                                {t(
                                  "Prioritized early as an introductory seminar.",
                                  "导论课程优先安排在前期。",
                                )}
                              </span>
                            )}
                            <span>
                              {node?.parent
                                ? nodes.get(node.parent)?.title + " · "
                                : ""}
                              {reason(p.path)}
                            </span>
                            {subjectMatch ? (
                              <span className="text-primary">
                                {t("One of your interests", "符合你选的兴趣")} ·{" "}
                                {p.code.split(" ")[0]}
                              </span>
                            ) : topic ? (
                              <span>
                                {t(
                                  "Topic related to your major",
                                  "与专业相关的主题",
                                )}{" "}
                                · {t(topic[2], topic[3])}
                              </span>
                            ) : null}
                            {p.prerequisites.length > 0 && (
                              <span>
                                {t("Relevant courses", "相关课程")} ·{" "}
                                {p.prerequisites.join(", ")}
                              </span>
                            )}
                            <span>
                              {t("Catalog basis", "目录依据")} ·{" "}
                              {term(p.observedTerm)} ·{" "}
                              {localizedCampus(at, locale)}
                            </span>
                            {course?.rules
                              .filter((rule) => !p.review.includes(rule.text))
                              .map((r, i) => (
                                <span key={i} className="text-muted-foreground">
                                  {r.text}
                                </span>
                              ))}
                          </div>
                        </PlanningEvidence>
                      );
                    })}
                  </div>
                  {!row.locked && !items.length && !row.blocked && (
                    <p className="m-0 text-meta text-muted-foreground">
                      {estimated && !options.forecast
                        ? t("Forecast disabled", "未启用预测")
                        : t("No new placement", "未安排新课")}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}
      {!!preview.matched.length && (
        <PlanningEvidence
          title={t("Matches in this plan", "当前方案匹配项")}
          description={t("Suggested courses", "建议课程")}
          summary={preview.matched.length}
        >
          <p className="text-meta wrap-anywhere text-muted-foreground">
            {preview.matched.map((n) => n.code).join(", ")}
          </p>
          <p className="text-meta text-muted-foreground">
            {t(
              "A match is only a suggested use of a course. Only confirmed links count toward plan progress.",
              "匹配仅表示可能适用。方案进度只计入已确认的关联。",
            )}
          </p>
        </PlanningEvidence>
      )}
      <p className="m-0 text-meta leading-relaxed text-muted-foreground">
        {t(
          "Green shows known hours. Gold estimates workload from the most recent comparable term. Tentative courses carry no confirmed credit.",
          "绿色表示已有学分依据，金色按最近同季目录估算负荷。待确认的课程不写入确定学分。",
        )}
      </p>
    </>
  );
}
