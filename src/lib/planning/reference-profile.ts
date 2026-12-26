import { departmentSurveys } from "./agriculture-credits.ts";
import { transitionBlock, transitionPolicy } from "./transition-policy.ts";
import { allowsExperiment } from "./study-event.ts";
import { studyIntent } from "./study-intent.ts";
import { degreeCreditKey } from "./degree-overlap.ts";
import {
  expandCreditFamily,
  futureMathCredit,
  standaloneRank,
  nestedSurveys,
} from "./catalog-boundaries.ts";
import {
  restrictedToAnotherProgram,
  specialExperience,
  individualConsent,
} from "./degree-fit.ts";
import { fieldReserve, type FieldReserve } from "./degree-practicum.ts";
import { studyRelevance, electiveSignals } from "./study-relevance.ts";
import { breadthCandidates } from "./degree-budget.ts";
import { studentPreferences } from "./study-preferences.ts";
import {
  routeClause,
  supportPool,
  supportedFamily,
  pathCost,
  literalLists,
  majorClause,
  sequenceException,
  forwardExclusion,
  sequencePredicate,
} from "./guided-sequence.ts";
import { degreeBranches } from "./degree-branches.ts";
import {
  planningHorizon,
  periodLabel,
  isUniversitySurvey,
  universitySurvey,
  type DegreeGoal,
} from "./degree-policy.ts";
import type { Plan } from "./model.ts";
import { degreeOptions } from "./degree-supplements.ts";
import {
  academicCampus,
  placedCatalogEvidence,
  staleDraftScope,
} from "./schedule.ts";
import {
  campusIndex,
  draftReservation,
  exactHours,
  sharedVariantRules,
  type ForecastReservation,
} from "./study-campus.ts";
import {
  academicRows,
  academicStatus,
  disputedAttempts,
  pinnedCampuses,
} from "./academic-evidence.ts";
import { semesterCatalogCode } from "./simulation.ts";
import {
  referenceCareerKey,
  referenceCareer,
  referenceEdition,
  type Campus,
  type ProgramCatalog,
  type RefTree,
  type TermOffering,
  type Requisite,
} from "./reference-model.ts";
import {
  dependencies,
  potentiallyReachable,
  seasonStableSupport,
  units,
  type Ordering,
  type Predicate,
  type Slot,
  type Load,
} from "./reference-optimizer.ts";
import type { Estimate, StudyIssue } from "./reference-needs.ts";
import { effectiveGrade, meetsMinimum } from "./final-grades.ts";
import { resultPlan } from "./course-results.ts";
import {
  applicableRules,
  rulePredicate,
  unverifiedCourse,
} from "./rule-resolution.ts";
import { gradeIssue } from "./reference-grades.ts";
import type { SeasonHistory } from "./study-season-history.ts";

export type StudyOptions = {
  exploration?: {
    code: string;
    start: string;
    role: import("./program-stage.ts").ExplorationStart;
  };
  offeringHistory?: boolean;
  entryAsOf?: string;
  entryEvidence?: import("./entry-applicability.ts").EntryEvidence;
  entryPath?: "current_osu" | "external_transfer" | "unknown";
  visitMode?: "strict" | "compare" | "no_col" | "no_travel";
  specialization?: string;
  ruleEvidence?: import("./rule-resolution.ts").RuleEvidence[];
  milestones?: import("./study-eligibility.ts").Milestone[];
  preferredLimit?: number;
  adjustments?: import("./study-adjustments.ts").StudyEdit[];
  start: string;
  count: number;
  summer: boolean;
  forecast: boolean;
  limit: number;
  heavyLimit: number;
  sensitive: string[];
  honors?: boolean;
  priorCredits?: number;
  degree?: DegreeGoal;
  /** A minor or associate degree still follows undergraduate campus rules. */
  campusPlan?: DegreeGoal;
  campuses?: Record<string, Campus>;
  regional?: Campus[];
  regionalFrom?: string;
};
export type StudyInput = {
  offeringHistory?: SeasonHistory;
  history?: import("./reference-model.ts").StudyHistory;
  experiment?: import("./study-counterfactual.ts").Experiment;
  sequence?: import("./reference-solver-sequence.ts").SequenceRequest;
  tree: RefTree;
  catalog: ProgramCatalog;
  catalogs?: ProgramCatalog[];
  options: StudyOptions;
  plan: Plan;
};
export { planningHorizon, periodLabel } from "./degree-policy.ts";
function knownOrder(kind: string): Ordering | null {
  if (kind === "prerequisite") return "before";
  if (kind === "prerequisite_or_concurrent") return "by";
  if (kind === "concurrent") return "together";
  return null;
}
function asPredicate(
  value: Requisite | null,
  order: Ordering,
  text: string,
  owner: string,
  eligible: Set<string>,
  estimates: ReadonlyMap<string, Estimate>,
  goal?: DegreeGoal,
): Predicate {
  const review: Predicate = {
    op: "review",
    message: text,
    ...(value && goal && { reason: value.op }),
    cost:
      goal?.entryReady &&
      value?.op === "placement" &&
      /(?:math|english) placement|^ENGLISH 1110/i.test(owner + " " + text)
        ? 0
        : value &&
            [
              "permission",
              "placement",
              "program_condition",
              "legacy_credit",
            ].includes(value.op)
          ? 4
          : 1,
  };
  const descend = (node: Requisite) =>
    asPredicate(node, order, text, owner, eligible, estimates, goal);
  if (!value) return review;
  if ((value.op === "course" || value.op === "pattern") && value.code) {
    const code = value.code;
    const required = (candidate: string): Predicate => {
      const grade = estimates.get(candidate)?.grade;
      const course = { op: "course" as const, code: candidate, order };
      if (gradeIssue(grade, value.grade)) return { op: "false" };
      if (value.grade && meetsMinimum(grade, value.grade) === undefined)
        return unverifiedCourse(course);
      return course;
    };
    // The collector incorrectly carried the hosting department across a
    // semicolon for this exact clause. Retain the literal and require review
    // when using the department specified before the first catalog number.
    if (
      owner === "BUSML 3380" &&
      code === "BUSML 2002.01" &&
      /^Prereq: Econ 2001\.01, or equiv\.; and 2002\.01, or equiv\.$/i.test(
        text,
      ) &&
      !eligible.has(code) &&
      eligible.has("ECON 2002.01")
    )
      return {
        op: "all",
        args: [required("ECON 2002.01"), review],
      };
    // Explicit ".xx" is a course family. Bare 1430 in the two Fisher
    // prerequisites can be previewed against the active BDP options, but
    // neither business statistics section is a global alias for STAT 1430.
    const pattern = value.op === "pattern";
    const stat =
      code === "STAT 1430" &&
      ["BUSOBA 2320", "BUSOBA 3230", "BUSOBA 4331"].includes(owner) &&
      /\bStat 1430\b/i.test(text) &&
      !eligible.has(code);
    const intro =
      /^(?:ENGR 118[12]|STAT 34[57]0)$/.test(code) && !eligible.has(code);
    if (goal && !pattern && !stat && !intro) {
      const codes = supportedFamily(code, eligible);
      if (codes.length)
        return {
          op: "all",
          args: [
            {
              op: "any",
              args: codes.map(required),
            },
            review,
          ],
        };
    }
    if (pattern || stat || intro) {
      const base = code.replace(/\.XXH?$/, "");
      const variants = [...eligible].filter((c) =>
        stat
          ? c === "STAT 1430.01" || c === "STAT 1430.02"
          : c.startsWith(base + ".") &&
            (/\.XXH$/.test(code) ? /\.\d{1,2}H$/ : /\.\d{1,2}$/).test(c),
      );
      if (variants.length) {
        const match: Predicate = {
          op: "any",
          args: variants.map(required),
        };
        return stat || intro ? { op: "all", args: [match, review] } : match;
      }
      return pattern ? { op: "false" } : required(code);
    }
    return required(code);
  }
  if ((value.op === "all" || value.op === "any") && value.args?.length) {
    return { op: value.op, args: value.args.map(descend) };
  }
  if (value.arg) {
    const primary = descend(value.arg);
    // The printed, current course suffices for these two wrappers. We do
    // not infer an equivalence or substitute a parenthesized legacy number.
    if (
      value.op === "with_parenthetical_numbers" ||
      value.op === "or_equivalent"
    )
      return primary;
    if (value.op === "minimum_grade" && value.grade) {
      const minimum = value.grade;
      // A failed alternative must stay false inside its OR, not veto
      // another valid course or turn an entire prerequisite into review.
      const restrict = (condition: Predicate): Predicate => {
        if (condition.op === "all" || condition.op === "any")
          return { ...condition, args: condition.args.map(restrict) };
        if (condition.op === "course") {
          const grade = estimates.get(condition.code)?.grade;
          if (gradeIssue(grade, minimum)) return { op: "false" };
          if (meetsMinimum(grade, minimum) === undefined)
            return unverifiedCourse(condition);
        }
        return condition;
      };
      return { op: "all", args: [restrict(primary), review] };
    }
    if (value.op === "minimum_grade" || value.op === "linked_clause")
      return { op: "all", args: [primary, review] };
  }
  return review;
}

