import { planSchema, type Plan } from "./model.ts";
import { resultPlan } from "./course-results.ts";
import { requirementCoverage } from "./groups.ts";
import { requirementProgress } from "./snapshots.ts";
import { addPlanningCourse, semesterCampus } from "./workspace.ts";
import { academicRows, academicStatus } from "./academic-evidence.ts";
import { programRequirements, requirementCodes } from "./programs.ts";
import { termOrder } from "./schedule.ts";
import {
  nextTermEvidence,
  termCampusReview,
  type NextTermSource,
} from "./next-term-reference.ts";
import { sequenceHints } from "./public-samples.ts";
import { assignmentCareer, type SampleDetail } from "./reference-model.ts";
import { courseEligibility, type Eligibility } from "./eligibility.ts";

import {
  draftLimit,
  orderCandidates,
  searchTermBundles,
  validHours,
  type Demand,
} from "./recommendation-bundles.ts";
import { scale, units } from "./reference-optimizer.ts";
import type { SearchReport } from "./solver-status.ts";
import type { Rating } from "./recommendation-rating.ts";
export type { Rating } from "./recommendation-rating.ts";
export type SampleCourse = {
  subject: string;
  number: string;
  credits: number | null;
  semesterIndex: number;
  year?: number;
  season?: "Autumn" | "Spring" | "Summer";
};
export type PublicSample = {
  id: string;
  program: string;
  url: string;
  reviewStatus: string;
  label?: string;
  courses: SampleCourse[];
};
export type PlanningCandidate = {
  eligibility?: Eligibility;
  combinedOnly?: boolean;
  subject: string;
  number: string;
  key: string;
  title?: string;
  credits: number | null;
  ruleIds: string[];
  unreviewed: boolean;
  sample: boolean;
  sampleMatch: boolean;
  planned: boolean;
  conflict: boolean;
  rating?: Rating;
  score: number;
  breakdown?: ReturnType<typeof scoreBreakdown>;
};
export type RecommendationOptions = {
  programId: string;
  currentTerm: string;
  targetTerm: string;
  source?: NextTermSource;
  example?: SampleDetail;
  sampleYear: number;
  maxCredits: number;
  quantitativeSubjects: string[];
  maxQuantitative: number;
  ratings?: Record<string, Rating>;
  requirementCandidates?: Record<string, { subject: string; number: string }[]>;
  catalogCredits?: Record<
    string,
    { min: number; max: number; description?: string; identity?: string }
  >;
  manualCatalog?: {
    campus: string;
    career?: string;
    subjects: { code: string; title: string }[];
  };
  eligibility?: Record<string, Eligibility>;
  preferredSubjects?: string[];
  ratingPriority?: boolean;
  preferVerifiedWorkload?: boolean;
};

export function scoreBreakdown(
  c: PlanningCandidate,
  options: RecommendationOptions,
) {
  const metric = options.ratings?.[c.key];
  // The course pool has neither a meeting witness nor a verified instructor.
  // Its ordering is independent of evaluations, including missing ones.
  const rating =
    metric?.course === c.key &&
    metric.campus ===
      (options.source?.catalog.campus ?? options.manualCatalog?.campus)
      ? metric
      : undefined;
  const factors = {
    requirement: c.ruleIds.length ? 45 : c.unreviewed ? 15 : 0,
    sample: c.sampleMatch ? 25 : c.sample ? 8 : 0,
    planned: c.planned ? 10 : 0,
    subject: options.preferredSubjects?.includes(c.subject) ? 25 : 0,
    conflict: c.conflict ? -20 : 0,
  };
  return {
    factors,
    rawScore: Object.values(factors).reduce((a, b) => a + b, 0),
    sourceRef: c.ruleIds,
    reasonCode: c.ruleIds.length
      ? "option"
      : c.unreviewed
        ? "review"
        : "manual",
    rating: rating ?? ("missing" as const),
  };
}

