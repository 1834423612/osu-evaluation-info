"use client";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { Switch } from "@/components/ui/switch";
import { CampusLabel } from "@/components/ui/campus-label";
import { termOrder } from "@/lib/planning/schedule";
import { semesterCatalogCode } from "@/lib/planning/simulation";
import { useNextTermSource } from "./next-term-source";
import { cn } from "@/lib/utils";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { Iconify } from "@/components/ui/icons";
import { type Plan } from "@/lib/planning/model";
import {
  recommendCourses,
  ratingRequest,
  type Rating,
  type PlanningCandidate,
  type RecommendationOptions,
} from "@/lib/planning/recommendation";
import { text, type Locale } from "@/lib/i18n";
import { runSimulation } from "@/lib/planning/simulation-client";
import { availabilityStore } from "@/lib/catalog/availability-store";
import {
  explainTermChoice,
  orderCandidates,
} from "@/lib/planning/recommendation-bundles";
import {
  courseRating,
  evaluationTerm,
} from "@/lib/planning/recommendation-rating";
import {
  checkTermSections,
  termCatalogOptions,
  recheckTermSections,
  type TermSectionPreview,
  manualOfferingIdentity,
  verifyManualOfferings,
} from "@/lib/planning/next-term-sections";
import {
  createPlanningCatalog,
  matchesOffering,
} from "@/lib/planning/course-catalog";
import { referenceCareers } from "@/lib/planning/reference-model";
import {
  planningPrograms,
  progressProgram,
  programRequirements,
  requirementCodes,
} from "@/lib/planning/programs";
import { readRequirementCourses } from "@/lib/planning/requirement-catalog";
import { auditChoice } from "./audit-identity";
import { requirementCatalogFilter } from "@/lib/planning/requirement-search";
import { requirementProgress } from "@/lib/planning/snapshots";
import { fetchCatalogMetadata } from "@/lib/catalog/browser-transport";
import {
  boardCourses,
  nextSemester,
  currentSemester,
  semesterCampus,
  semesterLabel,
} from "@/lib/planning/workspace";
export function NextTerm({
  initialProgram,
  onProgram,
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
  apply: (
    items: PlanningCandidate[],
    term: string,
    options: RecommendationOptions,
  ) => void;
  onReview: () => void;
  initialTarget?: string;
  initialProgram?: string;
  onProgram?: (id: string | undefined) => void;
  onTargetChange?: (term: string) => void;
  compact?: boolean;
  inspect?: (course: { subject: string; number: string }) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [programId, setProgramId] = useState(initialProgram ?? "");
  const programs = useMemo(() => planningPrograms(plan), [plan]);
  const references = programs.filter((p) => p.reference);
  const program = useMemo(() => {
    if (programId === "manual") return undefined;
    const selected = programs.find((p) => p.id === programId);
    if (selected) return selected;
    const preferred = progressProgram(plan, undefined, programs);
    // Multiple unselected public versions require an explicit choice.
    if (
      preferred?.reference &&
      !preferred.studyGoal &&
      programs.filter((p) => p.reference).length > 1
    )
      return undefined;
    return preferred;
  }, [plan, programId, programs]);
  const [currentTerm, setCurrentTerm] = useState(currentSemester);
  const [localTarget, setLocalTarget] = useState(nextSemester);
  const targetTerm = initialTarget ?? localTarget;
  const setTargetTerm = onTargetChange ?? setLocalTarget;
  const [reader] = useState(() => createPlanningCatalog(fetchCatalogMetadata));
  const campus = semesterCampus(plan, targetTerm);
  const term = /^(Autumn|Spring|Summer)20\d{2}$/.test(targetTerm)
    ? semesterCatalogCode(targetTerm)
    : "";
  const [career, setCareer] = useState("Undergraduate");
  const careerKey =
    career === "Law"
      ? "Law"
      : Object.entries(referenceCareers).find(
          ([, label]) => label === career,
        )?.[0];
  const catalog = useMemo(
    () => ({ campus, term, reader }),
    [campus, term, reader],
  );
  const catalogScope = [campus, term, career, program?.id ?? "manual"].join(
    "|",
  );
  const [catalogState, setCatalogState] = useState<{
    scope: string;
    credits: Record<
      string,
      {
        min: number;
        max: number;
        title?: string;
        description?: string;
        identity?: string;
      }
    >;
  }>({ scope: "", credits: {} });
  const [maxCredits, setMaxCredits] = useState(15);
  const [maxQuantitative, setMaxQuantitative] = useState(2);
  const [prefixes, setPrefixes] = useState("MATH STAT PHYSICS CHEM CSE");
  const [preferredSubjects, setPreferredSubjects] = useState<string[]>([]);
  const [ratingPriority, setRatingPriority] = useState(true);
  const [preferVerifiedWorkload, setPreferVerifiedWorkload] = useState(false);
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
    if (!catalog.term) return;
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
  const [sampleId, setSampleId] = useState("");
  const [sampleYear, setSampleYear] = useState(1);
  const reference = useNextTermSource(program, plan, campus, sampleId);
  const { source, samples, selected, example } = reference;
  const firstYear = Number(currentSemester().slice(-4)) - 2;
  const semesters = [
    ...new Set([
      currentTerm,
      targetTerm,
      ...plan.schedule.terms,
      ...Array.from({ length: 8 }, (_, i) =>
        ["Spring", "Summer", "Autumn"].map(
          (season) => season + (firstYear + i),
        ),
      ).flat(),
    ]),
  ]
    .filter((value) => /^(Spring|Summer|Autumn)20\d{2}$/.test(value))
    .sort(termOrder);
  const ratingScope = [catalogScope, source?.catalog.publication].join("|");
  const [ratingState, setRatingState] = useState<{
    scope: string;
    values: Record<string, Rating>;
    requested: string[];
  }>();
  const activeRatings =
    ratingState?.scope === ratingScope ? ratingState : undefined;
  const ratings = activeRatings?.values ?? {};
  const requested = new Set(activeRatings?.requested);
  const [page, setPage] = useState<{ scope: string; count: number }>();
  const pageSize = page?.scope === catalogScope ? page.count : 60;
  const [visibleCount, setVisibleCount] = useState(12);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    request.current?.abort();
    queueMicrotask(() => {
      setRatingState(undefined);
      setMessage("");
      setBusy(false);
      setVisibleCount(12);
    });
    return () => request.current?.abort();
  }, [ratingScope]);
  const categoryRules =
    program?.reference || !term
      ? []
      : programRequirements(plan, program?.id ?? "").filter(
          (r) =>
            !r.referenceRule &&
            plan.documents.find((d) => d.id === r.documentId)?.source ===
              "manual" &&
            !requirementCodes(r, plan).length &&
            requirementCatalogFilter(r.title ?? "") &&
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
              fetchCatalogMetadata,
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
            termCatalogOptions(results.get(title)?.courses ?? [], {
              ...catalog,
              career,
            }),
          ]),
        ),
      });
    });
    return () => controller.abort();
  }, [categoriesKey, candidateScope, catalog, career]);
  const recommendationOptions = {
    preferredSubjects,
    preferVerifiedWorkload: !!source && preferVerifiedWorkload,
    manualCatalog: program?.reference
      ? undefined
      : { campus, subjects, career: careerKey },
    ratingPriority,
    programId: program?.id ?? "",
    currentTerm,
    targetTerm,
    maxCredits,
    maxQuantitative,
    quantitativeSubjects: prefixes.split(/[ ,]+/),
    source,
    example,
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
    if (program?.reference) {
      if (source && term && source.catalog.terms.includes(term))
        result = recommendCourses(plan, recommendationOptions);
    } else {
      rawResult = recommendCourses(plan, {
        ...recommendationOptions,
        manualCatalog: undefined,
      });
      result = recommendCourses(plan, recommendationOptions);
    }
  } catch {}
  const candidateCodes =
    program?.reference || !term
      ? ""
      : [
          ...new Set([
            ...(rawResult
              ? orderCandidates(rawResult.candidates)
                  .slice(0, pageSize)
                  .map((c) => c.subject + " " + c.number)
              : []),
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
        const course = detail.course;
        if (
          !course.description ||
          !matchesOffering(
            {
              term: catalog.term,
              campus: catalog.campus,
              career,
              subject: code.slice(0, split),
              number: code.slice(split + 1),
            },
            course,
          )
        )
          throw Error("catalog_mismatch");
        return [
          code,
          {
            identity: manualOfferingIdentity(course),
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
      setCatalogState({
        scope: catalogScope,
        credits: {
          ...Object.fromEntries(
            results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
          ),
        },
      });
    });
    return () => controller.abort();
  }, [candidateCodes, catalog, catalogScope, career]);
  const verifying = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const selectionKey = JSON.stringify([
    catalogScope,
    preferVerifiedWorkload,
    detailsChecked,
    categoryState,
    subjects,
    targetTerm,
    currentTerm,
    preferredSubjects,
    maxCredits,
    maxQuantitative,
    prefixes,
    ratingPriority,
    ratings,
    sampleId,
    sampleYear,
  ]);
  const scope = useMemo(
    () => ({ plan, source, selectionKey }),
    [plan, source, selectionKey],
  );
  const [checked, setChecked] = useState<{
    scope: typeof scope;
    value: TermSectionPreview;
  }>();
  const preview = checked?.scope === scope ? checked.value : undefined;
  const chosen = preview?.selected;
  const first = result?.bundles[0];
  const why =
    first && result ? explainTermChoice(first, result.bundles) : undefined;
  const factorNames = {
    progress: t("Requirement progress", "要求进度"),
    scarcity: t("Requirements with few alternatives", "备选有限的要求"),
    support: t("Linked courses", "联动课程"),
    credits: t("Credits", "学分"),
    requirement: t("Requirement fit", "要求匹配"),
    sample: t("Sample sequence", "样表顺序"),
    planned: t("Already planned", "已有计划"),
    subject: t("Preferred subject", "偏好科目"),
    conflict: t("Conflicting information", "记录冲突"),
  };
  useLayoutEffect(
    () => () => {
      verifying.current?.abort();
    },
    [scope],
  );
  function services(signal: AbortSignal) {
    return {
      signal,
      reader: createPlanningCatalog((url, init) =>
        fetchCatalogMetadata(url, {
          ...init,
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        }),
      ),
      availability: availabilityStore,
      simulate: runSimulation,
      async readKnowledge(url: string, signal: AbortSignal) {
        const response = await fetch(url, {
          signal,
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        if (!response.ok) throw Error("knowledge_unavailable");
        return response.json();
      },
    };
  }
  async function checkSections(inspectBundle?: string[]) {
    if (verifying.current || !result?.bundle.length) return;
    const controller = new AbortController();
    verifying.current = controller;
    setChecking(true);
    setMessage(
      t(
        "Checking meeting times and current seats…",
        "正在核对上课时间与最新余位…",
      ),
    );
    try {
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(45000),
      ]);
      const value = await checkTermSections(plan, recommendationOptions, {
        ...services(signal),
        inspectBundle,
      });
      signal.throwIfAborted();
      if (inspectBundle && !value.selected) {
        setMessage(
          value.attempts.some((a) => a.status === "conflict")
            ? t(
                "The alternative conflicts with your timetable. Your draft is unchanged.",
                "备选与课表冲突，已保留原草稿。",
              )
            : t(
                "Times or seats for the alternative remain unverified. Your draft is unchanged.",
                "备选班次时间或余位待核，已保留原草稿。",
              ),
        );
        return;
      }
      setChecked({ scope, value });
      setMessage("");
    } catch {
      if (!controller.signal.aborted)
        setMessage(
          t(
            "Could not finish checking sections. Try again.",
            "未能完成班次核对，请重试。",
          ),
        );
    } finally {
      if (verifying.current === controller) {
        verifying.current = null;
        setChecking(false);
        if (controller.signal.aborted) setMessage("");
      }
    }
  }
  async function addChecked(items: PlanningCandidate[], checkedBundle = false) {
    if (verifying.current || !items.length) return;
    if (program?.reference && !source) return;
    const c = new AbortController();
    verifying.current = c;
    setChecking(true);
    setMessage(t("Rechecking the published catalog…", "正在复核已发布目录…"));
    try {
      const signal = AbortSignal.any([c.signal, AbortSignal.timeout(45000)]);
      const confirmed =
        checkedBundle && preview
          ? await recheckTermSections(
              plan,
              recommendationOptions,
              services(signal),
              preview,
            )
          : items;
      if (program?.reference) await reference.verify(signal);
      else if (!checkedBundle)
        await verifyManualOfferings(
          plan,
          recommendationOptions,
          items,
          services(signal),
        );
      signal.throwIfAborted();
      apply(confirmed, targetTerm, recommendationOptions);
      setMessage("");
    } catch {
      if (!c.signal.aborted) {
        setMessage(
          t(
            "The catalog or plan changed, or verification was unavailable. Review the refreshed options.",
            "目录或方案有变，或暂时无法核验，请检查刷新的选项。",
          ),
        );
        setChecked(undefined);
        if (program?.reference) reference.retry();
      }
    } finally {
      if (verifying.current === c) {
        verifying.current = null;
        setChecking(false);
        if (c.signal.aborted) setMessage("");
      }
    }
  }
  async function lookupRatings() {
    if (!result) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const body = ratingRequest(result.candidates, campus, requested);
      const response = await fetch("/api/evaluations", {
        method: "POST",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15000),
        ]),
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      const next: Record<string, Rating> = {};
      for (const c of body.courses) {
        const metric = courseRating(
          data.summaries?.[c.id],
          c.id,
          campus,
          targetTerm,
        );
        if (metric) next[c.id] = metric;
      }
      if (controller.signal.aborted) return;
      if (request.current !== controller) return;
      setRatingState({
        scope: ratingScope,
        values: { ...ratings, ...next },
        requested: [...requested, ...body.courses.map((c) => c.id)],
      });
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
  const referenceStatus = program?.reference
    ? reference.loading
      ? t(
          "Checking the selected version and offerings…",
          "正在核对所选版本和开班信息…",
        )
      : reference.failed || !source
        ? t(
            "Cannot verify this program version. No draft was created.",
            "当前无法核验专业版本，未生成组合。",
          )
        : source.catalog.status !== "published" ||
            (term && !source.catalog.terms.includes(term))
          ? t(
              "No published catalog for this term and campus. Select another target semester.",
              "所选校区和学期暂无已发布目录，请切换目标学期。",
            )
          : !result &&
              term &&
              maxCredits >= 1 &&
              maxCredits <= 30 &&
              targetTerm !== currentTerm
            ? t(
                "Check the version, campus, semester order and workload limits.",
                "请核对版本、校区、学期顺序和负担上限。",
              )
            : ""
    : "";
  return (
    <section
      className="min-w-0"
      data-telemetry-private=""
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
              "Preview a term using confirmed offerings, remaining options and your workload limits.",
              "按目标学期开班、备选课程和负担上限预览组合。",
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
            aria-label={t("Planning program", "规划专业")}
            value={program?.id ?? "manual"}
            onValueChange={(value) => {
              setSampleId("");
              setProgramId(value);
              if (value !== "manual") onProgram?.(value);
            }}
          >
            <option value="manual">
              {t("Manual plan only", "仅手动规划")}
            </option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {auditChoice(plan, p, locale, true)}
              </option>
            ))}
          </ChoiceSelect>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-meta text-muted-foreground">
        <strong className="text-foreground">
          {semesterLabel(targetTerm, locale)}
        </strong>
        <CampusLabel value={campus} locale={locale} />
        {program?.reference ? (
          <span>
            {program.reference.label} · {program.reference.edition}
          </span>
        ) : (
          <ChoiceSelect
            aria-label={t("Academic career", "课程层次")}
            value={career}
            onValueChange={setCareer}
          >
            {["Undergraduate", "Graduate", "Professional", "Law"].map(
              (value, i) => (
                <option key={value} value={value}>
                  {t(value, ["本科", "研究生", "专业学位", "法律"][i])}
                </option>
              ),
            )}
          </ChoiceSelect>
        )}
      </div>
      {!program && references.length > 1 && (
        <p className="text-meta text-muted-foreground">
          {t(
            "Select a program version above. No versions are combined.",
            "请在上方选择一个专业版本，不会混用多个版本。",
          )}
        </p>
      )}
      {program &&
        !program.reference &&
        !programRequirements(plan, program.id).some(
          (r) =>
            !/^unmatched courses$/i.test(r.title ?? "") &&
            (requirementCodes(r, plan).length ||
              requirementCatalogFilter(r.title ?? "")),
        ) && (
          <p
            className={cn(
              "ui-components-planning-next-term-notice p-[16px_0] text-control leading-[1.7] text-muted-foreground",
              compact && "text-meta",
            )}
          >
            {t(
              "No courses could be matched to these requirements. Check the report and expand all requirements before printing.",
              "没有匹配到可推荐课程。请核对报告，打印前展开所有毕业要求。",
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
          {t(
            "Use comparable instructor ratings to break section ties",
            "班次条件相同时，优先参考可比教师评价",
          )}
          <Switch
            checked={ratingPriority}
            onCheckedChange={setRatingPriority}
          />
        </label>
        {source && (
          <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-meta font-medium">
            {t(
              "Prefer sections with fewer documented weekly hours",
              "班次核对时优先选择已核实周负担较低的班次",
            )}
            <Switch
              checked={preferVerifiedWorkload}
              onCheckedChange={setPreferVerifiedWorkload}
            />
          </label>
        )}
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
      {!!rawResult && rawResult.candidates.length > pageSize && (
        <button
          className="min-h-11 text-control text-primary"
          type="button"
          onClick={() => setPage({ scope: catalogScope, count: pageSize + 60 })}
        >
          {t("Check the next 60 catalog options", "核对接下来的 60 门目录候选")}
        </button>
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
                  <ChoiceSelect
                    aria-label={t("Current semester", "当前学期")}
                    value={currentTerm}
                    onValueChange={setCurrentTerm}
                  >
                    {semesters.map((value) => (
                      <option key={value} value={value}>
                        {semesterLabel(value, locale)}
                      </option>
                    ))}
                  </ChoiceSelect>
                </label>
                <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                  {t("Target semester", "目标学期")}
                  <ChoiceSelect
                    aria-label={t("Target semester", "目标学期")}
                    value={targetTerm}
                    onValueChange={setTargetTerm}
                  >
                    {semesters.map((value) => (
                      <option key={value} value={value}>
                        {semesterLabel(value, locale)}
                      </option>
                    ))}
                  </ChoiceSelect>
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
              {program?.reference && (
                <fieldset className="min-w-0 border-t border-border pt-2 pb-4">
                  <legend className="pr-2 text-control font-semibold">
                    {t("Sample plan", "参考方案")}
                  </legend>
                  <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                    {t("Official sample (optional)", "官方样表（可选）")}
                    <ChoiceSelect
                      aria-label={t(
                        "Official sample (optional)",
                        "官方样表（可选）",
                      )}
                      disabled={!samples.length}
                      value={selected?.id ?? ""}
                      onValueChange={(value) => setSampleId(value)}
                    >
                      <option value="">
                        {t("No example selected", "未选择样表")}
                      </option>
                      {samples.map((s) => (
                        <option key={s.id} value={s.id}>
                          {[s.title, s.focus, s.year, s.campus]
                            .filter(Boolean)
                            .join(" · ")}
                        </option>
                      ))}
                    </ChoiceSelect>
                  </label>
                  <label className="flex min-h-10 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta text-muted-foreground">
                    {t("Sample year", "样表年级")}
                    <ChoiceSelect
                      disabled={!selected}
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
                  <p
                    className="my-1 text-meta text-muted-foreground"
                    role="status"
                  >
                    {reference.sampleFailed
                      ? t(
                          "Examples unavailable. Ranking uses the program only.",
                          "示例不可用，排序仅依据专业要求。",
                        )
                      : reference.sampleLoading
                        ? t("Loading examples…", "正在读取示例…")
                        : !samples.length
                          ? t(
                              "No published examples match this program.",
                              "未找到适用于该专业的已发布示例。",
                            )
                          : selected?.verifiedVersion
                            ? t(
                                "Matched to the selected version. The example affects order only.",
                                "已匹配所选版本。示例仅影响排序。",
                              )
                            : t(
                                "The audit version is unverified. An example can change order only, never requirements or credits.",
                                "审核版本尚未核实。示例只影响排序，不生成毕业要求或学分。",
                              )}
                  </p>
                </fieldset>
              )}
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
                {t("Evaluation campus", "评价校区")}{" "}
                <CampusLabel value={campus} locale={locale} />
              </label>
              <button
                disabled={
                  busy ||
                  checking ||
                  !result?.candidates.some((c) => !requested.has(c.key))
                }
                onClick={() => void lookupRatings()}
                className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
              >
                {busy
                  ? t("Loading…", "加载中…")
                  : requested.size
                    ? t("Load more ratings", "查询更多评分")
                    : t("Load up to 24 ratings", "查询最多 24 门的评分")}
              </button>
              <p className="min-w-45 [flex:1] text-meta leading-[1.6] text-muted-foreground">
                {requested.size > 0 &&
                  t(
                    `Checked ${requested.size} courses. `,
                    `已查询 ${requested.size} 门。 `,
                  )}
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
      {referenceStatus ? (
        <p role="status" className="text-control text-muted-foreground">
          {referenceStatus}{" "}
          {reference.failed && (
            <button className="min-h-11 text-primary" onClick={reference.retry}>
              {t("Retry", "重试")}
            </button>
          )}
        </p>
      ) : !result ? (
        <p role="alert">
          {t(
            "Use semester labels such as Autumn2026 and choose a later target; check workload limits.",
            "请使用 Autumn2026 格式，目标须晚于当前学期，并检查负担限制。",
          )}
        </p>
      ) : (
        <>
          {result.blockedByExisting && !result.unresolvedExisting ? (
            <p
              role="status"
              data-existing-conflict
              className="mb-2 text-control text-warning"
            >
              {result.conflict
                ? (() => {
                    const { code, kind, detail, strict } = result.conflict;
                    if (kind === "missing")
                      return t(
                        `The catalog could not verify the enrollment rules for ${code} in this semester and campus. Check the course or move it before adding recommendations.`,
                        `课程目录无法核实 ${code} 在该学期、校区的选课条件。请核对或移走这门课后再添加推荐。`,
                      );
                    if (kind === "review")
                      return t(
                        `The planner cannot verify this condition for ${code}. Review it before scheduling other courses manually. ${detail}`,
                        `系统无法自动验证已排课程 ${code} 的以下条件。请核对后手动排课。${detail}`,
                      );
                    if (strict)
                      return t(
                        `Complete ${detail} before the semester you take ${code}. Check your record or move ${code} to a later semester.`,
                        `须在选修 ${code} 的学期之前修完 ${detail}。请核对修读记录，或将 ${code} 移至之后的学期。`,
                      );
                    if (kind === "standing")
                      return t(
                        `${code} requires ${detail} credits before this semester.`,
                        `${code} 要求在本学期开始前已修满 ${detail} 学分。`,
                      );
                    if (kind === "duplicate")
                      return t(
                        `Check the exclusion between ${code} and ${detail}.`,
                        `请核对 ${code} 与 ${detail} 的排他条件。`,
                      );
                    return t(
                      `Check prerequisites or concurrent enrollment for ${code} (${detail}).`,
                      `请核对 ${code} 的先修或同修条件（${detail}）。`,
                    );
                  })()
                : t(
                    "Check the requirements and workload of scheduled courses before adding more. ",
                    "请核对已排课程的选课条件和负荷上限后再添加。",
                  ) + result.locked.join(" · ")}
            </p>
          ) : (
            program?.reference &&
            !result.candidates.length &&
            !result.unresolvedExisting && (
              <p role="status" className="text-control">
                {t(
                  "No confirmed, eligible offerings for this version. Check electives, prerequisites and the target semester.",
                  "该版本没有可确认且满足条件的开班，请核对选修范围、先修条件和目标学期。",
                )}
              </p>
            )
          )}
          <div className="ui-components-planning-next-term-bundle mb-3 grid gap-3 border-y border-[#e5ca88] bg-[#fff7e1] p-4">
            <div>
              <h3 className="m-[0_0_8px] text-card-title">
                {t("Draft combination", "候选组合")}
              </h3>
              <strong className="text-page-title tracking-[-0.04em]">
                {chosen?.credits ?? result.credits} / {maxCredits}{" "}
                {t("credits", "学分")}
              </strong>
              <p className="m-[8px_0_0] text-meta leading-[1.8]">
                {t(
                  `Includes ${result.existingCredits} credits already in this semester.`,
                  `已包含该学期现有 ${result.existingCredits} 学分。`,
                )}
              </p>
              {result.campusReview.length > 0 && (
                <p
                  role="status"
                  data-campus-review=""
                  className="my-2 text-control"
                >
                  {result.campusReview.includes("campus_transfer") &&
                    t(
                      "Confirm approval to transfer to Columbus before enrolling. ",
                      "选课前请核实转到 Columbus 主校的批准状态。",
                    )}
                  {result.campusReview.includes("program_admission") &&
                    t(
                      "Confirm admission to your program separately.",
                      "专业准入资格需另行核实。",
                    )}
                </p>
              )}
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
                {(chosen?.items ?? result.bundle)
                  .map((c) => c.key)
                  .join(" · ") ||
                  t(
                    "No additional combination fits the current evidence and limits.",
                    "当前依据与上限下没有可追加的组合。",
                  )}
              </p>
              {result.draftLimitReached && (
                <p className="text-meta">
                  {t(
                    "Drafts hold up to 24 additions.",
                    "每次草稿最多新增 24 门课。",
                  )}
                </p>
              )}
              {(result.report.limitedBy.length > 0 || preview?.limited) && (
                <p className="text-meta">
                  {t(
                    "Only part of the search was checked. Other combinations may fit.",
                    "仅检查了部分组合，仍可能有其他可行选择。",
                  )}
                </p>
              )}
              {preview && (
                <p
                  role="status"
                  data-term-section-result={preview.status}
                  className="mt-2 text-control"
                >
                  {chosen
                    ? t(
                        "Meeting times fit and seats were open at the last check. Adding a draft keeps your current sections.",
                        "上次核对时上课时间可排开且有余位。加入草稿会保留当前班次。",
                      )
                    : preview.attempts.length &&
                        preview.attempts.every((a) => a.status === "conflict")
                      ? t(
                          "The checked combinations conflict. Review your fixed classes and blocked times.",
                          "已核对组合存在时间冲突，请检查固定班次和禁排时段。",
                        )
                      : t(
                          "No combination confirmed yet. Check missing sections, times or seat information and retry.",
                          "尚未确认组合。请检查缺失的班次、上课时间或余位后重试。",
                        )}
                  {preview.classes && (
                    <span className="block break-words">
                      {preview.classes.join(" · ")}
                    </span>
                  )}
                  {preview.checkedAt && (
                    <time
                      dateTime={preview.checkedAt}
                      className="block text-meta"
                    >
                      {new Date(preview.checkedAt).toLocaleString(
                        locale === "en" ? "en-US" : "zh-CN",
                      )}
                    </time>
                  )}
                </p>
              )}
              {preview?.peak && preview.peak.peak > 0 && (
                <p className="m-0 mt-2 text-meta" data-term-load-peak="">
                  {t(
                    "Peak weekly overlap for your selected subjects",
                    "所选科目单周重叠峰值",
                  )}{" "}
                  · {preview.peak.peak}{" "}
                  {preview.peak.estimated
                    ? t(
                        "(estimated, incomplete dates)",
                        "（日期不全，按学期估计）",
                      )
                    : t("(by teaching dates)", "（按教学日期）")}
                </p>
              )}
              {preview?.evaluations?.map(
                ({
                  code,
                  section,
                  previous,
                  metric,
                  alternative,
                  delta,
                  importedAt,
                }) => (
                  <p
                    key={code}
                    className="mt-2 text-meta leading-relaxed"
                    data-term-rating-decision=""
                  >
                    {t(
                      "Instructor ratings broke a tie",
                      "班次条件相同，教师评价影响了选择",
                    )}{" "}
                    · {code} · OSU Blue {metric.instrument} ·{" "}
                    {importedAt.slice(0, 10)}
                    <span
                      style={ratingPaint(metric.instrument)}
                      className="block"
                    >
                      {section} ·{" "}
                      <strong className="text-[var(--rating-ink)]">
                        {metric.score}/5
                      </strong>{" "}
                      · n={metric.responses} · {evaluationTerm(metric.lastTerm)}
                      {" / "}
                      {previous} ·{" "}
                      <strong className="text-[var(--rating-ink)]">
                        {alternative.score}/5
                      </strong>{" "}
                      · n=
                      {alternative.responses} ·{" "}
                      {evaluationTerm(alternative.lastTerm)}
                    </span>
                    {t(
                      "Difference after adjusting for sample size",
                      "按样本数调整后的排序分差",
                    )}{" "}
                    +{delta.toFixed(2)}
                  </p>
                ),
              )}
              {preview &&
                requested.size > 0 &&
                !preview.evaluations?.length && (
                  <p className="mt-2 text-meta">
                    {ratingPriority
                      ? t(
                          "No comparable instructor rating changed this selection.",
                          "没有可比教师评价改变本次选择。",
                        )
                      : t(
                          "Instructor ratings are off.",
                          "已关闭教师评价排序。",
                        )}
                  </p>
                )}
              {first && (
                <details
                  data-term-reasons=""
                  className="mt-3 min-w-0 border-t border-current/20 pt-2 text-meta leading-relaxed"
                >
                  <summary className="cursor-pointer font-medium">
                    {t("Why this combination?", "为什么推荐这个组合？")}
                  </summary>
                  {preview?.inspected ? (
                    <p>
                      {t(
                        "You checked the alternative. Check sections again to return to the original ranking.",
                        "当前展示手动核验的备选。重新核对班次可恢复原排序。",
                      )}
                    </p>
                  ) : chosen &&
                    preview?.attempts.some((a) => a.status !== "confirmed") ? (
                    <p>
                      {t(
                        "Earlier combinations had a conflict or unverified meetings or seats.",
                        "排名靠前的组合存在冲突，或时间与余位未核实。",
                      )}
                    </p>
                  ) : why ? (
                    <>
                      <p className="my-1">
                        {why.current} · {t("Compared with", "对比")}{" "}
                        {why.alternate}
                      </p>
                      {why.factors.length ? (
                        <ul className="my-1 pl-4">
                          {why.factors.map((f) => (
                            <li key={f.name}>
                              {factorNames[f.name]} {f.delta > 0 ? "+" : ""}
                              {f.delta}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="my-1">
                          {t(
                            "Similar conditions. The stable course order broke the tie.",
                            "条件相近，按固定课号顺序展示。",
                          )}
                        </p>
                      )}
                      <p className="my-1">
                        {t("Switching changes credits by ", "替换后学分变化 ")}
                        {why.creditChange} ·{" "}
                        {t("Selected-subject count", "所选科目门数变化")}{" "}
                        {why.quantitativeChange}
                      </p>
                      <button
                        type="button"
                        disabled={checking || busy}
                        className="min-h-10 font-medium underline underline-offset-2"
                        onClick={() => void checkSections(why.other)}
                      >
                        {t("Recheck with ", "用备选重新核验 ")}
                        {why.alternate}
                      </button>
                    </>
                  ) : (
                    <p>
                      {t(
                        "No one-course replacement was found for the same requirement in this search.",
                        "本次搜索没有找到同一要求下可单独替换的课程。",
                      )}
                    </p>
                  )}
                  <p className="my-1">
                    {t(
                      "Alternatives need their own time and seat checks. Review later prerequisites in your study plan.",
                      "备选的时间和余位须另行核验，后续先修安排请在学业规划中复核。",
                    )}
                  </p>
                </details>
              )}
              {preview?.knowledge && (
                <div className="mt-2 min-w-0 text-meta leading-relaxed">
                  {preview.knowledge.status === "review" ? (
                    t(
                      "Current workload evidence is unavailable. The original ranking applies.",
                      "本学期负担依据不足，已保留原排序。",
                    )
                  ) : (
                    <>
                      <p>
                        {t("Before comparing weekly hours", "比较周负担前")} ·{" "}
                        {preview.knowledge.before.join(" · ")}
                      </p>
                      <p>
                        {t("After comparing weekly hours", "比较周负担后")} ·{" "}
                        {preview.classes?.join(" · ")}
                      </p>
                      <p>
                        {t(
                          "Sections with verified hours",
                          "已核实周负担的班次",
                        )}{" "}
                        {preview.knowledge.coverage.known}/
                        {preview.knowledge.coverage.total}
                      </p>
                      <p className="break-all">
                        {t("Knowledge release", "资料版本")}{" "}
                        {preview.knowledge.release}
                      </p>
                      {preview.knowledge.sources.map((row) => (
                        <a
                          key={row.claim}
                          className="block text-primary underline"
                          href={row.source}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {row.course} · {row.classNumber} · {row.weeklyHours}{" "}
                          {t("hours per week", "小时/周")}
                        </a>
                      ))}
                      {preview.knowledge.conflicts.map((row) => (
                        <a
                          key={row.claim}
                          className="block text-warning underline"
                          href={row.source}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {row.course} ·{" "}
                          {t(
                            "Conflicting sources need review",
                            "来源冲突，需复核",
                          )}
                        </a>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
            {!!result.bundle.length && (
              <button
                type="button"
                disabled={checking || busy}
                onClick={() => void checkSections()}
                className="min-h-11 text-control font-semibold text-primary disabled:opacity-55"
              >
                {t("Check sections and seats", "核对班次与余位")}
              </button>
            )}
            <button
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
              disabled={
                checking || !result.bundle.length || (!!preview && !chosen)
              }
              onClick={() =>
                void addChecked(chosen?.items ?? result!.bundle, !!chosen)
              }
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
                {c.title && (
                  <p className="m-0 text-meta text-muted-foreground">
                    {c.title}
                  </p>
                )}
                {!program?.reference &&
                  catalogState.scope === catalogScope &&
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
                        "Listed option for an open requirement",
                        "待核对要求中的备选课号",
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
                  {c.combinedOnly && (
                    <li>
                      {t(
                        "Add only as part of the checked combination.",
                        "该课程只能随核验过的组合一起添加。",
                      )}
                    </li>
                  )}
                  {c.eligibility === "conditional" && (
                    <li>
                      {result.campusReview.length
                        ? t(
                            "Check campus, program and prerequisite conditions before enrolling.",
                            "选课前请核实校区、专业与先修条件。",
                          )
                        : t(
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
                  <li
                    style={
                      c.rating ? ratingPaint(c.rating.instrument) : undefined
                    }
                    className={
                      c.rating
                        ? "border-l-2 border-[var(--rating-fill)] pl-2"
                        : undefined
                    }
                  >
                    {c.rating
                      ? t("Course history", "课程历史评价") +
                        " · OSU Blue " +
                        c.rating.instrument +
                        " " +
                        c.rating.score.toFixed(2) +
                        "/5 · n=" +
                        c.rating.responses +
                        " · " +
                        evaluationTerm(c.rating.lastTerm) +
                        " · " +
                        t("Imported ", "导入日期 ") +
                        c.rating.importedAt.slice(0, 10)
                      : t("No comparable data", "暂无可比数据")}
                  </li>
                </ul>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
                    data-analytics-action="planning_recommendation_apply"
                    disabled={checking || c.combinedOnly}
                    onClick={() => void addChecked([c])}
                  >
                    <Iconify iconify="lucide:plus" size={15} />
                    {t("Add draft", "加入草稿")}
                  </button>
                  <a
                    className="inline-flex items-center gap-1 text-meta text-accent-foreground"
                    href={
                      "/?" +
                      new URLSearchParams({
                        q: c.key,
                        term,
                        campus: campus.toLowerCase(),
                      })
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
            "Requirement progress comes first. Reviewed options add 45 points, unreviewed options 15, sample matches 25 or 8 in another term, planned courses 10 and preferred subjects 25. Course averages are for reference. After eligibility, meeting and seat checks, matching OSU instructor emails allow comparison within one course and instrument. Ratings from the last two years break ties using (rating × responses + 3.6 × 20) / (responses + 20), scaled to 40 points. Turning ratings off removes this effect. Missing data has no effect.",
            "先比较要求进度。已核对的选项加 45 分，未核对的加 15 分，样表同学期加 25 分、其他学期加 8 分，已有计划加 10 分，偏好科目加 25 分。课程均分仅供参考。核实修读资格、班次时间和余位后，以任课教师的 OSU 邮箱匹配同课、同工具的近两年评价。班次条件相同时，按（评分 × 回答数 + 3.6 × 20）/（回答数 + 20）调整后折算为 40 分。关闭后或缺少可比数据时，评价不影响选择。",
          )}
        </p>
        <p
          className={`leading-[1.7] text-muted-foreground ${compact ? "text-meta" : "text-control"}`}
        >
          {t(
            "Only exact course placements from a published example can affect order. Confirm degree applicability with your advisor.",
            "仅已发布示例中可核验的排课课号参与排序。是否适用毕业要求，请咨询顾问。",
          )}
        </p>
        {selected && (
          <a
            className="mr-4 text-meta text-accent-foreground"
            href={selected.url}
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