// OSU Registrar, Buckeye's Guide to Academic Policies, Class standing.
// Use only an unambiguous undergraduate minimum. A permission alternative,
// honors designation or major admission still needs review.
function standingFloor(expression: Requisite | null, text: string): number {
  const required = (node: Requisite | null): boolean =>
    !!node &&
    (node.op === "standing" ||
      (node.op === "all" && !!node.args?.some(required)));
  if (!required(expression)) return 0;
  // The structured predicate confirms a required standing. The phrase
  // names both admissible ranks, with no permission/alternative waiver.
  if (
    !/\b(?:permission|consent|equiv|waiv\w*)\b/i.test(text) &&
    /^Prereq:\s*(?:Jr\.?|Junior) or (?:Sr\.?|Senior) standing(?:\.|,? and [^;]*)?$/i.test(
      text,
    ) &&
    !/\bor\b/i.test(
      text
        .split(/standing/i)
        .slice(1)
        .join(" "),
    )
  )
    return 60;
  const matches = [
    ...text.matchAll(
      /\b(soph(?:omore)?|jr|junior|sr|senior)\.?\s+standing\b/gi,
    ),
  ];
  if (
    matches.length !== 1 ||
    /\b(?:or|and\/or)\s+(?:a\s+)?(?:soph(?:omore)?|jr|junior|sr|senior|permission|consent)\b/i.test(
      text,
    )
  )
    return 0;
  const rank = matches[0][1].toLowerCase();
  return rank.startsWith("soph") ? 30 : rank.startsWith("j") ? 60 : 90;
}

// Use the original reports before academicRows coalesces attempts by status.
// Duplicate observations cannot establish extra credit, and an unknown amount
// establishes no minimum. A confirmed total can still replace this lower bound.
function standingEvidence(plan: Plan, before: string) {
  const { semesters } = resultPlan(plan);
  const earned = new Map<string, number>();
  const dated = new Map<string, number>();
  const latest = new Map<string, string>();
  // If the same non-repeat appears completed on two different dates,
  // never unlock class standing before both reports support it. Leave a
  // separately identified retake or external award independent.
  for (const semester of semesters) {
    if (
      semester.creditOrigin === "transfer" ||
      semester.creditOrigin === "exam"
    )
      continue;
    for (const c of semester.courses) {
      if (c.repeated || academicStatus(c, semester) !== "completed") continue;
      const t = (semester.term ?? c.term)?.replaceAll(" ", "");
      if (!t) continue;
      const key = c.subject + " " + c.number;
      const date = semesterCatalogCode(t);
      if ((latest.get(key) ?? "") < date) latest.set(key, date);
    }
  }
  for (const semester of semesters)
    for (const course of semester.courses) {
      const status = academicStatus(course, semester);
      if (status !== "completed" && status !== "in-progress") continue;
      const term =
        semester.creditOrigin === "exam" || semester.creditOrigin === "transfer"
          ? null
          : (semester.term ?? course.term)?.replaceAll(" ", "");
      const identity = course.subject + " " + course.number;
      const code = degreeCreditKey(identity);
      const amount = units(course.credits ?? 0);
      if (!term || semesterCatalogCode(term) < before) {
        if (
          status === "completed" &&
          (course.repeated ||
            semester.creditOrigin === "exam" ||
            semester.creditOrigin === "transfer" ||
            (latest.get(identity) ?? "") < before)
        )
          earned.set(code, Math.min(earned.get(code) ?? Infinity, amount));
      } else {
        const key = term + " " + code;
        dated.set(key, Math.min(dated.get(key) ?? Infinity, amount));
      }
    }
  const total = [...earned.values()].reduce((n, k) => n + k, 0) / units(1);
  return { earned, dated, total };
}

export function recordedHours(plan: Plan, before: string) {
  return standingEvidence(plan, before).total;
}

function isSurvey(title: string) {
  return /^(?:(?:University|College|Department|CFAES|ATI|College and Department|College of Business) )?Survey(?: Courses?)?$|^GE Launch Seminar$/i.test(
    title.trim(),
  );
}

