"use client";
import { Switch } from "@/components/ui/switch";
import { CampusSelect } from "@/components/ui/campus-select";
import { cn } from "@/lib/utils";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { courseEligibility } from "@/lib/planning/eligibility";
import { courseSearchHref, type Plan } from "@/lib/planning/model";
import {
  recommendCourses,
  ratingRequest,
  type PublicSample,
  type Rating,
  type PlanningCandidate,
} from "@/lib/planning/recommendation";
import { text, type Locale } from "@/lib/i18n";
import { usePlanningCatalog } from "./course-catalog";
import {
  planningPrograms,
  programRequirements,
  requirementCodes,
} from "@/lib/planning/programs";
import { readRequirementCourses } from "@/lib/planning/requirement-catalog";
import { requirementSearch } from "@/lib/planning/requirement-search";
import { requirementProgress } from "@/lib/planning/snapshots";
import { fetchCatalogResource } from "@/lib/catalog/browser-transport";
import {
  boardCourses,
  nextSemester,
  currentSemester,
} from "@/lib/planning/workspace";
export function NextTerm({
  plan,
  locale,
  apply,
  onReview,
  initialTarget,
  onTargetChange,
  compact = false,
  inspect,
}: {
  plan: Plan;
  locale: Locale;
  apply: (items: PlanningCandidate[], term: string) => void;
  onReview: () => void;
  initialTarget?: string;
  onTargetChange?: (term: string) => void;
  compact?: boolean;
  inspect?: (course: { subject: string; number: string }) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [programId, setProgramId] = useState("");
  const programs = planningPrograms(plan);
  const major = (p: Plan["programs"][number]) =>
    /-(BA|BS|MN)$/.test(p.code ?? "");
  const program =
    programId === "manual"
      ? undefined
      : (programs.find((p) => p.id === programId) ??
        programs.find(
          (p) =>
            major(p) &&
            plan.documents.some(
              (d) => d.id === p.documentId && d.auditMode === "planned",
            ),
        ) ??
        programs.find(major) ??
        programs[0]);
  const [currentTerm, setCurrentTerm] = useState(currentSemester);
  const [localTarget, setLocalTarget] = useState(nextSemester);
  const targetTerm = initialTarget ?? localTarget;
  const setTargetTerm = onTargetChange ?? setLocalTarget;
  const catalog = usePlanningCatalog();
  const catalogScope = catalog.campus + "|" + catalog.term;
  const [catalogState, setCatalogState] = useState<{
    scope: string;
    credits: Record<
      string,
      {
        min: number;
        max: number;
        title?: string;
        description?: string;
      }
    >;
  }>({ scope: "", credits: {} });
  const [maxCredits, setMaxCredits] = useState(15);
  const [maxQuantitative, setMaxQuantitative] = useState(2);
  const [prefixes, setPrefixes] = useState("MATH STAT PHYSICS CHEM CSE");
  const [preferredSubjects, setPreferredSubjects] = useState<string[]>([]);
  const [ratingPriority, setRatingPriority] = useState(true);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [detailsChecked, setDetailsChecked] = useState("");
  const [subjects, setSubjects] = useState<
    {
      code: string;
      title: string;
    }[]
  >([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/catalog/subjects?term=${catalog.term}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (!controller.signal.aborted)
          setSubjects(
            (
              data.filters?.find((f: { slug: string }) => f.slug === "subject")
                ?.items ?? []
            ).map((item: { value: string; label: string }) => ({
              code: item.value,
              title: item.label,
            })),
          );
      })
      .catch(() => {});
    return () => controller.abort();
  }, [catalog.term]);
  const [samples, setSamples] = useState<PublicSample[]>([]);
  const [sampleId, setSampleId] = useState("");
  const [sampleYear, setSampleYear] = useState(1);
  const [campus, setCampus] = useState(catalog.campus);
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  useEffect(() => {
    queueMicrotask(() => {
      setCampus(catalog.campus);
      setRatings({});
    });
  }, [catalog.campus]);
  const [visibleCount, setVisibleCount] = useState(12);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/planning/curricula?samples=1", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setSamples(data.samples);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage(t("Public examples unavailable.", "公开样表暂不可用。"));
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
    // Language changes do not restart public fetches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const categoryRules = programRequirements(plan, program?.id ?? "").filter(
    (r) =>
      !requirementCodes(r).length &&
      requirementSearch(r.title ?? "") &&
      requirementProgress(plan, r.id).state !== "satisfied",
  );
  const categoriesKey = JSON.stringify(
    categoryRules.map((r) => [r.id, r.title]),
  );
  const candidateScope = catalogScope + "|" + categoriesKey;
  const [categoryState, setCategoryState] = useState<{
    scope: string;
    rules: Record<
      string,
      {
        subject: string;
        number: string;
      }[]
    >;
  }>({ scope: "", rules: {} });
  useEffect(() => {
    const rows = JSON.parse(categoriesKey) as [string, string][];
    if (!rows.length) return;
    const controller = new AbortController();
    const titles = [...new Set(rows.map(([, title]) => title))];
    Promise.allSettled(
      titles.map(
        async (title) =>
          [
            title,
            await readRequirementCourses(
              title,
              catalog,
              fetchCatalogResource,
              controller.signal,
            ),
          ] as const,
      ),
    ).then((responses) => {
      if (controller.signal.aborted) return;
      const results = new Map(
        responses.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
      );
      setCategoryState({
        scope: candidateScope,
        rules: Object.fromEntries(
          rows.map(([id, title]) => [
            id,
            (results.get(title)?.courses ?? []).map((c) => ({
              subject: c.subject,
              number: c.catalogNumber,
            })),
          ]),
        ),
      });
    });
    return () => controller.abort();
  }, [categoriesKey, candidateScope, catalog]);
  const recommendationOptions = {
    preferredSubjects,
    ratingPriority,
    programId: program?.id ?? "",
    currentTerm,
    targetTerm,
    maxCredits,
    maxQuantitative,
    quantitativeSubjects: prefixes.split(/[ ,]+/),
    sample: samples.find((s) => s.id === sampleId),
    sampleYear,
    ratings,
    requirementCandidates:
      categoryState.scope === candidateScope ? categoryState.rules : {},
    catalogCredits:
      catalogState.scope === catalogScope ? catalogState.credits : {},
  };
  let rawResult: ReturnType<typeof recommendCourses> | null = null;
  let result: ReturnType<typeof recommendCourses> | null = null;
  try {
    rawResult = recommendCourses(plan, recommendationOptions);
    result = recommendCourses(plan, {
      ...recommendationOptions,
      eligibility: Object.fromEntries(
        rawResult.candidates.map((c) => [
          c.key,
          courseEligibility(
            plan,
            targetTerm,
            catalogState.scope === catalogScope
              ? catalogState.credits[c.key]?.description
              : undefined,
            c.subject,
            subjects,
          ),
        ]),
      ),
    });
  } catch {}
  const candidateCodes = [
    ...new Set([
      ...(rawResult?.candidates
        .slice(0, 60)
        .map((c) => c.subject + " " + c.number) ?? []),
      ...boardCourses(plan)
        .filter(
          (row) =>
            row.term === targetTerm &&
            row.course.kind === "course" &&
            row.course.subject &&
            row.course.number,
        )
        .map((row) => row.course.subject + " " + row.course.number),
    ]),
  ]
    .sort()
    .join(",");
  useEffect(() => {
    if (!candidateCodes) return;
    const controller = new AbortController();
    void Promise.allSettled(
      candidateCodes.split(",").map(async (code) => {
        const split = code.lastIndexOf(" ");
        const detail = await catalog.reader.read(
          {
            subject: code.slice(0, split),
            number: code.slice(split + 1),
            campus: catalog.campus,
            term: catalog.term,
          },
          controller.signal,
        );
        if (!controller.signal.aborted)
          setCatalogState((previous) => ({
            scope: catalogScope,
            credits: {
              ...(previous.scope === catalogScope ? previous.credits : {}),
              [code]: {
                min: detail.course.creditsMin,
                max: detail.course.creditsMax,
                title: detail.course.title,
                description: detail.course.description,
              },
            },
          }));
        return [
          code,
          {
            min: detail.course.creditsMin,
            max: detail.course.creditsMax,
            title: detail.course.title,
            description: detail.course.description,
          },
        ] as const;
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;
      setDetailsChecked(catalogScope + "|" + candidateCodes);
      setCatalogState((previous) => ({
        scope: catalogScope,
        credits: {
          ...(previous.scope === catalogScope ? previous.credits : {}),
          ...Object.fromEntries(
            results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
          ),
        },
      }));
    });
    return () => controller.abort();
  }, [candidateCodes, catalog, catalogScope]);
  async function lookupRatings() {
    if (!result) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ratingRequest(result.candidates, campus)),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15000),
        ]),
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      const next: Record<string, Rating> = {};
      for (const c of result.candidates.slice(0, 24)) {
        const metric = data.summaries?.[c.key]?.primary;
        if (
          metric &&
          ["SEI", "SSLE"].includes(metric.instrument) &&
          Number.isFinite(metric.score) &&
          Number.isFinite(metric.responseCount)
        )
          next[c.key] = {
            score: metric.score,
            responses: metric.responseCount,
            instrument: metric.instrument,
          };
      }
      if (controller.signal.aborted) return;
      setRatings(next);
      setMessage(
        Object.keys(next).length
          ? t("Ratings loaded for ", "已获取评分课程数：") +
              Object.keys(next).length
          : t(
              "No ratings available for these courses.",
              "这些课程暂无可用评分。",
            ),
      );
    } catch {
      if (!controller.signal.aborted)
        setMessage(
          t(
            "Ratings unavailable. Local ranking still works.",
            "评分暂不可用，本地排序仍可使用。",
          ),
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const ratingCodes =
    result?.candidates
      .slice(0, 24)
      .map((c) => c.key)
      .sort()
      .join(",") ?? "";
  const ratedScope = useRef(new Set<string>());
  useEffect(() => {
    const key = campus + "|" + ratingCodes;
    if (!ratingCodes || ratedScope.current.has(key)) return;
    ratedScope.current.add(key);
    void lookupRatings();
    // Stable identifier set controls automatic score refresh, not ranking order.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campus, ratingCodes]);
  return (
    <section
      className="min-w-0"
      data-compact={compact}
      data-analytics-area="planning_recommendations"
    >
      <div
        className={cn(
          "ui-components-planning-next-term-heading mb-6 flex items-center justify-between gap-6",
          compact && "mb-3.5",
        )}
      >
        <div>
          <h2
            className={cn(
              "m-[8px_0] text-section-title tracking-[-0.04em]",
              compact && "text-section-title",
            )}
          >
            {t("Course recommendations", "课程推荐")}
          </h2>
          <p
            className={cn(
              "text-control leading-[1.7] text-muted-foreground",
              compact && "text-meta",
            )}
          >
            {t(
              "Combine your remaining requirements, an official example, workload limits and course evaluations.",
              "结合剩余学业要求、官方样表、负担限制和课程评价。",
            )}
          </p>
        </div>
        <Iconify
          className={cn(
            "text-accent-foreground max-[600px]:hidden",
            compact && "hidden",
          )}
          iconify="lucide:sparkles"
          size={30}
        />
      </div>
      <div className="ui-components-planning-next-term-controls min-w-0 border-b border-border py-2 [&_[data-choice-select]]:cursor-pointer [&_[data-choice-select]]:border-0 [&_[data-choice-select]]:bg-transparent [&_[data-choice-select]]:px-1 [&_[data-choice-select]]:text-meta [&_[data-choice-select]]:font-semibold [&_[data-choice-select]]:text-primary [&_[data-choice-select]:hover]:bg-muted">
        <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
          {t("Planning program", "规划专业")}
          <ChoiceSelect
            value={program?.id ?? "manual"}
            onValueChange={(value) => setProgramId(value)}
          >
            <option value="manual">
              {t("Manual plan only", "仅手动规划")}
            </option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {[
                  p.title ?? p.code ?? t("Academic requirements", "学业要求"),
                  p.appliedVersion,
                  plan.documents.find((d) => d.id === p.documentId)?.auditMode,
                ]
                  .filter((v) => v && v !== "unknown")
                  .join(" · ")}
              </option>
            ))}
          </ChoiceSelect>
        </label>
      </div>
      {program &&
        !programRequirements(plan, program.id).some(
          (r) =>
            !/^unmatched courses$/i.test(r.title ?? "") &&
            (requirementCodes(r).length || requirementSearch(r.title ?? "")),
        ) && (
          <p
            className={cn(
              "ui-components-planning-next-term-notice p-[16px_0] text-control leading-[1.7] text-muted-foreground",
              compact && "text-meta",
            )}
          >
            {t(
              "This report contains the program heading only. Import Planned Standard with all requirements, or expand the program in Planned Expanded before printing.",
              "这份报告只包含专业标题。请补充含全部要求的 Planned Standard，或在 Planned Expanded 中展开此专业后打印。",
            )}
            <button
              className="mt-2.5 flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
              onClick={onReview}
            >
              {t("Import program requirements", "导入专业要求")}
            </button>
          </p>
        )}
      <div className="ui-components-planning-next-term-controls min-w-0 border-b border-border py-2 [&_[data-choice-select]]:cursor-pointer [&_[data-choice-select]]:border-0 [&_[data-choice-select]]:bg-transparent [&_[data-choice-select]]:px-1 [&_[data-choice-select]]:text-meta [&_[data-choice-select]]:font-semibold [&_[data-choice-select]]:text-primary [&_[data-choice-select]:hover]:bg-muted">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 text-meta text-muted-foreground">
          {t("Preferred subjects", "偏好科目")}
          <span className="order-last flex w-full flex-wrap gap-1 empty:hidden">
            {preferredSubjects.map((subject) => (
              <button
                className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 border-b border-foreground/30 px-1 text-meta font-semibold text-foreground hover:bg-muted hover:text-primary"
                type="button"
                aria-label={t("Remove subject ", "移除偏好科目 ") + subject}
                key={subject}
                onClick={() =>
                  setPreferredSubjects(
                    preferredSubjects.filter((item) => item !== subject),
                  )
                }
              >
                {subject}
                <Iconify iconify="lucide:x" size={12} />
              </button>
            ))}
          </span>
          <ChoiceSelect
            value=""
            aria-label={t("Add preferred subject", "添加偏好科目")}
            onValueChange={(value) => {
              if (value)
                setPreferredSubjects([
                  ...new Set([...preferredSubjects, value]),
                ]);
            }}
          >
            <option value="">
              {t("Choose subjects…", "选择感兴趣的科目…")}
            </option>
            {subjects
              .filter((subject) => !preferredSubjects.includes(subject.code))
              .map((subject) => (
                <option key={subject.code} value={subject.code}>
                  {subject.code} · {subject.title}
                </option>
              ))}
          </ChoiceSelect>
        </div>
        <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-meta font-medium">
          {t("Prioritize highly rated courses", "优先推荐高评分课程")}
          <Switch
            checked={ratingPriority}
            onCheckedChange={setRatingPriority}
          />
        </label>
      </div>
      {!result?.candidates.length && !!rawResult?.candidates.length && (
        <p role="status">
          {detailsChecked !== catalogScope + "|" + candidateCodes
            ? t(
                "Checking course details and prerequisite evidence. Courses with unresolved eligibility stay out of the automatic combination.",
                "正在核对课程详情与先修证据。条件尚未明确的课程暂不加入自动组合。",
              )
            : t(
                "No courses have confirmed prerequisite evidence for this semester. Check the requirements or change your preferences.",
                "当前没有满足本学期先修证据的候选课程。请核对要求或调整偏好。",
              )}
        </p>
      )}
      <section className="m-[12px_0_18px]">
        <button
          className="flex min-h-11 w-full cursor-pointer items-center gap-2 text-left text-meta font-semibold text-primary hover:bg-muted"
          type="button"
          aria-expanded={preferencesOpen}
          onClick={() => setPreferencesOpen(!preferencesOpen)}
        >
          <Iconify iconify="lucide:pencil" size={14} />
          {t("Semester, workload and ratings", "调整学期、负担与评分")}
          <Iconify
            iconify="lucide:chevron-down"
            size={14}
            className={cn("ml-auto", preferencesOpen && "rotate-180")}
          />
        </button>
        {preferencesOpen && (
          <>
            <div className="ui-components-planning-next-term-controls min-w-0 border-b border-border py-2 [&_[data-choice-select]]:cursor-pointer [&_[data-choice-select]]:border-0 [&_[data-choice-select]]:bg-transparent [&_[data-choice-select]]:px-1 [&_[data-choice-select]]:text-meta [&_[data-choice-select]]:font-semibold [&_[data-choice-select]]:text-primary [&_[data-choice-select]:hover]:bg-muted">
              <fieldset className="min-w-0 pb-4">
                <legend className="text-control font-semibold">
                  {t("Semesters and credits", "学期与学分")}
                </legend>
                <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                  {t("Current semester", "当前学期")}
                  <input
                    className="w-28 min-w-0 border-b border-foreground/40 bg-transparent px-1 py-2 text-right text-meta font-semibold text-foreground tabular-nums hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
                    value={currentTerm}
                    onChange={(e) => setCurrentTerm(e.target.value)}
                    placeholder="Autumn2026"
                  />
                </label>
                <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                  {t("Target semester", "目标学期")}
                  <input
                    className="w-28 min-w-0 border-b border-foreground/40 bg-transparent px-1 py-2 text-right text-meta font-semibold text-foreground tabular-nums hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
                    value={targetTerm}
                    onChange={(e) => setTargetTerm(e.target.value)}
                    placeholder="Spring2027"
                  />
                </label>
                <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                  {t("Credit ceiling", "学分上限")}
                  <input
                    className="w-16 min-w-0 border-b border-foreground/40 bg-transparent px-1 py-2 text-right text-meta font-semibold text-foreground tabular-nums hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
                    type="number"
                    min="1"
                    max="30"
                    value={maxCredits}
                    onChange={(e) => setMaxCredits(Number(e.target.value))}
                  />
                </label>
              </fieldset>
              <fieldset className="min-w-0 border-t border-border pt-2 pb-4">
                <legend className="pr-2 text-control font-semibold">
                  {t("Sample plan", "参考方案")}
                </legend>
                <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                  {t("Official sample (optional)", "官方样表（可选）")}
                  <ChoiceSelect
                    value={sampleId}
                    onValueChange={(value) => setSampleId(value)}
                  >
                    <option value="">
                      {t("No example selected", "未选择样表")}
                    </option>
                    {samples.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label ?? s.program}
                      </option>
                    ))}
                  </ChoiceSelect>
                </label>
                <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                  {t("Sample year", "样表年级")}
                  <ChoiceSelect
                    value={sampleYear}
                    onValueChange={(value) => setSampleYear(Number(value))}
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </ChoiceSelect>
                </label>
              </fieldset>
              <fieldset className="min-w-0 border-t border-border py-2">
                <legend className="pr-2 text-control font-semibold">
                  {t("Workload by subject", "按科目限制负担")}
                </legend>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 text-meta text-muted-foreground">
                  {t("Limit these prefixes", "限制这些课程前缀")}
                  <span className="order-last flex w-full flex-wrap gap-1 empty:hidden">
                    {prefixes
                      .split(" ")
                      .filter(Boolean)
                      .map((prefix) => (
                        <button
                          className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 border-b border-foreground/30 px-1 text-meta font-semibold text-foreground hover:bg-muted hover:text-primary"
                          key={prefix}
                          aria-label={
                            t("Remove prefix ", "移除科目前缀 ") + prefix
                          }
                          type="button"
                          onClick={() =>
                            setPrefixes(
                              prefixes
                                .split(" ")
                                .filter((p) => p !== prefix)
                                .join(" "),
                            )
                          }
                        >
                          {prefix}
                          <Iconify iconify="lucide:x" size={12} />
                        </button>
                      ))}
                  </span>
                  <ChoiceSelect
                    aria-label={t("Add subject prefix", "添加科目前缀")}
                    value=""
                    onValueChange={(v) => {
                      if (v)
                        setPrefixes(
                          [
                            ...new Set([
                              ...prefixes.split(" ").filter(Boolean),
                              v,
                            ]),
                          ].join(" "),
                        );
                    }}
                  >
                    <option value="">
                      {t("Choose a subject…", "选择科目…")}
                    </option>
                    {subjects
                      .filter((s) => !prefixes.split(" ").includes(s.code))
                      .map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.code} · {s.title}
                        </option>
                      ))}
                  </ChoiceSelect>
                </div>
                <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                  {t(
                    "Maximum courses with those prefixes",
                    "这些前缀的课程数量上限",
                  )}
                  <input
                    className="w-16 min-w-0 border-b border-foreground/40 bg-transparent px-1 py-2 text-right text-meta font-semibold text-foreground tabular-nums hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
                    type="number"
                    min="0"
                    max="8"
                    value={maxQuantitative}
                    onChange={(e) => setMaxQuantitative(Number(e.target.value))}
                  />
                </label>
              </fieldset>
            </div>
            <div
              className={cn(
                "ui-components-planning-next-term-notice p-[16px_0] text-control leading-[1.7] text-muted-foreground",
                compact && "text-meta",
              )}
            >
              {t(
                "Draft suggestions require prerequisite, session, seat and meeting-time checks. Prefix limits reflect your preference; evaluations do not measure difficulty. Unknown credits cannot enter the automatic combination.",
                "候选组合仍需核对先修、session、余位和上课时间。前缀限制由你设置；课程评价不等于难度。未知学分课程不进入自动组合。",
              )}
            </div>
            <div
              className={cn(
                "ui-components-planning-next-term-ratingBar mb-6 flex flex-wrap items-end gap-4",
                compact && "gap-2.5",
              )}
            >
              <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                {t("Evaluation campus", "评价校区")}
                <CampusSelect
                  locale={locale}
                  value={campus}
                  onValueChange={(value) => {
                    request.current?.abort();
                    setBusy(false);
                    setCampus(value);
                    setRatings({});
                    setMessage("");
                  }}
                />
              </label>
              <button
                disabled={busy || !result?.candidates.length}
                onClick={() => void lookupRatings()}
                className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
              >
                {busy
                  ? t("Loading…", "加载中…")
                  : t("Load ratings for top 24", "查询前 24 门的评分")}
              </button>
              <p className="min-w-45 [flex:1] text-meta leading-[1.6] text-muted-foreground">
                {t(
                  "Sends only those course codes and campus to this site's evaluation service.",
                  "仅向本站评价服务发送这些课程代码和校区。",
                )}
              </p>
            </div>
          </>
        )}
      </section>
      {message && <p role="status">{message}</p>}
      {!result ? (
        <p role="alert">
          {t(
            "Use semester labels such as Autumn2026 and choose a later target; check workload limits.",
            "请使用 Autumn2026 格式，目标须晚于当前学期，并检查负担限制。",
          )}
        </p>
      ) : (
        <>
          <div className="ui-components-planning-next-term-bundle mb-3 grid gap-3 border-y border-[#e5ca88] bg-[#fff7e1] p-4">
            <div>
              <h3 className="m-[0_0_8px] text-card-title">
                {t("Draft combination", "候选组合")}
              </h3>
              <strong className="text-page-title tracking-[-0.04em]">
                {result.credits} / {maxCredits} {t("credits", "学分")}
              </strong>
              <p className="m-[8px_0_0] text-meta leading-[1.8]">
                {t(
                  `Includes ${result.existingCredits} credits already in this semester.`,
                  `已包含该学期现有 ${result.existingCredits} 学分。`,
                )}
              </p>
              {result.unresolvedExisting > 0 && (
                <p
                  className="m-[8px_0_0] text-meta leading-[1.8]"
                  role="status"
                >
                  {t(
                    "Resolve unknown or variable credits already in this semester to calculate a bounded combination.",
                    "请先明确该学期已有的未知或浮动学分，以计算符合上限的组合。",
                  )}
                </p>
              )}
              <p className="m-[8px_0_0] text-meta leading-[1.8]">
                {result.bundle.map((c) => c.key).join(" · ") ||
                  t(
                    "No additional combination fits the current evidence and limits.",
                    "当前依据与上限下没有可追加的组合。",
                  )}
              </p>
            </div>
            <button
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
              disabled={!result.bundle.length}
              onClick={() => apply(result!.bundle, targetTerm)}
            >
              <Iconify iconify="lucide:plus" size={16} />
              {t("Add combination to board", "将组合加入看板")}
            </button>
          </div>
          <div className="ui-components-planning-next-term-cards min-w-0 divide-y divide-border">
            {result.candidates.slice(0, visibleCount).map((c) => (
              <article
                key={c.key}
                className="ui-components-planning-next-term-card flex min-w-0 flex-col gap-2 py-4"
              >
                <div className="flex justify-between gap-3">
                  <h3 className="m-0 text-card-title tracking-[-0.02em]">
                    {inspect ? (
                      <button
                        className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-0 text-left text-foreground transition-colors [border:0] hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55 [&:hover]:text-accent-foreground [&:hover]:underline"
                        onClick={() => inspect(c)}
                      >
                        {c.key}
                      </button>
                    ) : (
                      c.key
                    )}
                  </h3>
                  <span className="text-meta whitespace-nowrap text-accent-foreground">
                    {Math.round(c.score)} {t("points", "分")}
                  </span>
                </div>
                {catalogState.scope === catalogScope &&
                  catalogState.credits[c.key]?.title && (
                    <p
                      className={cn(
                        "ui-components-planning-next-term-courseTitle m-[8px_0] text-control leading-[1.5] text-muted-foreground",
                        compact && "m-[5px_0] text-meta",
                      )}
                    >
                      {catalogState.credits[c.key].title}
                    </p>
                  )}
                <strong className="text-meta text-muted-foreground">
                  {c.credits === null
                    ? t(
                        "Credits pending lookup or selection",
                        "学分待查询或选择",
                      )
                    : `${c.credits} ${t("credits", "学分")}`}
                </strong>
                <ul className="m-0 [flex:1] pl-4 text-meta leading-[1.8] text-muted-foreground">
                  {c.ruleIds.length > 0 && (
                    <li>
                      {t(
                        "Matches a remaining degree requirement",
                        "匹配尚未完成的学业要求",
                      )}
                    </li>
                  )}
                  {c.unreviewed && (
                    <li>
                      {t("Imported requirement option", "导入报告中的可选课程")}
                    </li>
                  )}
                  {c.sample && (
                    <li>
                      {c.sampleMatch
                        ? t(
                            "Matches the selected sample semester",
                            "匹配所选样表学期",
                          )
                        : t(
                            "Appears elsewhere in the sample",
                            "出现在样表其他学期",
                          )}
                    </li>
                  )}
                  {c.planned && (
                    <li>
                      {t(
                        "Appears in your planned observations",
                        "已出现在计划课程记录中",
                      )}
                    </li>
                  )}
                  {c.eligibility === "conditional" && (
                    <li>
                      {t(
                        "Requires successful completion of your current prerequisite",
                        "需先通过当前正在修读的先修课",
                      )}
                    </li>
                  )}
                  {c.conflict && (
                    <li>
                      {t(
                        "Conflicting observations; excluded from combination",
                        "记录存在冲突，未加入自动组合",
                      )}
                    </li>
                  )}
                  <li>
                    {c.rating
                      ? `${c.rating.instrument} ${c.rating.score.toFixed(2)} / 5 · n=${c.rating.responses}`
                      : t("Evaluation unknown", "评分未知")}
                  </li>
                </ul>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
                    data-analytics-action="planning_recommendation_apply"
                    onClick={() => apply([c], targetTerm)}
                  >
                    <Iconify iconify="lucide:plus" size={15} />
                    {t("Add draft", "加入草稿")}
                  </button>
                  <a
                    className="inline-flex items-center gap-1 text-meta text-accent-foreground"
                    href={
                      courseSearchHref({
                        subject: c.subject,
                        number: c.number,
                        kind: "course",
                        credits: c.credits,
                        status: "planned",
                        page: null,
                      }) ?? undefined
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Check course / sessions", "核对课程 / sessions")}
                    <Iconify iconify="lucide:arrow-up-right" size={13} />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {result && result.candidates.length > visibleCount && (
        <button
          onClick={() => setVisibleCount((n) => n + 12)}
          className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
        >
          {t("Show more courses", "显示更多课程")}
        </button>
      )}
      <details className="mt-6 pt-5 [border-top:1px_solid_var(--line)]">
        <summary className="cursor-pointer text-meta">
          {t("Scoring and evidence", "排序与依据")}
        </summary>
        <p
          className={`leading-[1.7] text-muted-foreground ${compact ? "text-meta" : "text-control"}`}
        >
          {t(
            "Reviewed requirement option +45; unreviewed option +15; matching sample semester +25, another sample semester +8; existing planned course +10; preferred subject +25; evaluation 0–40 when prioritized, otherwise 0–15 using (score × responses + 3.6 × 20) / (responses + 20); conflicting observations −20. Missing ratings receive a neutral ranking baseline and remain labelled unknown. Instruments are never pooled. A 128-state beam search proposes a workload-limited combination; it does not guarantee the optimum or degree applicability.",
            "已核对要求可选课 +45；未核对候选 +15；对应样表学期 +25，其他样表学期 +8；已有计划记录 +10；偏好科目 +25；评价优先时计 0–40 分，否则计 0–15 分，按 (评分 × 回答数 + 3.6 × 20) / (回答数 + 20) 收缩后排序；记录冲突 −20。缺失评价使用中性排序基准，仍显示未知。不同评价工具不混合。保留 128 个状态的束搜索提供受负担限制的组合，不保证全局最优或毕业适用性。",
          )}
        </p>
        <p
          className={`leading-[1.7] text-muted-foreground ${compact ? "text-meta" : "text-control"}`}
        >
          {t(
            "Samples are pending human review, may omit GE or electives, and have not been matched to your Applied Version. Choose the relevant document with your advisor.",
            "样表尚待人工核对，可能省略通识或选修，且尚未与你的 Applied Version 匹配。请和顾问选择适用文件。",
          )}
        </p>
        {samples.find((s) => s.id === sampleId) && (
          <a
            className="mr-4 text-meta text-accent-foreground"
            href={samples.find((s) => s.id === sampleId)!.url}
            target="_blank"
            rel="noreferrer"
          >
            {t("Open selected official source", "打开所选官方来源")}
          </a>
        )}
        <button
          onClick={onReview}
          className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
        >
          {t("View imported reports", "查看导入报告")}
        </button>
      </details>
    </section>
  );
}