// Keep revision evidence in memory. A preview never exports plan data,
// source rules, grades or publication tokens into a saved draft.
const previews = new WeakMap<PlanningCandidate, string>();
function previewKey(plan: Plan, options: RecommendationOptions) {
  return JSON.stringify([plan, options]);
}
/** Local ranking consumes prerequisite evidence supplied by the catalog eligibility check. */
export function recommendCourses(plan: Plan, options: RecommendationOptions) {
  if (
    !/^(Autumn|Spring|Summer)20\d{2}$/.test(options.currentTerm) ||
    !/^(Autumn|Spring|Summer)20\d{2}$/.test(options.targetTerm) ||
    termOrder(options.currentTerm, options.targetTerm) >= 0
  )
    throw Error("Choose a target semester after the current semester");
  if (
    !validHours(options.maxCredits) ||
    options.maxCredits < 1 ||
    options.maxCredits > 30 ||
    !Number.isInteger(options.maxQuantitative) ||
    options.maxQuantitative < 0 ||
    options.maxQuantitative > 8
  )
    throw Error("Invalid workload limits");
  const program = plan.programs.find((p) => p.id === options.programId);
  const source = program?.reference ? options.source : undefined;
  const reference =
    source && program
      ? nextTermEvidence(plan, program, options.targetTerm, source, options)
      : null;
  const catalogCredits = program?.reference
    ? reference?.fixed
    : options.catalogCredits;
  const eligibility = program?.reference ? undefined : options.eligibility;
  const manual = program?.reference ? undefined : options.manualCatalog;
  const campusReview =
    reference?.campusReview ??
    termCampusReview(
      plan,
      program,
      options.currentTerm,
      options.targetTerm,
      manual?.career,
    );
  const rows = academicRows(plan);
  const workload = academicRows(plan, undefined, "workload");
  if (manual && semesterCampus(plan, options.targetTerm) !== manual.campus)
    throw Error("catalog_mismatch");
  // Free-text catalogs cannot verify standing, permission or simultaneous
  // enrollment. Keep such courses out of automatic writes instead of treating
  // a missing parsed prerequisite as affirmative evidence.
  function manualStatus(key: string, subject: string): Eligibility {
    const description = options.catalogCredits?.[key]?.description;
    if (
      !manual ||
      !description ||
      /\b(?:standing|concurrent(?:ly)?|co[- ]?req(?:uisite)?s?|permission|consent|not open|minimum grade)\b/i.test(
        description,
      )
    )
      return "unknown";
    return courseEligibility(
      plan,
      options.targetTerm,
      description,
      subject,
      manual.subjects,
      rows,
    );
  }
  const level = source ? assignmentCareer(program) : manual?.career;
  const manualConflict = (
    course: Plan["semesters"][number]["courses"][number],
  ) => {
    if (!manual) return false;
    const live = catalogCredits?.[course.subject + " " + course.number];
    if (course.status === "in-progress")
      return (
        course.credits !== null &&
        (course.credits !== live?.min || live.min !== live.max)
      );
    if (course.status !== "planned" || !course.catalogPlacement) return false;
    const proof = course.catalogPlacement;
    return (
      proof.term !== options.targetTerm ||
      proof.campus !== manual.campus ||
      !level ||
      proof.career !== level ||
      proof.hours !== live?.min ||
      live.min !== live.max
    );
  };
  const lockedManual = manual
    ? rows
        .filter(
          ({ term, course }) =>
            term === options.targetTerm && course.status === "planned",
        )
        .map(({ course }) => ({
          code: course.subject + " " + course.number,
          status: manualStatus(
            course.subject + " " + course.number,
            course.subject ?? "",
          ),
        }))
    : [];
  const manualBlocked =
    rows.some(
      ({ course, term }) =>
        term === options.targetTerm && manualConflict(course),
    ) ||
    lockedManual.some((c) => !["eligible", "conditional"].includes(c.status));
  const hints =
    options.example && source
      ? sequenceHints(options.example, source.tree)
      : null;
  const observations = new Map<string, Plan["semesters"][number]["courses"]>();
  for (const s of resultPlan(plan).semesters)
    for (const c of s.courses)
      if (
        c.kind === "course" &&
        c.evidenceRole === "observation" &&
        c.subject &&
        c.number
      ) {
        const key = c.subject + " " + c.number;
        observations.set(key, [
          ...(observations.get(key) ?? []),
          { ...c, status: academicStatus(c, s) },
        ]);
      }
  const pool = new Map<string, PlanningCandidate>();
  const get = (subject: string, number: string) => {
    const key = subject + " " + number;
    let candidate = pool.get(key);
    if (!candidate) {
      const facts = observations.get(key) ?? [];
      const credits = new Set(facts.map((c) => c.credits));
      candidate = {
        subject,
        number,
        key,
        credits: null,
        ruleIds: [],
        unreviewed: false,
        sample: false,
        sampleMatch: false,
        planned: facts.some((c) => c.status === "planned"),
        conflict:
          (!!level &&
            facts.some(
              (c) =>
                c.status === "planned" &&
                c.catalogPlacement?.career &&
                c.catalogPlacement.career !== level,
            )) ||
          credits.size > 1 ||
          new Set(facts.map((c) => c.status)).size > 1,
        score: 0,
      };
      pool.set(key, candidate);
    }
    return candidate;
  };
  const demands = new Map<string, Demand>();
  for (const rule of programRequirements(plan, options.programId)) {
    if (program?.reference && !reference?.allowed.has(rule.id)) continue;
    if (!program?.reference && rule.referenceRule) continue;
    const progress = requirementProgress(plan, rule.id);
    let satisfied = ["satisfied", "planned"].includes(progress.state);
    let parent = rule.parentId;
    const seen = new Set<string>();
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      satisfied ||=
        ["satisfied", "planned"].includes(
          requirementProgress(plan, parent).state,
        ) ||
        !!plan.schedule.groups?.some(
          (g) =>
            g.requirementId === parent &&
            requirementCoverage(plan, parent!).fulfilled,
        );
      parent = plan.requirements.find((r) => r.id === parent)?.parentId ?? null;
    }
    if (
      satisfied ||
      (plan.schedule.groups?.some((g) => g.requirementId === rule.id) &&
        requirementCoverage(plan, rule.id).fulfilled)
    )
      continue;
    const isManual =
      plan.documents.find((d) => d.id === rule.documentId)?.source === "manual";
    // A printed heading, reported observation or catalog category cannot
    // authorize a personal audit option. Keep those in manual browsing.
    const entries = [
      ...requirementCodes(rule, plan).filter(
        (code) => code.evidenceRole === "option",
      ),
      ...(isManual && !reference
        ? (options.requirementCandidates?.[rule.id] ?? [])
        : []),
    ];
    if (reference || rule.hierarchyReviewed) {
      const minimum = rule.minimumCourses ?? (rule.minimumCredits ? 0 : 1);
      demands.set(rule.id, {
        count: Math.max(0, minimum - progress.distinctCourses),
        amount: Math.max(
          0,
          units(rule.minimumCredits ?? 0) - units(progress.knownCredits),
        ),
        options: new Set(entries.map((c) => c.subject + " " + c.number)).size,
        exactCourses: rule.referenceRule?.exactCourses,
        exactCredits: rule.referenceRule?.exactCredits,
      });
    }
    for (const code of entries) {
      if (
        reference &&
        !reference.allowed.get(rule.id)?.has(code.subject + " " + code.number)
      )
        continue;
      const candidate = get(code.subject, code.number);
      if (reference || rule.hierarchyReviewed) {
        if (!candidate.ruleIds.includes(rule.id))
          candidate.ruleIds.push(rule.id);
      } else candidate.unreviewed = true;
    }
  }
  for (const facts of observations.values())
    if (!options.programId && facts.some((c) => c.status === "planned")) {
      get(facts[0].subject!, facts[0].number!);
    }
  for (const candidate of pool.values()) {
    candidate.title = reference?.fixed[candidate.key]?.title;
    const sequence = hints?.get(candidate.key);
    candidate.sample = !!sequence?.length;
    candidate.sampleMatch = !!sequence?.some(
      (row) =>
        row.year === options.sampleYear &&
        options.targetTerm.startsWith(row.season),
    );
    const range = catalogCredits?.[candidate.key];
    if (
      range &&
      validHours(range.min) &&
      validHours(range.max) &&
      range.min >= 0 &&
      range.max <= 99 &&
      range.min <= range.max
    )
      candidate.credits = range.min === range.max ? range.min : null;
  }
  const rejected: { key: string; reason: string }[] = [];
  const candidates = [...pool.values()]
    .filter((c) => {
      if (reference && !reference.eligible.has(c.key)) {
        rejected.push({
          key: c.key,
          reason: reference.fixed[c.key] ? "route_or_eligibility" : "offering",
        });
        return false;
      }
      c.eligibility = manual
        ? manualStatus(c.key, c.subject)
        : eligibility?.[c.key];
      if (
        manual &&
        c.eligibility === "eligible" &&
        lockedManual.some((c) => c.status === "conditional")
      )
        c.eligibility = "conditional";
      if (
        (manual || eligibility) &&
        !["eligible", "conditional"].includes(c.eligibility ?? "unknown")
      ) {
        rejected.push({ key: c.key, reason: c.eligibility ?? "unknown" });
        return false;
      }
      const facts = observations.get(c.key) ?? [];
      // Positive attendance evidence excludes a course even when a plan export
      // labels the same registration as planned. Unknown never overrides completion.
      const attempt = facts.find(
        (f) => f.status === "completed" || f.status === "in-progress",
      );
      if (attempt) rejected.push({ key: c.key, reason: attempt.status });
      return !attempt;
    })
    .map((c) => {
      const breakdown = scoreBreakdown(c, options);
      const candidate: PlanningCandidate = {
        ...c,
        ...(campusReview.length ? { eligibility: "conditional" as const } : {}),
        breakdown,
        score: breakdown.rawScore,
      };
      if (breakdown.rating !== "missing") candidate.rating = breakdown.rating;
      return candidate;
    })
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const quantitative = new Set(
    options.quantitativeSubjects.map((s) => s.toUpperCase()),
  );
  const existing = new Map<
    string,
    { values: Set<number | null>; quantitative: boolean }
  >();
  for (const [index, row] of workload.entries()) {
    if (row.term !== options.targetTerm) continue;
    const code =
      row.course.subject && row.course.number
        ? `${row.course.subject} ${row.course.number}`
        : `placeholder-${index}`;
    if (["withdrawn", "dropped", "failed"].includes(row.course.status))
      continue;
    const catalog = catalogCredits?.[code];
    const value =
      catalog &&
      catalog.min === catalog.max &&
      validHours(catalog.min) &&
      catalog.min >= 0 &&
      catalog.max <= 99 &&
      row.course.kind === "course" &&
      row.course.evidenceRole === "observation" &&
      row.course.status !== "unknown" &&
      !manualConflict(row.course)
        ? catalog.min
        : null;
    const entry = existing.get(code) ?? {
      values: new Set<number | null>(),
      quantitative: quantitative.has(row.course.subject ?? ""),
    };
    entry.values.add(value);
    existing.set(code, entry);
  }
  let existingCredits = 0,
    unresolvedExisting = 0,
    existingQuantitative = 0;
  for (const entry of existing.values()) {
    if (entry.values.size === 1 && !entry.values.has(null))
      existingCredits =
        (units(existingCredits) + units([...entry.values][0]!)) / scale;
    else unresolvedExisting++;
    if (entry.quantitative) existingQuantitative++;
  }
  if (reference) {
    for (const id of reference.singleChoice) {
      if (
        [...existing.keys()].some((key) => reference.allowed.get(id)?.has(key))
      )
        demands.delete(id);
    }
  }
  const codesById = new Map<string | undefined, string>(
    plan.semesters.flatMap((semester) =>
      semester.courses.map(
        (course) => [course.id, `${course.subject} ${course.number}`] as const,
      ),
    ),
  );
  const alternativeCodes = (plan.schedule.groups ?? [])
    .filter((group) => group.kind === "alternatives")
    .map(
      (group) =>
        new Set(group.courseIds.map((courseId) => codesById.get(courseId))),
    );
  const possible = candidates.filter((c) => {
    const reason = existing.has(c.key)
      ? "already_scheduled"
      : c.conflict
        ? "conflicting_evidence"
        : c.credits === null
          ? "unknown_units"
          : !c.credits
            ? "zero_units"
            : undefined;
    if (reason) rejected.push({ key: c.key, reason });
    return !reason && !manualBlocked && !unresolvedExisting;
  });
  const search = searchTermBundles({
    candidates: possible,
    demands,
    reference,
    existing: new Set(existing.keys()),
    existingCredits,
    existingQuantitative,
    maxCredits: options.maxCredits,
    maxQuantitative: options.maxQuantitative,
    quantitative,
    exclusive: alternativeCodes,
    unresolved: !!unresolvedExisting || manualBlocked,
    confirmedEligibility:
      !!manual &&
      !campusReview.length &&
      !lockedManual.some((c) => c.status !== "eligible"),
  });
  const valid = (items: PlanningCandidate[]) =>
    reference?.evaluate(items.map((c) => c.key));
  const bundle = search.bundles[0];
  const items = bundle?.items ?? [];
  const blockedByExisting =
    manualBlocked || (!!reference && !items.length && !valid([]));
  const bundleStatus = valid(items);
  const visible = candidates.filter((candidate) => {
    if (existing.has(candidate.key)) return false;
    if (manual)
      return (
        !manualBlocked &&
        !unresolvedExisting &&
        !candidate.conflict &&
        candidate.credits !== null &&
        candidate.credits > 0 &&
        units(existingCredits) + units(candidate.credits) <=
          units(options.maxCredits) &&
        existingQuantitative + Number(quantitative.has(candidate.subject)) <=
          options.maxQuantitative
      );
    if (!reference) return true;
    if (unresolvedExisting || candidate.conflict || !candidate.credits)
      return false;
    const alone = valid([candidate]);
    if (!alone && !items.includes(candidate)) return false;
    candidate.combinedOnly = !alone;
    candidate.eligibility = alone ?? bundleStatus;
    return true;
  });
  if (source || manual) {
    const identity = previewKey(plan, options);
    for (const item of possible) previews.set(item, identity);
  }
  const report: SearchReport = {
    scope: "term",
    result: items.length ? "feasible" : "unknown",
    proof: items.length ? "witness" : "none",
    optimal: false,
    limitedBy: [...search.limited],
    outputTruncated: search.bundles.length > 24,
    evidence: {
      eligibility: blockedByExisting
        ? "blocked"
        : !items.length
          ? "unknown"
          : bundleStatus === "conditional" ||
              items.some((c) => c.eligibility === "conditional")
            ? "conditional"
            : source || manual
              ? "confirmed"
              : "unknown",
      meeting: "unknown",
      linkage: "unknown",
      seat: "unknown",
    },
    counters: search.counters,
    reasons: [
      ...campusReview,
      ...search.limited,
      ...(search.draftLimitReached ? ["draft_limit"] : []),
      ...(unresolvedExisting ? ["existing_units"] : []),
    ].map((code) => ({ code, scope: "term", evidenceRefs: [] })),
  };
  return {
    candidates: visible,
    campusReview,
    report,
    rejected,
    allocation: bundle?.allocation ?? [],
    bundles: search.bundles,
    draftLimitReached: search.draftLimitReached,
    blockedByExisting,
    conflict: blockedByExisting ? reference?.conflict() : undefined,
    locked: reference?.locked ?? lockedManual.map((c) => c.code),
    bundle: items,
    credits: bundle?.credits ?? existingCredits,
    quantitative: bundle?.quantitative ?? existingQuantitative,
    existingCredits,
    unresolvedExisting,
  };
}