export function prepareStudy(input: StudyInput) {
  const { plan, tree, catalog, options } = input;
  const blocked = transitionBlock(
    plan,
    tree.program,
    !!options.exploration ||
      options.entryPath === "external_transfer" ||
      options.entryPath === "current_osu",
  );
  if (blocked) throw Error(blocked);
  const transition = transitionPolicy(input);
  const program = tree.program,
    version = tree.version;
  if (
    program.hold ||
    version.state === "hold" ||
    version.state === "metadata_only" ||
    !version.treeId ||
    !tree.nodes.length ||
    tree.nodes[0]?.path !== "0" ||
    tree.nodes.length + tree.omitted !== version.nodeCount ||
    !program.versions.some(
      (v) => v.id === version.id && v.treeId === version.treeId,
    ) ||
    catalog.edition !== referenceEdition ||
    tree.edition !== catalog.edition ||
    program.id !== catalog.programId ||
    version.id !== catalog.versionId ||
    catalog.status !== "published" ||
    !catalog.publication ||
    !catalog.terms.length
  )
    throw Error("reference_mismatch");
  if (
    (options.preferredLimit !== undefined &&
      (!Number.isFinite(options.preferredLimit) ||
        options.preferredLimit < 1 ||
        options.preferredLimit > options.limit)) ||
    !Number.isFinite(options.limit) ||
    options.limit < 1 ||
    options.limit > 30 ||
    !Number.isInteger(options.heavyLimit) ||
    options.heavyLimit < 0 ||
    options.heavyLimit > 20 ||
    options.sensitive.length > 40
  )
    throw Error("invalid_limits");
  const periods = planningHorizon(options.start, options.count, options.summer);
  const standing = standingEvidence(plan, periods[0]);
  const priorCredits = options.priorCredits ?? standing.total;
  if (!Number.isFinite(priorCredits) || priorCredits < 0 || priorCredits > 999)
    throw Error("invalid_prior_credits");
  const index = campusIndex(input);
  const pendingTransfer = periods.some(index.awaitingTransfer);
  const projection = degreeBranches(input, index);
  const intent = studyIntent(input, projection.tree);
  const introductions = new Set(
    projection.tree.nodes
      .filter((n) => isSurvey(n.title))
      .flatMap((n) => n.options),
  );
  const department =
    options.degree && program.college === "Agriculture"
      ? departmentSurveys(program.code)
      : new Set<string>();
  const nested = options.degree
    ? nestedSurveys(projection.tree)
    : new Set<string>();
  for (const c of nested) introductions.add(c);
  const conflicts = disputedAttempts(plan);
  const observations = academicRows(plan, conflicts, "workload");
  // Supplemental offerings may resolve a locked course outside this program.
  // Only explicit options of the current tree can create candidate slots.
  const major = new Set(projection.tree.nodes.flatMap((node) => node.options));
  const language = options.degree?.language;
  const languageChoices = new Set(
    projection.tree.nodes
      .filter(
        (n) =>
          /\b(?:world|foreign) language\b/i.test(n.title) &&
          language &&
          n.options.some((c) => c.startsWith(language + " ")),
      )
      .flatMap((n) => n.options),
  );
  const candidates = options.degree ? supportPool(index, major) : major;
  const possibleSurvey = universitySurvey(plan, {
    rows: observations,
    conflicts,
  });
  // A same-code external award may own the board row. Keep the institutional
  // attempt's date and workload; standing and the budget still deduplicate it.
  if (
    options.degree &&
    possibleSurvey &&
    !observations.includes(possibleSurvey.row) &&
    observations.some(
      (r) =>
        r.term === "credit" &&
        r.course.subject + " " + r.course.number === possibleSurvey.code,
    ) &&
    !observations.some(
      (r) =>
        r.term !== "credit" &&
        r.course.subject + " " + r.course.number === possibleSurvey.code,
    )
  ) {
    observations.push(possibleSurvey.row);
  }
  const career = referenceCareer(program);
  const { offerings } = index;
  const additional = degreeOptions(input, index);
  for (const code of additional) candidates.add(code);
  const affinity = studyRelevance(program, options.degree);
  const electives = options.degree
    ? electiveSignals(projection.tree, affinity)
    : undefined;
  const breadth = breadthCandidates(input, index, major, affinity);
  for (const code of breadth.keys()) candidates.add(code);
  let carry = 0;
  const countedCarry = new Set<string>();
  const surveyPaths = projection.tree.nodes.filter(
    (n) => isUniversitySurvey(n.title) && !n.check,
  );
  const surveyOptions = new Set([
    ...nested,
    ...surveyPaths.flatMap((n) => n.options),
  ]);
  const preferences = studentPreferences(options);
  const reservations: ForecastReservation[] = [];
  const existingMix: import("./study-mix.ts").ExistingWork[] = [];
  const projectedBase = periods.map(() => 0);
  const base: Load[] = periods.map(() => ({
    amount: 0,
    heavy: 0,
    effort: 0,
    blocked: false,
  }));
  const fixed: Record<string, number> = {};
  const observationsByCode = new Map<string, (typeof observations)[number]>();
  const checks: StudyIssue[] = [...projection.checks],
    gaps: StudyIssue[] = [];
  if (transition.pendingNursing)
    checks.push({ path: "", kind: "condition", title: "BSN · NURSING-BS" });
  for (const conflict of conflicts) {
    const [title, term] = conflict.split("|");
    const at = periods.indexOf(semesterCatalogCode(term));
    if (at >= 0) base[at].blocked = true;
    gaps.push({ path: "", kind: "load_conflict", title, detail: term });
  }
  const estimates = new Map<string, Estimate>();
  const existing = new Set<string>();
  const historicalPlans = new Set<string>();
  const inactiveCodes = new Set<string>();
  const inactive = new Map(
    (plan.schedule.groups ?? []).flatMap((group) =>
      group.kind === "alternatives"
        ? group.courseIds
            .filter((id) => id !== group.selectedCourseId)
            .map((id) => [id, group.title] as const)
        : [],
    ),
  );
  // Board rows exclude unselected alternatives. Preserve that choice when
  // suggesting new courses as addPlanningCourse would otherwise select one.
  for (const s of resultPlan(plan).semesters)
    for (const c of s.courses) {
      if (
        c.status !== "planned" ||
        !c.subject ||
        !c.number ||
        !c.id ||
        !inactive.has(c.id)
      )
        continue;
      const code = c.subject + " " + c.number;
      if (!candidates.has(code) || inactiveCodes.has(code)) continue;
      inactiveCodes.add(code);
      checks.push({
        kind: "alternative",
        title: code,
        path: "",
        detail: inactive.get(c.id),
      });
    }
  const level = referenceCareerKey(program) === "LAW" ? "Law" : program.career;
  const exclusionKeys = new Set([
    ...candidates,
    ...observations.map((row) => row.course.subject + " " + row.course.number),
  ]);
  const familyCache = new Map<string, string[]>();
  function familyMentions(mentions: string[]) {
    return mentions.flatMap((c) => {
      if (!familyCache.has(c))
        familyCache.set(c, expandCreditFamily(c, exclusionKeys));
      return familyCache.get(c)!;
    });
  }
  function relevantExclusions(owner: string, text: string, mentions: string[]) {
    if (options.degree) {
      const subsequent = futureMathCredit(owner, text, exclusionKeys);
      mentions = familyMentions(mentions).filter(
        (c) =>
          !subsequent.includes(c) && !forwardExclusion(owner, c, text, index),
      );
    }
    // OSU's 1121/1200 credit exclusion has an explicit date, not a blanket ban.
    if (
      owner === "EARTHSC 1200" &&
      /1121 prior to Au(?:tumn)? ['’]?(?:20)?21\b/i.test(text)
    ) {
      const lecture = observations.find(
        (row) =>
          row.course.subject === "EARTHSC" && row.course.number === "1121",
      );
      const when = lecture?.course.term ?? lecture?.semester.term;
      if (
        (!lecture && periods[0] >= "1218" && options.degree) ||
        (when && semesterCatalogCode(when.replaceAll(" ", "")) >= "1218") ||
        (!when && lecture && options.degree?.recentEarthScience)
      )
        return mentions.filter((c) => c !== "EARTHSC 1121");
    }
    return mentions;
  }
  const scheduled: {
    code: string;
    at: number;
    row: TermOffering;
    amount: number;
    projected: boolean;
  }[] = [];
  const lockedExclusions = new Set<string>();
  const unknownTerms = new Set<number>();
  const pinnedFor = pinnedCampuses(plan, observations);
  const validPlacements = placedCatalogEvidence(plan);
  // A saved draft may have been created under a different admission date
  // or Honors setting. Keep its workload, but never infer eligibility.
  function eligibleInTerm(code: string, row: TermOffering, term: string) {
    if (!transition.permits(code, row, term)) return false;
    if (!options.honors && /\dH$/.test(code)) return false;
    // Program-only catalog restrictions concern the declared specialization.
    // Admission to a college alone never authenticates that declaration.
    const major = options.specialization;
    if (
      major &&
      major !== "admitted" &&
      row.rules.some(
        (r) =>
          r.kind === "restriction" &&
          /open only to majors in|enrollment in the .+ (?:specialization|major)/i.test(
            r.text,
          ),
      ) &&
      (major === "pending" ? row.term === term : term < major)
    )
      return false;
    const admission = options.degree?.admission;
    return (
      !admission ||
      admission === "admitted" ||
      !(admission === "pending" ? row.term === term : term < admission) ||
      !row.rules.some(
        (rule) =>
          rule.kind !== "exclusion" &&
          !/\bnot (?:open|available) to students enrolled|;\s*or\b/i.test(
            rule.text,
          ) &&
          /(?:admission to|enroll(?:ed|ment) in|open only to|not open to pre-business).*?(?:major|program|students)/i.test(
            rule.text,
          ),
      )
    );
  }
  const forecast: {
    at: number;
    code: string;
    amount: number;
    eligible: number;
    suggested: number;
  }[] = [];
  for (const row of observations) {
    const { course, term } = row;
    if (["failed", "withdrawn", "dropped"].includes(course.status)) continue;
    const code =
      course.subject && course.number && course.kind === "course"
        ? course.subject + " " + course.number
        : null;
    const termCode =
      term === "credit" || term === "unassigned"
        ? null
        : semesterCatalogCode(term);
    const at = termCode ? periods.indexOf(termCode) : -1;
    if (code && conflicts.has(code + "|" + term)) {
      // Conflicting dates, credit or campuses have already blocked affected terms. Do not
      // promote the display row to a credential, prerequisite or placement.
      existing.add(code);
      continue;
    }
    const usable =
      course.evidenceRole === "observation" && course.status !== "unknown";
    const completed = course.status === "completed" && usable;
    const when = termCode ? periods.filter((p) => p < termCode).length : null;
    // An omitted summer lies strictly between two modeled semesters. Its
    // completed prerequisites are available in autumn, never in spring.
    const slot =
      when === null
        ? completed
          ? -1
          : null
        : termCode! < periods[0]
          ? -1
          : at >= 0
            ? at
            : when - 0.5;
    const campus = academicCampus(plan, course, term, row.semester);
    const live =
      code && termCode && index.accepts(termCode, campus, course.draftCampus)
        ? index.at(code, termCode, campus)
        : null;
    // A saved plan's estimate may come from a different term or campus.
    // Retain transcript evidence, but require the exact catalog for a plan.
    const planned = course.status === "planned";
    // A plan before the requested horizon is neither earned credit nor an
    // immovable future commitment. Preserve the record and flag it for review.
    if (planned && at < 0 && course.id) historicalPlans.add(course.id);
    // An opt-in course location is not permission to rewrite a board's
    // home campus. Keep the seat's known workload while the conflict
    // prevents both assignment and use as prerequisite evidence.
    const board = planned && at >= 0 ? pinnedFor(term) : undefined;
    const routeConflict =
      !!board && !!termCode && board !== index.home(termCode);
    const proof = planned ? course.catalogPlacement : null;
    const liveHours = exactHours(live);
    const workloadHours =
      termCode && live === undefined
        ? index.existingHours(course, termCode, campus)
        : liveHours;
    const mismatch =
      (!!termCode &&
        staleDraftScope(plan, course, term, index.home(termCode))) ||
      (!!proof &&
        (!course.id ||
          !validPlacements.has(course.id) ||
          (!!termCode &&
            !!proof.homeCampus &&
            proof.homeCampus !== index.home(termCode)) ||
          proof.career !== level ||
          proof.campus !== campus ||
          proof.term !== term ||
          proof.hours !== liveHours));
    const registered = course.status === "in-progress";
    const creditKey = code && degreeCreditKey(code);
    if (
      registered &&
      usable &&
      termCode &&
      termCode < periods[0] &&
      creditKey &&
      !standing.earned.has(creditKey) &&
      !countedCarry.has(creditKey)
    ) {
      carry += units(course.credits ?? 0);
      countedCarry.add(creditKey);
    }
    const outsideProgram =
      !!program.campuses.length && !program.campuses.includes(campus);
    // Retain a previously saved hypothesis as a reservation, even if its
    // term was published in the meantime. Confirmation is a separate edit.
    const tentative =
      planned &&
      (course.studySuggestion ||
        course.draftCampus?.campus === "COL" ||
        outsideProgram ||
        (termCode && index.awaitingTransfer(termCode)));
    const reservation: ForecastReservation | null =
      planned &&
      usable &&
      !mismatch &&
      !routeConflict &&
      code &&
      termCode &&
      at >= 0
        ? tentative && live?.verifiedRules && liveHours !== null
          ? {
              code,
              term: termCode,
              campus,
              observedTerm: termCode,
              alternatives: [code],
              hours: liveHours,
            }
          : draftReservation(
              { ...input, tree: projection.tree },
              index,
              code,
              termCode,
              campus,
              course.draftCampus,
            )
        : null;
    // A previously saved hypothesis preserves the restrictions of the
    // observed offering, at the actual position of its reserved semester.
    let evidence =
      live ??
      (reservation && code
        ? index.at(code, reservation.observedTerm, campus)
        : null);
    let unknownVariant = false;
    if (reservation?.path) {
      // A family reserves the common hours only. Carry its constraints
      // through the same solver as an exact observation only when every
      // available variant agrees. No suffix is selected or certified.
      const common = sharedVariantRules(index, reservation);
      const priorVariant = observations.some(
        (row) =>
          row.course !== course &&
          reservation.alternatives.includes(
            row.course.subject + " " + row.course.number,
          ) &&
          ["completed", "in-progress", "planned"].includes(row.course.status),
      );
      if (common && !priorVariant) {
        evidence = common;
      } else {
        unknownVariant = true;
        for (const c of reservation.alternatives) existing.add(c);
      }
      checks.push({
        path: reservation.path,
        kind: "condition",
        title: reservation.code,
        options: reservation.alternatives,
      });
    }
    const restricted =
      routeConflict ||
      unknownVariant ||
      (planned &&
        !!code &&
        !!termCode &&
        !!evidence &&
        (course.userStatus !== "registered"
          ? !eligibleInTerm(code, evidence, termCode)
          : !transition.permits(code, evidence, termCode)));
    if (restricted && !routeConflict && code)
      gaps.push({ path: "", kind: "condition", title: code, detail: term });
    if (reservation && !restricted) {
      reservations.push(reservation);
      intent.observe(course, term, reservation);
      projectedBase[at] += units(reservation.hours);
      for (const alternative of reservation.alternatives)
        existing.add(alternative);
    }
    const conflicting =
      mismatch ||
      (registered &&
        course.credits !== null &&
        liveHours !== null &&
        course.credits !== liveHours);
    // Keep actual enrollment units. A draft's credit only comes from its
    // precise published offering, never its imported estimate or another level.
    const hours = completed
      ? course.credits
      : planned
        ? mismatch
          ? null
          : (reservation?.hours ?? workloadHours)
        : (course.credits ?? workloadHours);
    const unverifiedPlan =
      planned &&
      (restricted ||
        at < 0 ||
        !!tentative ||
        !live?.verifiedRules ||
        hours === null);
    if (at >= 0) {
      const load = base[at];
      if (conflicting || hours === null || !usable) {
        load.blocked = true;
        unknownTerms.add(at);
        gaps.push({
          path: "",
          title: code ?? term,
          kind: conflicting ? "load_conflict" : "unknown_load",
          detail: periodLabel(periods[at]),
        });
      }
      if (hours !== null && usable) {
        const amount = units(hours);
        load.amount += amount;
        if (code) {
          const eligible =
            unverifiedPlan || conflicting
              ? 0
              : Math.min(
                  amount,
                  standing.dated.get(term + " " + degreeCreditKey(code)) ??
                    amount,
                );
          forecast.push({
            at,
            code,
            amount,
            eligible,
            suggested: reservation && !restricted ? amount : eligible,
          });
        }
      }
      if (code) {
        const weight = preferences.load(code, evidence);
        existingMix.push({
          at,
          code,
          areas: weight.areas,
          project: weight.project,
          role:
            course.studySuggestion?.kind === "elective"
              ? "breadth"
              : major.has(code)
                ? "program"
                : undefined,
        });
        load.heavy += weight.heavy;
        load.effort += weight.effort;
      }
    }
    if (!code) continue;
    if (
      completed &&
      slot !== null &&
      at < 0 &&
      slot > 0 &&
      slot < periods.length - 1 &&
      termCode
    ) {
      const amount =
        standing.dated.get(term + " " + degreeCreditKey(code)) ?? 0;
      forecast.push({
        at: slot,
        code,
        amount,
        eligible: amount,
        suggested: amount,
      });
    }
    existing.add(code);
    if (restricted) continue;
    if (
      (planned || registered) &&
      usable &&
      at >= 0 &&
      evidence &&
      !conflicting
    ) {
      if (evidence.verifiedRules && hours !== null)
        scheduled.push({
          code,
          at,
          row: evidence,
          amount: units(hours),
          projected: !!reservation,
        });
      else
        for (const rule of evidence.rules)
          checks.push({
            path: "",
            title: code,
            kind: "condition",
            detail: rule.text,
          });
    }
    if (!mismatch && !routeConflict && usable && evidence?.verifiedRules)
      for (const clause of evidence.rules)
        if (clause.kind === "exclusion") {
          for (const item of relevantExclusions(
            code,
            clause.text,
            clause.mentions,
          ))
            if (item !== code) lockedExclusions.add(item);
        }
    // A transfer section taken at OSU is legitimate. An external course
    // with the same number is not institutional orientation evidence.
    // Keep its credit and the original record; never offer a second copy.
    if (
      options.degree &&
      surveyOptions.has(code) &&
      (term === "credit" ||
        row.semester.creditOrigin === "exam" ||
        row.semester.creditOrigin === "transfer")
    ) {
      checks.push({
        path: "",
        title: code,
        kind: "condition",
        detail: "University Survey",
      });
      continue;
    }
    // Projected capacity is not a transcript match. It may support later
    // projections under this name, never an exact placement or earned credit.
    if (reservation && slot !== null) {
      // A retake still occupies capacity. It never replaces an earlier,
      // observed attempt as the proof supporting a prerequisite.
      if (fixed[code] !== undefined && fixed[code] <= slot) continue;
      observationsByCode.delete(code);
      fixed[code] = slot;
      estimates.set(code, {
        code,
        hours: reservation.hours,
        fixed: true,
        rank: 0,
        available: true,
      });
      continue;
    }
    if (!usable || slot === null || unverifiedPlan || conflicting) {
      checks.push({
        path: "",
        title: code,
        kind:
          planned && at < 0 && termCode && termCode > periods[0]
            ? "outside"
            : "locked",
        detail: term,
      });
      continue;
    }
    if (!completed)
      checks.push({ path: "", title: code, kind: "locked", detail: term });
    if (
      fixed[code] === undefined ||
      fixed[code] > slot ||
      (fixed[code] === slot && !observationsByCode.has(code))
    ) {
      fixed[code] = slot;
      observationsByCode.set(code, row);
      estimates.set(code, {
        code,
        grade: completed ? effectiveGrade(course) : undefined,
        hours: hours ?? 0,
        fixed: true,
        rank: 0,
        available: true,
      });
    }
  }
  // Retakes use full capacity. Without an explicit repeat-for-credit rule,
  // only the first eligible attempt may raise later standing. Keep the same
  // load deduction for search, final validation and the independent oracle.
  const counted = new Set(standing.earned.keys());
  const tentativeByKey = new Map<string, number>();
  const betweenTerms = periods.map(() => 0);
  const budgeted = new Set([...counted, ...countedCarry]);
  let scheduledCredits = 0;
  for (const { at, code, amount, eligible, suggested } of forecast.sort(
    (a, b) => a.at - b.at,
  )) {
    const key = degreeCreditKey(code);
    if (suggested > 0 && !budgeted.has(key)) {
      budgeted.add(key);
      scheduledCredits += suggested;
      if (options.degree && suggested > eligible && Number.isInteger(at)) {
        tentativeByKey.set(key, suggested - eligible);
        for (let i = at + 1; i < base.length; i++)
          base[i].tentativePrior =
            (base[i].tentativePrior ?? 0) + suggested - eligible;
      }
    }
    const credit = counted.has(key) ? 0 : eligible;
    if (credit > 0) {
      counted.add(key);
      // Once a later published attempt earns this identity, replace its
      // hypothetical contribution from this point forward (incl. summer).
      const tentative = tentativeByKey.get(key);
      if (tentative)
        for (let i = Math.floor(at) + 1; i < base.length; i++)
          base[i].tentativePrior = (base[i].tentativePrior ?? 0) - tentative;
    }
    if (!Number.isInteger(at)) {
      // An already completed summer can advance autumn standing without
      // occupying a spring seat or permitting any new summer placements.
      for (let i = Math.ceil(at); i < periods.length; i++)
        betweenTerms[i] += credit;
    } else if (credit < amount)
      base[at].unverified = (base[at].unverified ?? 0) + amount - credit;
  }
  const practice = new Map<number, FieldReserve>();
  const savedFields = new Map<
    number,
    NonNullable<ReturnType<typeof fieldReserve>>
  >();
  if (options.degree)
    for (const saved of reservations) {
      if (!saved.code.startsWith("SOCWORK 4188.")) continue;
      const seminar = index.at(saved.code, saved.observedTerm, saved.campus);
      const at = periods.indexOf(saved.term);
      if (!seminar || at < 0 || practice.has(at)) continue;
      const group = fieldReserve(projection.tree, index, seminar, existing);
      if (!group) continue;
      practice.set(at, group.reserve);
      savedFields.set(at, group);
      base[at].reserve = units(group.reserve.hours);
      const weight = preferences.load(group.reserve.code, group.placement);
      existingMix.push({ at, code: group.reserve.code, areas: weight.areas });
      base[at].heavy += weight.heavy;
      base[at].effort += weight.effort;
    }
  for (let i = 0; i < periods.length; i++) {
    const t = periodLabel(periods[i]);
    const pinned = pinnedFor(t);
    if (
      (pinned && index.home(periods[i]) !== pinned) ||
      !index.catalogs.has(index.home(periods[i]))
    ) {
      base[i].blocked = true;
      gaps.push({
        path: "",
        title: t,
        kind: "campus",
        detail: pinned ?? index.home(periods[i]),
      });
    }
    if (
      base[i].amount + (base[i].reserve ?? 0) > units(options.limit) ||
      base[i].heavy > options.heavyLimit
    ) {
      base[i].blocked = true;
      gaps.push({ path: "", title: t, kind: "capacity" });
    }
  }
  const missingDegreeCampus =
    !!program.campuses.length &&
    !periods.some((t) => program.campuses.includes(index.home(t)));
  const localPreparation =
    missingDegreeCampus && transition.preparation && !!options.degree;
  const invalidCampus = missingDegreeCampus && !localPreparation;
  if (missingDegreeCampus) {
    gaps.push({
      path: "0",
      title: program.title,
      kind: "campus",
      detail: catalog.campus,
    });
  }
  // Use the same accepted attempts as the placement compiler. Plan records
  // carry dates and grades, but never establish independent authorization.
  const ruleFacts = [...(options.milestones ?? [])];
  if (options.ruleEvidence?.length) {
    for (const [id, at] of Object.entries(fixed)) {
      const row = observationsByCode.get(id);
      const effectiveTerm = row
        ? row.term === "credit" || row.term === "unassigned"
          ? undefined
          : semesterCatalogCode(row.term)
        : periods[at];
      // Never use a local copy of the same attempt to override a dated,
      // verified decision. A separate retake has its own effective term.
      if (
        ruleFacts.some(
          (m) =>
            m.id === id &&
            m.effectiveTerm === effectiveTerm &&
            m.sourceKind !== "self" &&
            m.verifiedAsOf &&
            (m.state === "unmet" || m.state === "confirmed"),
        )
      )
        continue;
      ruleFacts.push({
        id,
        effectiveTerm,
        state: !effectiveTerm
          ? "unknown"
          : row?.course.status === "completed"
            ? "confirmed"
            : "projected",
        grade: estimates.get(id)?.grade,
        sourceKind: "plan",
        verifiedAsOf: null,
      });
    }
  }
  const slots = new Map<string, Slot[]>();
  const eligible = new Set([
    ...Array.from(offerings.keys()).filter((code) => candidates.has(code)),
    ...Object.keys(fixed),
  ]);
  function constraints(code: string, row: TermOffering, term: string) {
    const beforeCreditOf: string[] = [];
    const depends: Predicate[] = [],
      excludes: string[] = [],
      review: string[] = [];
    let minimumPrior = 0;
    if (options.ruleEvidence?.length) {
      const rules = applicableRules(
        {
          question: "registration",
          term,
          courseId: row.courseId,
          offering: row.offering,
          code,
          campus: row.campus,
          career: tree.program.career,
        },
        options.ruleEvidence,
      );
      // Only uncontested predicates may prune. Re-evaluate competing paths on a complete assignment.
      if (
        rules.length &&
        new Set(rules.map((r) => JSON.stringify(r.condition))).size === 1
      ) {
        const r = rules[0];
        if (r.condition && rules.every((x) => x.parseStatus === "structured")) {
          const predicate = rulePredicate(r.condition, term, ruleFacts);
          if (predicate) depends.push(predicate);
        } else review.push("rule_unknown");
      }
    }
    let alternate: Predicate | null = null;
    for (const rule of row.rules) {
      if (options.degree && sequenceException(code, rule, program.code)) {
        review.push(rule.text);
        continue;
      }
      const scoped = majorClause(input, row, rule);
      if (scoped) {
        depends.push(
          asPredicate(
            scoped,
            "before",
            rule.text,
            code,
            eligible,
            estimates,
            options.degree,
          ),
        );
        review.push(rule.text);
        continue;
      }
      const order = knownOrder(rule.kind);
      if (order) {
        const predicate =
          (options.degree
            ? sequencePredicate(input, index, row, rule, eligible)
            : null) ??
          asPredicate(
            rule.expression,
            order,
            rule.text,
            code,
            eligible,
            estimates,
            options.degree,
          );
        const clause = options.degree
          ? routeClause(
              code,
              rule,
              projection.tracks.map((t) => t.selected.title),
            )
          : rule;
        const listed =
          options.degree && predicate.op === "review"
            ? literalLists(code, clause, order, eligible)
            : [];
        const group: Predicate = listed.length
          ? { op: "all", args: [...listed, predicate] }
          : predicate;
        if (alternate) {
          depends.push({ op: "any", args: [alternate, group] });
          alternate = null;
        } else if (
          options.degree &&
          /;\s*or\s*$/i.test(rule.text) &&
          rule.expression?.op === "linked_clause"
        )
          alternate = group;
        else depends.push(group);
        if (options.degree && career === "Undergraduate") {
          minimumPrior = Math.max(minimumPrior, standaloneRank(clause.text));
        }
        if (career === "Undergraduate" && order === "before")
          minimumPrior = Math.max(
            minimumPrior,
            standingFloor(rule.expression, rule.text),
          );
        if (rule.parse === "reference_expression") review.push(rule.text);
      } else if (rule.kind === "exclusion") {
        if (
          code === "EARTHSC 1200" &&
          options.degree?.recentEarthScience &&
          rule.mentions.includes("EARTHSC 1121")
        )
          review.push(rule.text);
        if (options.degree)
          beforeCreditOf.push(
            ...familyMentions(rule.mentions).filter((c) =>
              forwardExclusion(code, c, rule.text, index),
            ),
            ...futureMathCredit(code, rule.text, exclusionKeys),
          );
        excludes.push(
          ...relevantExclusions(code, rule.text, rule.mentions).filter(
            (c) => c !== code,
          ),
        );
        if (
          !rule.mentions.length ||
          rule.parse === "text_only" ||
          rule.mentions.some((c) => c.includes(".XX"))
        )
          review.push(rule.text);
      } else review.push(rule.text);
    }
    if (alternate) depends.push(alternate);
    if (
      options.degree?.language &&
      row.tags?.includes("F8") &&
      code.startsWith(options.degree.language + " ")
    ) {
      const level = / 110([23])(?:\.|$)/.exec(code);
      if (level) {
        const prefix =
          options.degree.language + " 110" + (Number(level[1]) - 1);
        const choices = [...eligible].filter(
          (c) => c === prefix || c.startsWith(prefix + "."),
        );
        if (choices.length)
          depends.push({
            op: "any",
            args: choices.map((c) => ({
              op: "course",
              code: c,
              order: "before",
            })),
          });
      }
    }
    if (
      language &&
      language !== "proficiency" &&
      languageChoices.has(code) &&
      code.startsWith(language + " ") &&
      / 2\d{3}/.test(code) &&
      row.rules.some(
        (r) => r.kind === "prerequisite" && /\b1103(?:\.|,| |$)/.test(r.text),
      )
    ) {
      const family = language + " 1103";
      const allowed = [...eligible].filter(
        (c) =>
          (c === family || c.startsWith(family + ".")) &&
          row.rules.some(
            (r) =>
              r.kind === "prerequisite" &&
              (r.mentions.includes(c) || r.mentions.includes(family)),
          ),
      );
      if (
        allowed.length &&
        !depends.some((d) => d.op === "course" && allowed.includes(d.code))
      )
        depends.push({
          op: "any",
          args: allowed.map((c) => ({
            op: "course",
            code: c,
            order: "before",
          })),
        });
    }
    if (options.degree && (code === "GENED 4001" || code === "HTHRHSC 4001")) {
      minimumPrior = Math.max(90, minimumPrior);
      if (!depends.flatMap(dependencies).includes("GENED 1201"))
        depends.push({ op: "course", code: "GENED 1201", order: "before" });
    }
    return {
      depends,
      excludes,
      review,
      minPrior: units(minimumPrior),
      ...(beforeCreditOf.length && { beforeCreditOf }),
    };
  }
  function pairedConstraints(
    code: string,
    row: TermOffering,
    group: ReturnType<typeof fieldReserve>,
    term: string,
  ) {
    const req = constraints(code, group?.seminar ?? row, term);
    // The Mansfield catalog expresses the biology requirement in hours
    // rather than course numbers. Preserve its review and order the BSN
    // biology choice before this course, including in forecast terms.
    if (
      transition.priority.has(code) &&
      row.rules.some(
        (r) =>
          r.kind === "prerequisite" &&
          /3 sem cr hrs in Biological Sciences/i.test(r.text),
      )
    ) {
      const alternatives = [...eligible].filter(
        (c) =>
          c.startsWith("BIOLOGY ") &&
          transition.priority.has(c) &&
          ((estimates.get(c)?.hours ?? 0) >= 3 ||
            (!existing.has(c) &&
              offerings.has(c) &&
              [...offerings.get(c)!.values()].every(
                (o) => (exactHours(o) ?? 0) >= 3,
              ))),
      );
      if (alternatives.length)
        req.depends.push({
          op: "any",
          args: alternatives.map((c) => ({
            op: "course",
            code: c,
            order: "before",
          })),
        });
    }
    if (localPreparation || transition.conditional(code, row))
      req.review.push(program.code);
    if (group) {
      const other = constraints(group.placement.code, group.placement, term);
      req.depends.push(...other.depends);
      req.excludes.push(...other.excludes);
      req.review.push(...other.review);
      req.minPrior = Math.max(req.minPrior, other.minPrior);
      if (other.beforeCreditOf)
        req.beforeCreditOf = [
          ...(req.beforeCreditOf ?? []),
          ...other.beforeCreditOf,
        ];
    }
    return req;
  }
  // The base already contains these loads. Keep their constraints separate
  // from both earned credit and the optional decision variables.
  const locked = scheduled.map(({ code, at, row, amount, projected }) => ({
    code,
    slot: {
      at,
      amount,
      ...preferences.load(code, row),
      observedTerm: row.term,
      campus: row.campus,
      projected,
      ...pairedConstraints(
        code,
        row,
        savedFields.get(at)?.reserve.seminar === code
          ? savedFields.get(at)
          : undefined,
        periods[at],
      ),
    },
  }));
  const takenCredit = new Map(
    [...existing].map((code) => [degreeCreditKey(code), code]),
  );
  const siblings = new Map<string, string[]>();
  for (const code of candidates) {
    const key = degreeCreditKey(code);
    if (!siblings.has(key)) siblings.set(key, []);
    siblings.get(key)!.push(code);
  }
  for (const [code, terms] of offerings) {
    if (
      !candidates.has(code) ||
      existing.has(code) ||
      inactiveCodes.has(code) ||
      lockedExclusions.has(code) ||
      (!options.honors && /\dH$/.test(code))
    )
      continue;
    const key = degreeCreditKey(code);
    const prior = takenCredit.get(key);
    if (prior && prior !== code) {
      if (major.has(code))
        checks.push({
          path: "",
          title: code,
          kind: "condition",
          detail: prior,
        });
      continue;
    }
    const crossListed = siblings.get(key)?.filter((c) => c !== code) ?? [];
    const choices: Slot[] = [];
    const introductory = introductions.has(code) || surveyOptions.has(code);
    if (
      possibleSurvey &&
      (surveyOptions.has(code) ||
        [...terms.values()].some((row) =>
          row?.rules.some(
            (clause) =>
              clause.kind === "exclusion" &&
              /credit for any (?:OSU )?survey course/i.test(clause.text),
          ),
        ))
    ) {
      checks.push({
        path: "",
        kind: "condition",
        title: code,
        detail: possibleSurvey.code,
      });
      continue;
    }
    for (let at = 0; at < periods.length; at++) {
      const term = periods[at];
      // Home wins ties. A secondary campus is permitted only after opting in.
      const goal = options.degree;
      const allowed = index.candidates(code, term).filter((r) => {
        if (
          localPreparation &&
          (r.campus !== index.home(term) || transition.conditional(code, r))
        )
          return false;
        if (
          !goal &&
          program.campuses.length &&
          !program.campuses.includes(r.campus)
        )
          return false;
        if (
          input.experiment &&
          !allowsExperiment(input.experiment, code, term, r.campus)
        )
          return false;
        if (!eligibleInTerm(code, r, term)) return false;
        return !r.rules.some(
          (rule) =>
            rule.kind === "exclusion" &&
            relevantExclusions(code, rule.text, rule.mentions).some(
              (c) => c !== code && existing.has(c),
            ),
        );
      });
      // Keep the user's other campuses until we can evaluate the full
      // prerequisite graph for all scheduled terms, including co-requisites.
      const seenRows = allowed.length > 1 ? new Set<string>() : null;
      for (const row of allowed) {
        const observedTerm = row.term;
        const hours = exactHours(row)!;
        const group =
          goal &&
          code.startsWith("SOCWORK 4188.") &&
          !lockedExclusions.has("SOCWORK 4189")
            ? fieldReserve(projection.tree, index, row, existing)
            : undefined;
        const { depends, excludes, review, minPrior, beforeCreditOf } =
          pairedConstraints(code, row, group, term);
        if (
          beforeCreditOf?.some((c) => existing.has(c) && (fixed[c] ?? -1) <= at)
        )
          continue;
        const weight = options.degree
          ? preferences.load(code, row)
          : preferences.effort(code, row, depends.flatMap(dependencies));
        for (const c of crossListed)
          if (!excludes.includes(c)) excludes.push(c);
        if (excludes.some((c) => existing.has(c))) continue;
        const candidate: Slot = {
          at,
          amount: units(hours),
          ...weight,
          ...(group && {
            practicum: group.reserve,
            effort:
              weight.effort +
              preferences.load(group.reserve.code, group.placement).effort,
            heavy:
              weight.heavy +
              preferences.load(group.reserve.code, group.placement).heavy,
          }),
          depends,
          excludes,
          review,
          ...(minPrior && { minPrior }),
          ...(beforeCreditOf?.length && { beforeCreditOf }),
          ...(introductory || code === "GENED 1201"
            ? { introductory: true, timingCost: 35000 * at }
            : { timingCost: transition.intakeCost(code, term, at) }),
          observedTerm,
          campus: row.campus,
          projected: term !== observedTerm,
        };
        // Keep materially different rows as distinct choices until the
        // solver knows actual credits, timing, prerequisites and standing.
        // Equivalent rows consume one search slot, preferring the home campus.
        if (seenRows) {
          const key = JSON.stringify([
            { ...candidate, campus: undefined },
            index.history.summary(code, term, row.campus),
            row.tags,
            row.title,
            program.campuses.includes(row.campus),
          ]);
          if (seenRows.has(key)) continue;
          seenRows.add(key);
        }
        choices.push(candidate);
      }
    }
    if (!choices.length) continue;
    slots.set(code, choices);
    const amounts = [...new Set(choices.map((s) => s.amount))].sort(
      (a, b) => a - b,
    );
    const offered = [...terms.values()].filter((r) => !!r);
    const special =
      options.degree &&
      offered.length &&
      offered.every((r) => specialExperience(r));
    const consent =
      options.degree && offered.length && offered.every(individualConsent);
    const restricted =
      options.degree &&
      offered.length &&
      offered.every((r) => restrictedToAnotherProgram(r, program));
    estimates.set(code, {
      code,
      hours: amounts[0] / units(1),
      ...(amounts.length > 1 && { amounts }),
      fixed: false,
      rank:
        (department.size &&
        nested.has(code) &&
        amounts[0] === units(0.5) &&
        department.has(code)
          ? -30
          : 0) +
        (languageChoices.has(code) && !code.startsWith(language + " ")
          ? 150
          : 0) +
        (options.degree &&
        code.startsWith("STAT 3450.") &&
        program.code === "MECHENG-BS"
          ? -18
          : 0) +
        (options.degree &&
        code === "MATH 2173" &&
        program.college === "Engineering"
          ? -15
          : 0) +
        (options.degree ? pathCost(code, offered, program.college) : 0) +
        (special ? 55 : 0) +
        (restricted ? 110 : 0) +
        (consent ? 135 : 0) +
        (electives?.cost(
          code,
          offered[0]?.title ?? "",
          amounts[0] / units(1),
          !restricted && !special && !consent && !choices[0].heavy,
        ) ?? 0) +
        preferences.choicePenalty(choices[0]) -
        (options.degree &&
        major.has(code) &&
        affinity.interest(code) &&
        !restricted &&
        !special &&
        !consent &&
        !choices[0].heavy
          ? 10
          : 0) +
        Number(choices.every((s) => s.projected)) * 3 +
        Number(/H$/.test(code)) +
        Math.min(...choices.map((s) => s.review.length)),
      available: true,
    });
  }
  // A broad elective pool may be trimmed before placement. Prioritize
  // existing dependencies during route generation, without introducing
  // any course or relaxing any leaf or parent rule.
  const reachable = potentiallyReachable(
    slots,
    fixed,
    base,
    units(options.limit),
    options.heavyLimit,
  );
  for (const [code, viable] of reachable) {
    const estimate = estimates.get(code);
    if (estimate && !viable.length) estimate.rank += 1000;
  }
  const supporting = new Set(
    locked.flatMap(({ slot }) => slot.depends.flatMap(dependencies)),
  );
  for (const code of supporting) {
    const estimate = estimates.get(code);
    if (estimate && !estimate.fixed) estimate.rank -= 32;
  }
  const stable = new Set<string>();
  const needed = new Map<string, number>();
  for (const [target, candidates] of slots) {
    if (options.degree && (!major.has(target) || electives?.pool.has(target)))
      continue;
    if (options.degree && candidates.some((s) => s.depends.length))
      for (const c of seasonStableSupport(candidates)) stable.add(c);
    for (const code of new Set(
      candidates.flatMap((s) => s.depends.flatMap(dependencies)),
    )) {
      needed.set(code, (needed.get(code) ?? 0) + 1);
    }
  }
  for (const [code, n] of needed) {
    const estimate = estimates.get(code);
    if (estimate && !estimate.fixed)
      estimate.rank -= Math.min(12, n * 3) + (stable.has(code) ? 16 : 0);
  }
  return {
    periods,
    pendingTransfer,
    existingMix,
    affinity,
    index,
    projection,
    surveyPaths,
    possibleSurvey,
    projectedBase,
    intent: { required: intent.required, supplemental: intent.supplemental },
    practice,
    breadth,
    carry,
    scheduledCredits,
    budgeted,
    betweenTerms,
    reservations,
    reachable,
    slots,
    base,
    fixed,
    observationsByCode,
    ruleFacts,
    locked,
    checks,
    gaps,
    estimates,
    unknownTerms,
    priorCredits,
    historicalPlans,
    invalidCampus,
  };
}
