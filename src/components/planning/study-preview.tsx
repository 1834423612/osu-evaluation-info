"use client";
import {
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useEffect,
  useLayoutEffect,
} from "react";
import { StudyResultTabs, type ResultNavigation } from "./study-result-tabs";
import { PlanningEvidence } from "./planning-evidence";
import { HistoryGaps } from "./study-course-history";
import { StudyCourseRow } from "./study-course-row";
import { studyPools } from "@/lib/planning/study-adjustments";
import type { TryStudyEdit } from "./study-choices";
import { StudyComparison, type ComparisonTools } from "./study-comparison";
import { StudyTermPicker } from "./study-term-picker";
import { StudyExport } from "./study-export";
import { CollegeEntry } from "./college-entry";
import { CollegeHourReview } from "./college-hour-review";
import { studyAlternatives } from "@/lib/planning/study-alternatives";
import { SeasonMark } from "./semester-visuals";
import { StudyImpact } from "./study-impact";
import { campusDecisions } from "@/lib/planning/visit-policy";
import { useStudyRisk } from "./use-study-risk";
import { StudyTiming, TermTiming } from "./study-timing";
import { publicUrl } from "@/lib/planning/curriculum";
import { studyTerms } from "@/lib/planning/study-export";
import { assessStudy } from "@/lib/planning/study-assessment";
import { StudyReviewPanel, type ReviewJump } from "./study-review-panel";
import { studyFeatures } from "@/lib/planning/study-features";
import { StudyExplanation } from "./study-explanation";
import { StudyOverview } from "./study-overview";
import { TransitionPreview } from "./transition-preview";
import { DegreeChecklist, areas } from "./degree-checklist";
import { CampusReview } from "./campus-review";
import { studyRelevance } from "@/lib/planning/study-relevance";
import { regionalCompletion } from "@/lib/planning/regional-programs";
import { campusFeasibility } from "@/lib/planning/campus-feasibility";
import { academicRows } from "@/lib/planning/academic-evidence";
import { academicCampus } from "@/lib/planning/schedule";
import { homeFor } from "@/lib/planning/study-campus";
import { historyIndex } from "@/lib/planning/study-offering-evidence";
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
function reviewText(value: string, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  switch (value) {
    case "rule_unknown":
      return t("Insufficient evidence", "证据不足");
    case "rule_conflict":
      return t(
        "Applicable prerequisite sources conflict. Check with your advisor.",
        "适用的先修资料相互冲突，请与顾问确认。",
      );
    case "rule_unmet":
      return t("The current requirements are not met.", "当前不符合条件。");
    case "rule_conditional":
      return t(
        "Eligibility depends on passing the related courses.",
        "通过相关课程后才可能满足。",
      );
    case "columbus-visit":
      return t(
        "Review all cross-campus courses for this term, including credits and permission. Try another term if needed.",
        "请在校区检查中一并核对本学期的跨校课程、学分和许可。必要时可换个学期。",
      );
    case "catalog-match":
      return t(
        "Suggested from the published catalog",
        "从已发布目录中推测的选项",
      );
    default:
      return value;
  }
}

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
  // A shared explanation applies only when all the per-item details agree.
  const groups = Map.groupBy(items, (i) =>
    JSON.stringify([i.kind, i.detail, i.options, i.distribution]),
  );
  const list = (
    <ul
      className={
        open
          ? "grid max-h-80 divide-y divide-border overflow-auto text-control"
          : "grid divide-y divide-border text-control"
      }
    >
      {Array.from(groups, ([key, list]) => {
        const i = list[0];
        return (
          <li
            data-gap-group={i.kind}
            key={key}
            className="grid gap-2 py-3 wrap-anywhere"
          >
            <span className="text-control font-medium">
              {issueText(i, locale)}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {list.map((item, index) => (
                <strong
                  key={index}
                  className="rounded-md bg-[#f2efeb] px-2 py-1 text-meta font-semibold"
                >
                  {item.title}
                </strong>
              ))}
            </div>
            <span className="text-meta text-muted-foreground empty:hidden">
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
              {i.detail && reviewText(i.detail, locale)}
            </span>
          </li>
        );
      })}
    </ul>
  );
  return open ? (
    <section className="min-w-0 rounded-xl border border-border bg-card px-3">
      <h4 className="flex items-center gap-2 border-b border-border py-3 text-card-title font-semibold">
        <Iconify
          iconify="lucide:clipboard-list"
          className="shrink-0 text-[#915411]"
          size={19}
        />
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
  comparison,
  riskRemaining,
  preview,
  input,
  locale,
  active,
  onUncap,
  adjust,
  draft,
  controls,
  toolbar,
  navigation,
  sections,
  savePanel,
  rememberRisks,
}: {
  rememberRisks: (rows: NonNullable<StudyPlan["risks"]>) => void;
  navigation: ResultNavigation;
  sections: React.ReactNode;
  savePanel: React.ReactNode;
  comparison?: ComparisonTools;
  riskRemaining?: number;
  active: boolean;
  adjust: TryStudyEdit;
  draft?: { code: string; from: string };
  controls: React.ReactNode;
  toolbar: React.ReactNode;
  onUncap: (next: StudyPlan, input: StudyInput) => void;
  preview: StudyPlan;
  input: StudyInput;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (code: string) => semesterLabel(periodLabel(code), locale);
  const { tree, catalog, options } = input;
  const tools = useStudyRisk(
    input,
    preview,
    active || !studyFeatures.assessmentV2,
    riskRemaining,
  );
  const retainAutomatic = useEffectEvent(rememberRisks);
  useEffect(() => {
    // Only the automatic summary belongs to this preview. What-if probes
    // are transient and may change without changing the proposed schedule.
    if (tools.automatic.length && !preview.risks)
      retainAutomatic(tools.automatic);
  }, [tools.automatic, preview]);
  const enriched = useMemo(
    () => (tools.rows.length ? { ...preview, risks: tools.rows } : preview),
    [preview, tools.rows],
  );
  const alternatives = useMemo(
    () => studyAlternatives(input, preview, { draft }),
    [input, preview, draft],
  );
  const pools = useMemo(() => studyPools(input, preview), [input, preview]);
  const choices = (code: string, term: string) =>
    alternatives.filter((o) => o.code === code && o.scheduledTerm === term);
  const id = useId();
  const position =
    navigation.position < preview.terms.length ? navigation.position : 0;
  const first = position - (position % 2);
  const range = preview.terms
    .slice(first, first + 2)
    .map(({ term: code }) => {
      const year = code.slice(1, 3);
      return code.endsWith("8")
        ? t("AU" + year, year + "秋")
        : code.endsWith("2")
          ? t("SP" + year, year + "春")
          : t("SU" + year, year + "夏");
    })
    .join("–");
  const jump = (section: string) => {
    if (section === "campus") navigation.visit("campus");
    else
      navigation.visit(
        "terms",
        preview.terms.findIndex((row) => row.term === section),
      );
    requestAnimationFrame(() => {
      const el = document.getElementById(id + section);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "start" });
    });
  };
  const pair = useRef<HTMLDivElement>(null);
  const previousPage = useRef(first);
  useLayoutEffect(() => {
    const direction = Math.sign(first - previousPage.current);
    previousPage.current = first;
    if (!direction || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const animation = pair.current?.animate(
      [
        { opacity: 0.65, transform: "translateX(" + direction * 24 + "px)" },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 210, easing: "cubic-bezier(.18,.78,.22,1)" },
    );
    return () => animation?.cancel();
  }, [first]);
  const turnPage = (previous: boolean, place: "sticky" | "cards" | "load") => {
    const target = preview.terms[first + (previous ? -2 : 2)];
    const label =
      (previous
        ? t("Previous terms", "前两个学期")
        : t("Next terms", "后两个学期")) +
      (target ? " · " + term(target.term) : "");
    return (
      <button
        type="button"
        disabled={!target}
        data-term-jump={
          place === "sticky" ? undefined : previous ? "previous" : "next"
        }
        data-sticky-jump={
          place === "sticky" ? (previous ? "previous" : "next") : undefined
        }
        aria-label={label}
        title={label}
        onClick={() => target && jump(target.term)}
        className={
          "shrink-0 cursor-pointer place-items-center text-[#174f49] hover:bg-[#e2f2ed] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current disabled:cursor-default disabled:opacity-35 dark:text-foreground " +
          (place === "sticky"
            ? "grid h-9 w-9 rounded-md @max-[254px]/ref:w-8"
            : "size-10 rounded-full border border-current/15 bg-card shadow-xs " +
              (place === "cards"
                ? "hidden min-[870px]:grid"
                : "grid min-[870px]:hidden"))
        }
      >
        <Iconify
          iconify={previous ? "lucide:chevron-left" : "lucide:chevron-right"}
          size={20}
        />
      </button>
    );
  };
  function backToLoad() {
    const source = document
      .getElementById(id + "terms")
      ?.querySelectorAll<HTMLButtonElement>('[role="group"] > button')[
      position
    ];
    source?.focus({ preventScroll: true });
    source?.scrollIntoView({ block: "center" });
  }
  const terms = useMemo(
    () => studyTerms(input, preview, locale),
    [input, preview, locale],
  );
  const model = useMemo(
    () => assessStudy(input, preview, terms),
    [input, preview, terms],
  );
  const returning = useRef<AbortController | null>(null);
  const timingFocus = useRef<string | null>(null);
  useEffect(() => () => returning.current?.abort(), [preview]);
  const jumpFromReview: ReviewJump = (term, source, code) => {
    const timing = term === "timing";
    const previous = position;
    if (!timing)
      navigation.visit(
        "terms",
        preview.terms.findIndex((row) => row.term === term),
      );
    requestAnimationFrame(() => {
      const panel = document.getElementById(id + term);
      const target = timing
        ? panel?.querySelector<HTMLElement>("[data-study-timing]")
        : code
          ? Array.from(
              panel?.querySelectorAll<HTMLElement>("[data-study-course]") ?? [],
            ).find((e) => e.dataset.studyCourse === code)
          : panel;
      if (!target) return;
      returning.current?.abort();
      const controller = new AbortController();
      returning.current = controller;
      const back = () => {
        controller.abort();
        if (!source.isConnected) return;
        if (!timing) navigation.visit("checks", previous);
        requestAnimationFrame(() => {
          source.focus({ preventScroll: true });
          source.scrollIntoView({ block: "center" });
        });
      };
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
      if (timing) {
        timingFocus.current = code ?? null;
        target.addEventListener("focus", () => queueMicrotask(back), {
          once: true,
          signal: controller.signal,
        });
        target.click();
      } else {
        target.addEventListener(
          "keydown",
          (event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              back();
            }
          },
          { signal: controller.signal },
        );
      }
    });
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
  // Earlier opportunity terms never belong to the current catalog. Only
  // the solver’s verified identity can supply the current title and rules.
  const historicalCourse = useMemo(
    () =>
      [...preview.picks, ...(preview.reservations ?? [])].some(
        (p) =>
          p.history?.lastOffered && !catalog.terms.includes(p.observedTerm),
      )
        ? historyIndex(input).projection
        : undefined,
    [input, preview, catalog],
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
  const visits = useMemo(
    () =>
      showCampuses
        ? campusDecisions(input, preview).filter(
            (row) =>
              row.visitCount > 0 || row.reasons.includes("campus_unknown"),
          )
        : [],
    [showCampuses, input, preview],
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
  const historicalScenarios = [
    ...new Set(
      [...preview.picks, ...(preview.reservations ?? [])]
        .filter((p) => p.history?.simulationOnly)
        .map((p) => p.code),
    ),
  ];
  const historySource = (campus: typeof catalog.campus) =>
    input.history?.pages.find((p) => p.campus === campus);
  const credits = (n: number) => Number(n.toFixed(3));
  const creditLabel = (n: number) =>
    credits(n) + t(credits(n) === 1 ? " credit" : " credits", " 学分");
  return (
    <>
      <StudyResultTabs
        navigation={navigation}
        header={(tab) => {
          const showPicker = !!range && tab === "terms";
          return (
            <div
              className={
                "flex min-w-0 items-center gap-1 pb-1 @min-[690px]/ref:gap-2" +
                (showPicker
                  ? " max-[870px]:[&>[data-route-summary]]:hidden max-[870px]:[&>h3]:sr-only"
                  : "")
              }
            >
              {showPicker && (
                <div
                  data-sticky-terms=""
                  className="mr-auto flex h-9 min-w-0 flex-1 items-center rounded-lg bg-[#e6f2ee] text-[#174f49] min-[870px]:hidden dark:bg-muted dark:text-foreground"
                >
                  {turnPage(true, "sticky")}
                  <StudyTermPicker
                    locale={locale}
                    range={range}
                    position={position}
                    onJump={jump}
                    entries={preview.terms.map((row) => ({
                      code: row.term,
                      name: term(row.term),
                      campus: localizedCampus(homeFor(input, row.term), locale),
                      load:
                        creditLabel(row.load + (row.reservedHours ?? 0)) +
                        (row.blocked ? "+" : ""),
                      fraction:
                        (row.load + (row.reservedHours ?? 0)) / options.limit,
                    }))}
                  />
                  {turnPage(false, "sticky")}
                </div>
              )}
              {toolbar}
              <StudyExport input={input} preview={enriched} locale={locale} />
              <div
                data-route-summary=""
                className="order-1 mr-auto hidden min-w-0 [scrollbar-width:none] items-center gap-x-2 overflow-x-auto border-l border-border pl-2 text-meta font-medium whitespace-nowrap text-muted-foreground @min-[690px]/ref:flex"
              >
                <span className="font-semibold text-[#165c59] dark:text-foreground">
                  {tree.program.code}
                </span>
                {options.adjustments?.length ? (
                  <span>{t("Edited", "已调整")}</span>
                ) : null}
                <span className="inline-flex shrink-0 items-center gap-1">
                  <Iconify iconify="lucide:map-pin" size={14} />
                  {campus}
                </span>
                {changes?.map(({ home, terms }) => (
                  <span
                    key={terms[0]}
                    className="inline-flex items-center gap-1"
                  >
                    <Iconify iconify="lucide:arrow-right" size={14} />
                    {localizedCampus(home, locale)} · {term(terms[0])}
                  </span>
                ))}
              </div>
            </div>
          );
        }}
        notices={
          <>
            {!!historicalScenarios.length && (
              <div
                data-history-scenario=""
                className="grid min-w-0 gap-0.5 rounded-md bg-warning-soft px-3 py-2 text-meta leading-relaxed wrap-anywhere text-warning"
              >
                <strong>
                  {t("Comparison only", "仅供比较")} ·{" "}
                  {historicalScenarios.join(", ")}
                </strong>
                <span>
                  {t(
                    "Recent offerings are uncertain. Open a course to test what happens if it isn’t offered. This schedule cannot be applied.",
                    "近期缺少可靠的开课依据。可在课程条件中试算停开的影响，当前方案不能应用。",
                  )}
                </span>
              </div>
            )}
            {controls}
          </>
        }
        locale={locale}
        panels={[
          {
            tab: "terms",
            label: t("Schedule", "课表"),
            icon: "lucide:calendar-days",
            body: (
              <>
                <TransitionPreview
                  input={input}
                  preview={preview}
                  locale={locale}
                />
                <div
                  className={
                    "grid min-w-0 overflow-hidden rounded-xl border border-border bg-card " +
                    (preview.budget && options.degree && preview.terms.length
                      ? "@min-[880px]/ref:grid-cols-[minmax(18rem,0.9fr)_minmax(0,2fr)]"
                      : "")
                  }
                >
                  <StudyOverview
                    input={input}
                    preview={preview}
                    locale={locale}
                    ledger={model.ledger}
                  />
                  {preview.terms.length > 0 && (
                    <div
                      id={id + "terms"}
                      tabIndex={-1}
                      className="min-w-0 scroll-mt-[var(--planning-tools-offset,4.75rem)] bg-card focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <div className="flex flex-wrap justify-between gap-x-2 px-3 pt-3 text-meta font-semibold text-foreground">
                        <span>
                          {t("Term load", "学期负荷")} · {t("Cap ", "上限 ")}
                          {options.limit}
                          {options.preferredLimit !== undefined &&
                            t(" · Preferred max ", " · 希望不超过 ") +
                              options.preferredLimit}
                        </span>
                        <span>{t("Jump to a term", "选择学期查看课表")}</span>
                      </div>
                      <div className="grid min-w-0 gap-2 px-3 py-2">
                        <div
                          role="group"
                          data-floating-obstacle
                          aria-label={t("Jump to a semester", "跳转到学期")}
                          className="grid min-w-0 auto-cols-[minmax(2.375rem,1fr)] grid-flow-col gap-0.5 overflow-x-auto overscroll-x-contain"
                        >
                          {preview.terms.map((row, index) => {
                            const workload =
                              row.load + (row.reservedHours ?? 0);
                            const known = Math.max(
                              0,
                              Math.min(
                                100,
                                (row.knownCredits / options.limit) * 100,
                              ),
                            );
                            const extra = Math.max(
                              0,
                              Math.min(
                                100 - known,
                                ((workload - row.knownCredits) /
                                  options.limit) *
                                  100,
                              ),
                            );
                            const name = term(row.term);
                            const value = credits(workload);
                            const label = [
                              name,
                              t("Known credits", "已知学分") +
                                " " +
                                credits(row.knownCredits),
                              extra > 0
                                ? t("Including forecast", "含预测负荷") +
                                  " " +
                                  value
                                : null,
                              row.heavy > 0
                                ? t("Demanding", "吃力课程") + " " + row.heavy
                                : null,
                              row.blocked
                                ? t("Partial load", "负荷小计") + " · " + value
                                : null,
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
                                aria-pressed={index === position}
                                aria-controls={
                                  index >= first && index < first + 2
                                    ? id + row.term
                                    : undefined
                                }
                                title={label}
                                aria-label={label}
                                onClick={() => jump(row.term)}
                                className="group grid min-w-0 cursor-pointer justify-items-center gap-1 rounded-md px-0.5 py-1 text-center text-meta tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:bg-[#e1f2ed] aria-pressed:ring-1 aria-pressed:ring-[#408476] aria-pressed:ring-inset dark:aria-pressed:bg-muted"
                              >
                                <span
                                  className={
                                    workload > options.limit
                                      ? "font-semibold text-destructive"
                                      : "font-medium"
                                  }
                                >
                                  {row.blocked
                                    ? credits(workload) + "+"
                                    : value}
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
                                <span className="text-center leading-tight text-muted-foreground">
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
                          {preview.terms.some((row) => row.blocked) && (
                            <span>{t("+ Partial load", "+ 负荷小计")}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                {preview.terms.length > 0 && (
                  <div className="grid min-w-0 gap-2 overflow-x-clip">
                    <div className="flex min-w-0 items-center justify-between gap-1 px-1 min-[390px]:px-6 min-[870px]:justify-center">
                      {turnPage(true, "load")}
                      <button
                        type="button"
                        data-term-jump="load"
                        title={t("Return to term load", "返回学期负荷")}
                        onClick={backToLoad}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3 text-meta font-medium text-[#215954] hover:bg-muted dark:text-foreground"
                      >
                        <Iconify iconify="lucide:chart-column" size={16} />
                        {t("Term load", "学期负荷")}{" "}
                        <span className="tabular-nums">{range}</span>
                      </button>
                      {turnPage(false, "load")}
                    </div>
                    <div
                      ref={pair}
                      className="grid min-w-0 grid-cols-1 items-start gap-4 rounded-xl min-[870px]:grid-cols-2 min-[870px]:[&>section:last-child:nth-child(odd)]:col-span-2"
                    >
                      {preview.terms.map((row, index) => {
                        if (index < first || index >= first + 2) return null;
                        const workload = row.load + (row.reservedHours ?? 0);
                        const visit = visits.find(
                          (r) => r.term === row.term && r.visitCount,
                        );
                        const items = preview.picks.filter(
                          (p) => p.term === row.term,
                        );
                        const home = homeFor(input, row.term);
                        const fixed = recorded.filter(
                          (r) => r.term === periodLabel(row.term),
                        );
                        const estimated = !catalog.terms.includes(row.term);
                        const known = Math.max(
                          0,
                          Math.min(
                            100,
                            (row.knownCredits / options.limit) * 100,
                          ),
                        );
                        const extra = Math.max(
                          0,
                          Math.min(
                            100 - known,
                            ((workload - row.knownCredits) / options.limit) *
                              100,
                          ),
                        );
                        return (
                          <section
                            key={row.term}
                            id={id + row.term}
                            tabIndex={-1}
                            data-term-index={index}
                            className="@container/term grid min-w-0 scroll-mt-[var(--planning-tools-offset)] content-start gap-2.5 rounded-xl border border-border bg-card p-2 focus:outline-2 focus:-outline-offset-2 focus:outline-[#287970] @min-[600px]/ref:p-3"
                            aria-label={term(row.term)}
                          >
                            <header
                              className={
                                "-mx-2 -mt-2 grid gap-2 rounded-t-xl p-3 @min-[600px]/ref:-mx-3 @min-[600px]/ref:-mt-3 @min-[600px]/ref:p-4 " +
                                (row.term.endsWith("8")
                                  ? "bg-[#faebdc] text-[#763e1b]"
                                  : row.term.endsWith("4")
                                    ? "bg-[#e3effa] text-[#214f78]"
                                    : "bg-[#deeee8] text-[#164947]")
                              }
                            >
                              <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-2">
                                {index === first && turnPage(true, "cards")}
                                <h4 className="flex min-w-0 flex-1 items-center gap-2 text-card-title leading-tight font-semibold text-current @min-[380px]/term:text-section-title">
                                  <SeasonMark term={row.term} size={32} />
                                  <span>
                                    {term(row.term)}
                                    <span className="sr-only">
                                      {" "}
                                      · {localizedCampus(home, locale)}
                                    </span>
                                  </span>
                                </h4>
                                {(index !== first ||
                                  index === preview.terms.length - 1) &&
                                  turnPage(false, "cards")}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta">
                                <span className="inline-flex items-center gap-1 font-medium">
                                  <Iconify iconify="lucide:map-pin" size={15} />
                                  {localizedCampus(home, locale)}
                                </span>
                                {estimated && (
                                  <span className="inline-flex items-center gap-1">
                                    <Iconify
                                      iconify="lucide:calendar-clock"
                                      size={15}
                                    />
                                    {t("Forecast", "预测开课")}
                                  </span>
                                )}
                                {row.heavy > 0 && (
                                  <span className="text-meta text-[#774912]">
                                    {t("Demanding ", "吃力课程 ")}
                                    {row.heavy}
                                  </span>
                                )}
                                <span
                                  data-floating-obstacle
                                  className="ml-auto text-control font-semibold tabular-nums"
                                >
                                  {row.blocked
                                    ? creditLabel(row.knownCredits) +
                                      " · " +
                                      t("Partial", "小计")
                                    : workload > row.knownCredits ||
                                        (estimated && items.length)
                                      ? t("Est. load ", "预估负荷 ") +
                                        credits(workload)
                                      : creditLabel(row.knownCredits)}
                                </span>
                              </div>
                              <div
                                aria-hidden="true"
                                className="flex h-1.5 overflow-hidden rounded-full bg-white/90"
                              >
                                <span
                                  className="bg-[#397a69]"
                                  style={{ width: known + "%" }}
                                />
                                <span
                                  className="bg-[#b77c30]"
                                  style={{ width: extra + "%" }}
                                />
                              </div>
                            </header>
                            {visit && (
                              <div
                                data-term-campuses=""
                                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md bg-muted/70 px-2 py-1.5 text-meta tabular-nums"
                              >
                                {Object.entries(visit.byOfferingCampus).map(
                                  ([campus, hours]) => (
                                    <span key={campus}>
                                      {campus === home
                                        ? t("Home", "本校")
                                        : localizedCampus(campus, locale)}{" "}
                                      ·{" "}
                                      {hours === null
                                        ? t("Check credits", "学分待核")
                                        : creditLabel(hours)}
                                    </span>
                                  ),
                                )}
                                {visit.knownHours > 0 && (
                                  <span className="text-muted-foreground">
                                    {t("Published load ", "已公布负荷 ")}
                                    {creditLabel(visit.knownHours)}
                                  </span>
                                )}
                                {visit.forecastHours > 0 && (
                                  <span className="text-warning">
                                    {t("Forecast ", "预计 ")}
                                    {creditLabel(visit.forecastHours)}
                                  </span>
                                )}
                                {visit.decision !== "allow" && (
                                  <button
                                    type="button"
                                    className="min-h-11 cursor-pointer font-medium text-primary underline"
                                    onClick={() => jump("campus")}
                                  >
                                    {t("Check permission", "核对许可")}
                                  </button>
                                )}
                              </div>
                            )}
                            {!row.blocked && !!row.abovePreference && (
                              <p
                                data-study-above-preference=""
                                className="m-0 inline-flex items-center gap-1.5 text-meta font-medium text-warning tabular-nums"
                              >
                                <Iconify
                                  iconify="lucide:calendar-clock"
                                  size={16}
                                  className="shrink-0"
                                />
                                {t(
                                  creditLabel(row.abovePreference) +
                                    " over preference",
                                  "超过偏好 " +
                                    creditLabel(row.abovePreference),
                                )}
                              </p>
                            )}
                            <TermTiming
                              preview={preview}
                              term={row.term}
                              locale={locale}
                            />
                            {row.practicum && (
                              <p className="m-0 rounded-lg bg-amber-50 px-2 py-1.5 text-meta leading-relaxed text-amber-950">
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
                              <div className="grid min-w-0 gap-2">
                                <h5 className="mt-1 flex flex-wrap items-center gap-1.5 text-meta font-semibold text-[#17604f]">
                                  <Iconify
                                    iconify="lucide:calendar-days"
                                    size={16}
                                  />
                                  {t("Already scheduled", "已有安排")} ·{" "}
                                  {row.locked > 0
                                    ? creditLabel(row.locked)
                                    : t("Check hours", "核对学分")}
                                </h5>
                                <div className="grid min-w-0 gap-2 @min-[760px]/term:grid-cols-2">
                                  {fixed.map(
                                    ({ course, term: placed, semester }, i) => {
                                      const at = academicCampus(
                                        input.plan,
                                        course,
                                        placed,
                                        semester,
                                      );
                                      const code =
                                        course.subject && course.number
                                          ? course.subject + " " + course.number
                                          : (course.title ??
                                            t("Existing course", "已有课程"));
                                      const reserved =
                                        preview.reservations?.find(
                                          (r) =>
                                            r.code === code &&
                                            r.term === row.term &&
                                            r.campus === at,
                                        );
                                      const offering =
                                        courses.get(
                                          [
                                            code,
                                            reserved?.offeringHistory
                                              ?.curriculumTerm ??
                                              reserved?.observedTerm ??
                                              row.term,
                                            at,
                                          ].join("|"),
                                        ) ??
                                        (reserved?.history &&
                                          historicalCourse?.(
                                            code,
                                            row.term,
                                            at,
                                          ));
                                      const status =
                                        course.userStatus === "registered"
                                          ? t("Registered", "已注册")
                                          : course.status === "completed"
                                            ? t("Completed", "已修")
                                            : course.status === "in-progress"
                                              ? t("In progress", "在修")
                                              : t("Planned", "已计划");
                                      const existing = terms[
                                        index
                                      ]?.courses.filter(
                                        (c) =>
                                          c.source === "existing" &&
                                          c.code === code &&
                                          c.campus === at,
                                      );
                                      const hours =
                                        existing?.length === 1
                                          ? (existing[0].credits ??
                                            existing[0].estimatedHours)
                                          : course.status === "planned"
                                            ? null
                                            : course.credits;
                                      return (
                                        <StudyCourseRow
                                          key={course.id ?? i}
                                          career={tree.program.career}
                                          locale={locale}
                                          code={code}
                                          tools={
                                            course.status === "planned" &&
                                            course.subject &&
                                            course.number
                                              ? tools
                                              : undefined
                                          }
                                          scheduled={row.term}
                                          at={at}
                                          home={home}
                                          title={
                                            offering?.title ?? course.title
                                          }
                                          hours={hours}
                                          observed={
                                            reserved?.observedTerm ??
                                            offering?.term
                                          }
                                          history={reserved?.history}
                                          offeringHistory={
                                            reserved?.offeringHistory
                                          }
                                          source={historySource(at)}
                                          course={offering}
                                          status={status}
                                          options={choices(code, row.term)}
                                          adjust={adjust}
                                          busy={active}
                                          from={
                                            draft?.code === code
                                              ? draft.from
                                              : undefined
                                          }
                                        />
                                      );
                                    },
                                  )}
                                </div>
                              </div>
                            )}
                            {!!items.length && (
                              <h5 className="mt-1 flex items-center gap-1.5 text-meta font-semibold text-[#36577a]">
                                <Iconify iconify="lucide:list-plus" size={16} />
                                {t("Suggested", "本次建议")} · {items.length}
                              </h5>
                            )}
                            <div className="grid min-w-0 items-start gap-2.5 @min-[760px]/term:grid-cols-2">
                              {items.map((p) => {
                                const at = p.campus ?? home;
                                const course =
                                  courses.get(
                                    [
                                      p.code,
                                      p.offeringHistory?.curriculumTerm ??
                                        p.observedTerm,
                                      at,
                                    ].join("|"),
                                  ) ??
                                  (p.history &&
                                    historicalCourse?.(p.code, p.term, at));
                                const node = nodes.get(p.path);
                                const subjectMatch = affinity.interest(p.code);
                                const topic =
                                  p.path.startsWith("degree/") &&
                                  !p.path.startsWith("degree/prepare/") &&
                                  affinity.topic(course?.title ?? "");
                                return (
                                  <StudyCourseRow
                                    key={p.code}
                                    career={tree.program.career}
                                    locale={locale}
                                    code={p.code}
                                    tools={tools}
                                    scheduled={row.term}
                                    at={at}
                                    home={home}
                                    course={course}
                                    source={historySource(at)}
                                    transition={
                                      p.conditional &&
                                      p.review.includes(tree.program.code)
                                        ? preview.gaps.some(
                                            (g) =>
                                              g.kind === "campus" &&
                                              g.path === "0",
                                          )
                                          ? "preparation"
                                          : "admission"
                                        : undefined
                                    }
                                    proposal={{
                                      ...p,
                                      review: p.review
                                        .filter(
                                          (note) => note !== tree.program.code,
                                        )
                                        .map((note) =>
                                          reviewText(note, locale),
                                        ),
                                    }}
                                    title={course?.title}
                                    hours={p.credits ?? p.estimatedHours}
                                    observed={p.observedTerm}
                                    options={choices(p.code, row.term)}
                                    adjust={adjust}
                                    busy={active}
                                    locks={options.adjustments?.flatMap<
                                      "pool" | "term" | "campus" | "place"
                                    >((edit) =>
                                      edit.kind === "pool"
                                        ? edit.codes.includes(p.code)
                                          ? ["pool" as const]
                                          : []
                                        : edit.code === p.code &&
                                            edit.kind !== "draft"
                                          ? [edit.kind]
                                          : [],
                                    )}
                                    pool={pools.get(p.code)}
                                    from={
                                      options.adjustments?.flatMap((e) =>
                                        e.kind === "place" && e.code === p.code
                                          ? [e.from]
                                          : [],
                                      )[0]
                                    }
                                    reason={[
                                      node?.parent
                                        ? nodes.get(node.parent)?.title
                                        : undefined,
                                      reason(p.path),
                                    ]
                                      .filter(
                                        (label, i, parts) =>
                                          label &&
                                          (!i || !parts[0]?.includes(label)),
                                      )
                                      .join(" · ")}
                                    detail={
                                      subjectMatch
                                        ? t(
                                            "One of your interests",
                                            "符合你选的兴趣",
                                          ) +
                                          " · " +
                                          p.code.split(" ")[0]
                                        : topic
                                          ? t(
                                              "Topic related to your major",
                                              "专业相关主题",
                                            ) +
                                            " · " +
                                            t(topic[2], topic[3])
                                          : undefined
                                    }
                                    load={p.demands
                                      ?.map((d) => demands[d])
                                      .join(" · ")}
                                  />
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
              </>
            ),
          },
          {
            tab: "checks",
            label:
              t("Checks", "检查") +
              (model.counts.gaps ? " · " + model.counts.gaps : ""),
            icon: "lucide:list-checks",
            preserve: true,
            body: (
              <>
                <div
                  id={id + "checks"}
                  className="grid min-w-0 scroll-mt-[var(--planning-tools-offset,4.75rem)] gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  tabIndex={-1}
                >
                  <h4 className="mt-3 flex flex-wrap items-center gap-x-3 text-section-title font-semibold">
                    {t("Plan checks", "规划检查")}
                    <span className="text-meta font-normal text-muted-foreground">
                      {t("Audit version ", "审核版本 ")}
                      {tree.version.label} · {t("Catalog ", "目录 ")}
                      {catalog.publishedAt?.slice(0, 10)}
                    </span>
                  </h4>
                  {studyFeatures.assessmentV2 ? (
                    <StudyReviewPanel
                      key={preview.key + "-review"}
                      model={model}
                      preview={preview}
                      locale={locale}
                      tools={tools}
                      jump={jumpFromReview}
                    />
                  ) : (
                    <p className="m-0 text-meta font-medium">
                      {t(
                        "Course draft only. Review the requirements, enrollment restrictions and schedule before using it.",
                        "仅供课程草拟。使用前请核对毕业要求、选课限制和时间安排。",
                      )}
                    </p>
                  )}
                  {input.offeringHistory?.state === "unavailable" && (
                    <p
                      data-seasonal-outage=""
                      role="status"
                      className="rounded-md bg-warning-soft px-3 py-2 text-meta leading-relaxed text-warning"
                    >
                      {t(
                        "Past grades, enrollment and schedules are temporarily unavailable. Standard planning still works. Run the preview again to retry.",
                        "历年成绩、注册和排课记录暂不可用，已按原有规则排课。重新生成预览可重试。",
                      )}
                    </p>
                  )}
                  {input.history?.state === "unavailable" && (
                    <div
                      data-study-history-outage=""
                      role="status"
                      className="flex min-w-0 scroll-mt-36 items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-meta leading-relaxed text-warning"
                    >
                      <Iconify
                        iconify="lucide:history"
                        size={17}
                        className="mt-0.5 shrink-0"
                      />
                      <span>
                        {t(
                          "Catalog historical records are temporarily unavailable. The forecast uses the latest matching season. Try the preview again later.",
                          "课程目录的历史资料暂不可用，已按最近同季目录预测。稍后可重新生成预览。",
                        )}
                      </span>
                    </div>
                  )}
                  <CollegeEntry
                    {...{ input, preview, locale }}
                    onCampus={showCampuses ? () => jump("campus") : undefined}
                  />
                  {checkMove && (
                    <div
                      data-transfer-note=""
                      className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-[#ead6ac] bg-[#fff7e8] px-3 py-2 text-control leading-relaxed text-[#734309]"
                    >
                      <Iconify
                        iconify="lucide:route"
                        size={20}
                        className="shrink-0"
                      />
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
                  <StudyImpact
                    key={preview.key}
                    {...{ input, preview, locale, jump, active, onUncap }}
                  />
                  <Issues
                    items={preview.gaps}
                    locale={locale}
                    heading={t("Unplaced or unresolved", "未排入或待解决")}
                    open
                  />
                  <HistoryGaps {...{ input, preview, locale }} />
                  <Issues
                    items={preview.checks}
                    locale={locale}
                    heading={t(
                      "Conditions and existing plans",
                      "规则条件及已有安排",
                    )}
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
                          <li
                            className="grid gap-1 py-2 wrap-anywhere"
                            key={p.code}
                          >
                            <strong className="font-semibold">{p.code}</strong>
                            {p.review.map((s, i) => (
                              <span
                                className="text-meta text-muted-foreground"
                                key={i}
                              >
                                {reviewText(s, locale)}
                              </span>
                            ))}
                          </li>
                        ))}
                      </ul>
                    </PlanningEvidence>
                  )}
                  <div id={id + "timing"} className="contents">
                    <StudyTiming
                      key={preview.key + "-timing"}
                      tools={tools}
                      focusOnOpen={timingFocus}
                      {...{ input, preview, locale, active }}
                    />
                  </div>
                  <CollegeHourReview {...{ input, preview, locale }} />
                </div>
                <div className="grid min-w-0 gap-2 text-meta text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {count > 0 && (
                      <span>
                        {count} {t("ready to add", "门可直接加入")}
                      </span>
                    )}
                    {preview.picks.length > count && (
                      <span>
                        {preview.picks.length - count}{" "}
                        {t("tentative", "门预排")}
                      </span>
                    )}
                    {preview.matched.length > 0 && (
                      <span>
                        {preview.matched.length}{" "}
                        {t("already on record", "门已有记录")}
                      </span>
                    )}
                    {tree.program.career === "UGRD" && (
                      <a
                        className="text-[#155e55] underline underline-offset-2"
                        target="_blank"
                        rel="noreferrer"
                        href="https://registrar.osu.edu/policies-information/university-policy/buckeyes-guide-to-academic-policies/"
                      >
                        {t("Starting credits ", "起始学分 ")}
                        {preview.priorCredits} ·{" "}
                        {t("Standing rules", "年级规则")} ↗
                      </a>
                    )}
                  </div>
                  {studyFeatures.explanation && (
                    <StudyExplanation
                      input={input}
                      preview={enriched}
                      locale={locale}
                    />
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
                </div>
              </>
            ),
          },
          ...(comparison
            ? [
                {
                  tab: "compare" as const,
                  label: t("Compare", "比较"),
                  icon: "lucide:git-compare-arrows",
                  body: (
                    <>
                      {" "}
                      {comparison && (
                        <div
                          id={id + "compare"}
                          className="grid min-w-0 scroll-mt-[var(--planning-tools-offset,4.75rem)] gap-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          tabIndex={-1}
                        >
                          <StudyComparison
                            {...{ input, preview, locale }}
                            tools={comparison}
                          />
                        </div>
                      )}
                    </>
                  ),
                },
              ]
            : []),
          ...(audit
            ? [
                {
                  tab: "campus" as const,
                  label: t("Campus", "校区"),
                  icon: "lucide:map-pin",
                  body: (
                    <>
                      {" "}
                      {audit && (
                        <div
                          id={id + "campus"}
                          tabIndex={-1}
                          className="min-w-0 scroll-mt-[var(--planning-tools-offset,4.75rem)] focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <CampusReview
                            input={input}
                            visits={visits}
                            review={audit}
                            locale={locale}
                          />
                        </div>
                      )}
                    </>
                  ),
                },
              ]
            : []),
          ...(preview.degree?.length || preview.matched.length
            ? [
                {
                  tab: "degree" as const,
                  label: t("Degree", "毕业要求"),
                  icon: "lucide:graduation-cap",
                  body: (
                    <>
                      {" "}
                      {!!preview.degree?.length && (
                        <div
                          id={id + "degree"}
                          tabIndex={-1}
                          className="min-w-0 scroll-mt-[var(--planning-tools-offset,4.75rem)] rounded-lg border border-border bg-card p-3 focus-visible:outline-2 focus-visible:outline-ring @min-[600px]/ref:p-4"
                        >
                          <DegreeChecklist
                            rows={preview.degree}
                            locale={locale}
                          />
                        </div>
                      )}
                      {!!preview.matched.length && (
                        <PlanningEvidence
                          title={t(
                            "Courses already considered",
                            "排课时已考虑的课程",
                          )}
                          description={t(
                            "Already on your record or in your plan",
                            "来自已修、在修和已有安排",
                          )}
                          summary={preview.matched.length}
                        >
                          <p className="mt-0 text-control leading-relaxed">
                            {t(
                              "These courses were considered when making suggestions. The save step lets you choose which requirements to count them toward.",
                              "排课时已考虑这些课程。保存时可选择将它们计入哪些专业要求，无需重复添加。",
                            )}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {preview.matched.map((n) => (
                              <span
                                key={n.path + n.code}
                                className="rounded-md bg-[#e8f3ee] px-2 py-1 text-control font-medium text-[#17604f]"
                              >
                                {n.code}
                              </span>
                            ))}
                          </div>
                        </PlanningEvidence>
                      )}
                    </>
                  ),
                },
              ]
            : []),
          ...(sections
            ? [
                {
                  tab: "sections" as const,
                  label: t("Sections", "班次"),
                  icon: "lucide:clock",
                  preserve: true,
                  body: sections,
                },
              ]
            : []),
        ]}
      />
      {savePanel}
    </>
  );
}