/** Explicit rating lookup allowlist: no personal source IDs, status or terms. */
export function ratingRequest(
  candidates: PlanningCandidate[],
  campus: string,
  requested: ReadonlySet<string> = new Set(),
) {
  if (!["COL", "LMA", "MNS", "MRN", "NWK", "WST"].includes(campus))
    throw Error("Invalid campus");
  return {
    courses: orderCandidates(candidates.filter((c) => !requested.has(c.key)))
      .slice(0, 24)
      .map((c) => ({
        id: c.key,
        subject: c.subject,
        catalogNumber: c.number,
        campusCode: campus,
        instructors: [],
      })),
  };
}

export function applyRecommendationBundle(
  plan: Plan,
  items: PlanningCandidate[],
  term: string,
  id: () => string,
  options?: RecommendationOptions,
): Plan {
  if (
    !/^(Autumn|Spring|Summer)20\d{2}$/.test(term) ||
    items.length > draftLimit ||
    new Set(items.map((c) => c.subject + " " + c.number)).size !== items.length
  )
    throw Error("Invalid draft bundle");
  // Validate on the actual update snapshot, not just the earlier screen.
  if (!options && plan.programs.some((p) => p.reference))
    throw Error("missing_reference");
  if (
    options?.manualCatalog ||
    options?.source ||
    items.some((c) =>
      c.ruleIds?.some((rule) =>
        plan.requirements.some((r) => r.id === rule && r.referenceRule),
      ),
    )
  ) {
    if (!options || options.targetTerm !== term || !items.length)
      throw Error("missing_reference");
    const program = plan.programs.find((p) => p.id === options.programId);
    if (
      options.source
        ? !program?.reference
        : !options.manualCatalog || !!program?.reference
    )
      throw Error("reference_mismatch");
    const identity = previewKey(plan, options);
    if (items.some((item) => previews.get(item) !== identity))
      throw Error("invalid_placement");
    const fresh = recommendCourses(plan, options);
    const exact =
      items.length === 1
        ? fresh.candidates.filter(
            (c) => c.key === items[0].key && !c.combinedOnly,
          )
        : (fresh.bundles.find(
            (b) =>
              b.items.length === items.length &&
              b.items.every((c, i) => c.key === items[i].key),
          )?.items ?? []);
    if (
      exact.length !== items.length ||
      exact.some(
        (c, i) =>
          c.key !== items[i].key ||
          c.subject !== items[i].subject ||
          c.number !== items[i].number ||
          c.credits !== items[i].credits,
      )
    )
      throw Error("invalid_placement");
    items = exact;
  }
  let next = structuredClone(plan);
  const document = next.documents.find(
    (d) =>
      d.source === "manual" &&
      !next.programs.some((p) => p.documentId === d.id && p.reference),
  ) ?? {
    id: id(),
    source: "manual" as const,
    pdfOrigin: "export" as const,
    auditMode: "unknown" as const,
    catalogTerm: null,
  };
  const courses = [];
  // Read the effective outcomes but preserve source registrations and
  // personal results separately in the saved plan.
  const attempts = resultPlan(plan).semesters.flatMap((s) => s.courses);
  for (const c of items) {
    const existing = attempts.filter(
      (x) =>
        x.kind === "course" &&
        x.evidenceRole === "observation" &&
        x.subject === c.subject &&
        x.number === c.number,
    );
    if (
      existing.some(
        (x) => x.status === "completed" || x.status === "in-progress",
      )
    )
      continue;
    const manual =
      existing.find(
        (x) => x.status === "planned" && x.documentId === document.id,
      ) ?? existing.find((x) => x.status === "planned");
    if (manual) {
      next = addPlanningCourse(
        next,
        { subject: c.subject, number: c.number },
        term,
        id,
      );
    } else
      courses.push({
        id: id(),
        documentId: document.id,
        subject: c.subject,
        number: c.number,
        kind: "course" as const,
        evidenceRole: "observation" as const,
        credits: c.credits,
        status: "planned" as const,
        repeated:
          existing.some((x) =>
            ["withdrawn", "dropped", "failed"].includes(x.status),
          ) || undefined,
        page: null,
      });
  }
  if (courses.length) {
    if (!next.documents.some((d) => d.id === document.id))
      next.documents.push(document);
    next.semesters.push({
      documentId: document.id,
      term,
      reportedCredits: null,
      creditOrigin: "unknown",
      courses,
    });
  }
  next.schedule.terms = [...new Set([...next.schedule.terms, term])].sort(
    termOrder,
  );
  next.reviewed = false;
  // Preserve the exact level that established each draft's units. A merged
  // catalog number is not enough to exchange graduate and undergraduate credit.
  if (options?.source || options?.manualCatalog) {
    const program = next.programs.find((p) => p.id === options.programId);
    const career = options.source
      ? assignmentCareer(program)
      : options.manualCatalog?.career;
    const campus = semesterCampus(next, term);
    if (
      !career ||
      !["UGRD", "GRAD", "PROF", "Law"].includes(career) ||
      campus !==
        (options.source?.catalog.campus ?? options.manualCatalog?.campus)
    )
      throw Error("catalog_mismatch");
    const selected = academicRows(next).filter(
      (r) => r.term === term && r.course.status === "planned",
    );
    for (const item of items) {
      const targets = selected.filter(
        (r) =>
          r.course.subject === item.subject && r.course.number === item.number,
      );
      const placement = targets[0];
      const record = placement?.semester.courses.find(
        (c) => c.id === placement.course.id,
      );
      if (
        targets.length !== 1 ||
        !record?.id ||
        item.credits === null ||
        record.status !== "planned"
      )
        throw Error("invalid_placement");
      record.catalogPlacement = { term, campus, career, hours: item.credits };
      if (placement.source?.source === "manual") record.credits = item.credits;
    }
    next.schedule.campuses = { ...next.schedule.campuses, [term]: campus };
  }
  const placed = planSchema.parse(next);
  if (options?.source) {
    const program = placed.programs.find((p) => p.id === options.programId);
    if (!program) throw Error("reference_mismatch");
    const evidence = nextTermEvidence(
      placed,
      program,
      term,
      options.source,
      options,
    );
    if (
      !evidence.evaluate([]) ||
      items.some((c) => !evidence.locked.includes(c.key))
    )
      throw Error("invalid_placement");
  }
  return placed;
}
