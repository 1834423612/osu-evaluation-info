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
  type NextTermSource,
} from "./next-term-reference.ts";
import { sequenceHints } from "./public-samples.ts";
import { assignmentCareer, type SampleDetail } from "./reference-model.ts";
import { courseEligibility, type Eligibility } from "./eligibility.ts";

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
export type Rating = {
  score: number;
  responses: number;
  instrument: "SEI" | "SSLE";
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
    { min: number; max: number; description?: string }
  >;
  manualCatalog?: {
    campus: string;
    career?: string;
    subjects: { code: string; title: string }[];
  };
  eligibility?: Record<string, Eligibility>;
  preferredSubjects?: string[];
  ratingPriority?: boolean;
};

/** Local ranking consumes prerequisite evidence supplied by the catalog eligibility check. */
export function recommendCourses(plan: Plan, options: RecommendationOptions) {
  if (
    !/^(Autumn|Spring|Summer)20\d{2}$/.test(options.currentTerm) ||
    !/^(Autumn|Spring|Summer)20\d{2}$/.test(options.targetTerm) ||
    termOrder(options.currentTerm, options.targetTerm) >= 0
  )
    throw Error("Choose a target semester after the current semester");
  if (
    !Number.isFinite(options.maxCredits) ||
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
  const rows = academicRows(plan);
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
  for (const rule of programRequirements(plan, options.programId)) {
    if (program?.reference && !reference?.allowed.has(rule.id)) continue;
    if (!program?.reference && rule.referenceRule) continue;
    let satisfied = ["satisfied", "planned"].includes(
      requirementProgress(plan, rule.id).state,
    );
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
    for (const code of [
      ...(rule.alternatives.length
        ? requirementCodes(rule, plan).filter(
            (c) => c.evidenceRole === "option",
          )
        : rule.hierarchyReviewed
          ? requirementCodes(rule, plan)
          : []),
      ...(reference ? [] : (options.requirementCandidates?.[rule.id] ?? [])),
    ]) {
      if (
        reference &&
        !reference.allowed.get(rule.id)?.has(code.subject + " " + code.number)
      )
        continue;
      const candidate = get(code.subject, code.number);
      if (reference || rule.hierarchyReviewed) candidate.ruleIds.push(rule.id);
      else candidate.unreviewed = true;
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
      Number.isFinite(range.min) &&
      Number.isFinite(range.max) &&
      range.min >= 0 &&
      range.max <= 99 &&
      range.min <= range.max
    )
      candidate.credits = range.min === range.max ? range.min : null;
  }
  const candidates = [...pool.values()]
    .filter((c) => {
      if (reference && !reference.eligible.has(c.key)) return false;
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
      )
        return false;
      const facts = observations.get(c.key) ?? [];
      // Positive attendance evidence excludes a course even when a plan export
      // labels the same registration as planned. Unknown never overrides completion.
      return (
        !facts.length ||
        !facts.some(
          (f) => f.status === "completed" || f.status === "in-progress",
        )
      );
    })
    .map((c) => {
      const rating = options.ratings?.[c.key];
      const usable =
        rating &&
        Number.isFinite(rating.score) &&
        rating.score >= 1 &&
        rating.score <= 5 &&
        Number.isFinite(rating.responses) &&
        rating.responses > 0;
      const ratingValue = usable
        ? ((rating.score * rating.responses + 3.6 * 20) /
            (rating.responses + 20) -
            1) /
          4
        : 0.65;
      return {
        ...c,
        ...(usable ? { rating } : {}),
        score:
          (c.ruleIds.length ? 45 : c.unreviewed ? 15 : 0) +
          (c.sampleMatch ? 25 : c.sample ? 8 : 0) +
          (c.planned ? 10 : 0) +
          (options.preferredSubjects?.includes(c.subject) ? 25 : 0) +
          ratingValue * (options.ratingPriority ? 40 : 15) -
          (c.conflict ? 20 : 0),
      };
    })
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  // A bounded beam search balances credit capacity, prefix limits and repeated
  // alternatives. Unknown/conflicting credits are ranked but excluded from packs.
  type State = {
    items: PlanningCandidate[];
    credits: number;
    quant: number;
    covered: Set<string>;
    score: number;
  };
  const quantitative = new Set(
    options.quantitativeSubjects.map((s) => s.toUpperCase()),
  );
  const existing = new Map<
    string,
    { values: Set<number | null>; quantitative: boolean }
  >();
  for (const [index, row] of rows.entries()) {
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
      Number.isFinite(catalog.min) &&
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
      existingCredits += [...entry.values][0]!;
    else unresolvedExisting++;
    if (entry.quantitative) existingQuantitative++;
  }
  const covered = new Set(
    candidates.filter((c) => existing.has(c.key)).flatMap((c) => c.ruleIds),
  );
  if (reference) {
    // Avoid packing another option for a one-course choice already on the board.
    // This only affects suggestions, never audit allocations.
    for (const id of reference.singleChoice) {
      if (
        [...existing.keys()].some((key) => reference.allowed.get(id)?.has(key))
      )
        covered.add(id);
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
  let beam: State[] = [
    {
      items: [],
      credits: existingCredits,
      quant: existingQuantitative,
      covered,
      score: 0,
    },
  ];
  for (const candidate of candidates
    .filter(
      (c) =>
        !manualBlocked &&
        !unresolvedExisting &&
        !existing.has(c.key) &&
        c.credits !== null &&
        c.credits > 0 &&
        !c.conflict,
    )
    .slice(0, 60)) {
    const next = [...beam];
    const exclusiveGroups = alternativeCodes.filter((codes) =>
      codes.has(candidate.key),
    );
    for (const state of beam) {
      if (
        reference &&
        state.items.some(
          (other) =>
            reference.exclusions.get(candidate.key)?.includes(other.key) ||
            reference.exclusions.get(other.key)?.includes(candidate.key),
        )
      )
        continue;
      if (
        exclusiveGroups.some(
          (codes) =>
            state.items.some((item) => codes.has(item.key)) ||
            [...existing.keys()].some((key) => codes.has(key)),
        )
      )
        continue;
      const credits = state.credits + candidate.credits!,
        quant = state.quant + Number(quantitative.has(candidate.subject));
      if (
        credits > options.maxCredits + 0.001 ||
        quant > options.maxQuantitative
      )
        continue;
      if (
        reference &&
        !reference.fitsRoute([
          ...state.items.map((item) => item.key),
          candidate.key,
        ])
      )
        continue;
      const newRules = candidate.ruleIds.filter((id) => !state.covered.has(id));
      if (
        reference &&
        !newRules.length &&
        candidate.ruleIds.every((id) => reference.singleChoice.has(id))
      )
        continue;
      // No second degree-progress reward for another alternative in an already
      // represented requirement. Applicability still needs advisor review.
      const marginal =
        candidate.score -
        (candidate.ruleIds.length && !newRules.length ? 45 : 0);
      next.push({
        items: [...state.items, candidate],
        credits,
        quant,
        covered: new Set([...state.covered, ...candidate.ruleIds]),
        score: state.score + marginal,
      });
    }
    const unique = new Map<string, State>();
    for (const state of next) {
      const key = [
        state.credits,
        state.quant,
        [...state.covered].sort().join(","),
        // Equal loads and rule IDs do not imply interchangeable corequisites.
        reference &&
          state.items
            .filter((item) => reference.related.has(item.key))
            .map((item) => item.key)
            .join(","),
      ].join("|");
      if (!unique.has(key) || unique.get(key)!.score < state.score)
        unique.set(key, state);
    }
    beam = [...unique.values()]
      .sort((a, b) => b.score - a.score || b.credits - a.credits)
      .slice(0, 128);
  }
  const valid = (items: PlanningCandidate[]) =>
    reference?.evaluate(items.map((item) => item.key));
  const bundle = reference
    ? beam.find((state) => state.items.length <= 24 && valid(state.items))
    : beam[0];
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
        existingCredits + candidate.credits <= options.maxCredits &&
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
  return {
    candidates: visible,
    blockedByExisting,
    conflict: blockedByExisting ? reference?.conflict() : undefined,
    locked: reference?.locked ?? lockedManual.map((c) => c.code),
    bundle: items,
    credits: bundle?.credits ?? existingCredits,
    quantitative: bundle?.quant ?? existingQuantitative,
    existingCredits,
    unresolvedExisting,
  };
}

/** Explicit rating lookup allowlist: no personal source IDs, status or terms. */
export function ratingRequest(candidates: PlanningCandidate[], campus: string) {
  if (!["COL", "LMA", "MNS", "MRN", "NWK", "WST"].includes(campus))
    throw Error("Invalid campus");
  return {
    courses: candidates.slice(0, 24).map((c) => ({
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
  if (!/^(Autumn|Spring|Summer)20\d{2}$/.test(term) || items.length > 24)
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
    const fresh = recommendCourses(plan, options);
    const exact =
      items.length === 1
        ? fresh.candidates.filter(
            (c) => c.key === items[0].key && !c.combinedOnly,
          )
        : fresh.bundle;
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
