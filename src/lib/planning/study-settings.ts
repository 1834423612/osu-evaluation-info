import { studyGoalSchema, type Plan } from "./model.ts";
import {
  transitionOrigin,
  programStage,
  explorationTerms,
} from "./program-stage.ts";
import { allowedCampuses, visitingDraft } from "./study-campus.ts";
import { placedCatalogEvidence } from "./schedule.ts";
import { academicRows, pinnedCampuses } from "./academic-evidence.ts";
import { studyTracks } from "./degree-branches.ts";
import { sameReference } from "./reference-plan.ts";
import {
  referenceCampuses,
  type Campus,
  type RefTree,
  type RefProgram,
} from "./reference-model.ts";
import type { StudyInput, StudyOptions } from "./reference-profile.ts";
import {
  defaultGraduation,
  defaultTimeline,
  degreePolicy,
  guideTerms,
  periodLabel,
  planningHorizon,
  type DegreeGoal,
} from "./degree-policy.ts";
import { currentSemester, semesterCampus } from "./workspace.ts";
import { semesterCatalogCode } from "./simulation.ts";
import type { Pace } from "./study-preferences.ts";

export type StudyForm = Pick<
  StudyOptions,
  | "entryPath"
  | "specialization"
  | "visitMode"
  | "offeringHistory"
  | "exploration"
> & {
  campusChoices?: Record<string, Campus>;
  entry: string;
  start: string;
  graduation: string;
  summer: boolean;
  campus: Campus;
  move: string;
  regional: Campus[];
  regionalFrom: string;
  campusApproved: boolean;
  admission: string;
  education: DegreeGoal["education"];
  tracks: Record<string, string>;
  language: string;
  theme: string;
  connection: boolean;
  entryReady: boolean;
  recentEarthScience: boolean;
  civicExempt: boolean;
  complete: boolean;
  forecast: boolean;
  honors: boolean;
  earned: string;
  target: string;
  limit: string;
  preferredLimit?: string;
  // Number inputs expose an empty value while editing e.g. "1e". Remember
  // badInput separately so optional fields cannot fall back to the default.
  incompleteCredits?: CreditField[];
};
export type StudyRoute = Pick<
  StudyForm,
  "start" | "graduation" | "summer" | "campus" | "move"
> &
  Pick<StudyOptions, "regional" | "regionalFrom"> &
  Pick<StudyForm, "campusChoices" | "visitMode"> &
  Partial<Pick<StudyForm, "entry">>;
export function studyRouteConflicts(plan: Plan, route: StudyRoute) {
  const rows = academicRows(plan, undefined, "workload");
  const pinned = pinnedCampuses(plan, rows);
  const evidence = placedCatalogEvidence(plan);
  const issues: {
    term: string;
    expected: Campus;
    board: Campus;
    course?: string;
  }[] = [];
  for (const term of guideTerms(route.start, route.graduation, route.summer)) {
    const period = periodLabel(term),
      board = pinned(period);
    const expected = route.move && term >= route.move ? "COL" : route.campus;
    if (board && board !== expected) {
      issues.push({ term, expected, board });
      if (route.campusChoices?.[term] !== board) continue;
    }
    const home = board ?? expected;
    const allowed = allowedCampuses(home, term, route);
    for (const { course, term: at } of rows) {
      if (at !== period || course.status !== "planned" || !course.id) continue;
      const proof = evidence.get(course.id) ?? course.draftCampus;
      if (
        proof?.homeCampus === home &&
        proof.term === period &&
        !allowed.includes(proof.campus) &&
        ((route.visitMode === "no_col" &&
          !!route.move &&
          term < route.move &&
          home !== "COL" &&
          proof.campus === "COL") ||
          !visitingDraft(course.draftCampus, home, term, route.entry))
      )
        issues.push({
          term,
          expected: home,
          board: proof.campus,
          course:
            [course.subject, course.number].filter(Boolean).join(" ") ||
            course.title ||
            "—",
        });
    }
  }
  return issues;
}

/** Offer only a single, representable transition. Never invent a move from
 * an empty semester, change a board, or carry over transfer approval. */
export function matchBoardRoute(plan: Plan, form: StudyForm) {
  const periods = guideTerms(form.start, form.graduation, form.summer);
  const pinned = pinnedCampuses(plan);
  const known = periods.flatMap((term) => {
    const campus = pinned(periodLabel(term));
    return campus ? [{ term, campus }] : [];
  });
  if (!known.length || !studyRouteConflicts(plan, form).some((c) => !c.course))
    return;
  const branch = known.find((t) => t.campus !== "COL");
  const campus = branch?.campus ?? form.campus;
  const move =
    campus === "COL" ? "" : (known.find((t) => t.campus === "COL")?.term ?? "");
  // An unobserved future move cannot be inferred from an older board.
  if (!move && form.move && campus !== "COL") return;
  const next = updateDates(updateDates(form, { campus }), { move });
  if (!studyRouteConflicts(plan, next).length) return next;
}

export function initialStudy(
  plan: Plan,
  now = new Date(),
  tree?: RefTree,
): StudyForm {
  const saved =
    tree && plan.programs.find((p) => sameReference(p, tree))?.studyGoal;
  if (saved) {
    const { legacyTarget, ...settings } = saved;
    const value: StudyForm = {
      ...settings,
      limit: String(saved.limit),
      target: String(saved.target ?? ""),
      entryReady: false,
      earned: "",
    };
    // An old or imported choice may no longer be a child in this audit.
    // Keep valid dates, but do not silently apply a foreign path.
    try {
      studyTracks(tree, value.honors, value.tracks);
    } catch {
      value.tracks = {};
    }
    const request = studyRequest(tree, value, defaultPreferences, 0, now);
    // Validate the route independently. A legacy target must be corrected
    // in the editor without resetting otherwise valid dates and campuses.
    if (request?.options.degree || request?.options.campusPlan)
      return legacyTarget === undefined
        ? value
        : { ...value, target: String(legacyTarget) };
  }
  const dates = defaultTimeline(plan, now);
  const current = semesterCatalogCode(currentSemester(now));
  // On a blank board default to the next regular term. The previous intake
  // must remain selectable independently of the first term we may edit.
  if (
    !plan.catalogTerm &&
    !plan.programs.length &&
    !plan.semesters.length &&
    dates.start === current
  ) {
    dates.start = dates.entry = planningHorizon(current, 2, false)[1];
    dates.graduation = defaultGraduation(dates.entry, dates.start);
    dates.campus = semesterCampus(plan, periodLabel(dates.start));
  }
  return {
    ...dates,
    ...(transitionOrigin(plan) && { entryPath: "current_osu" as const }),
    summer: false,
    move: "",
    regional: [],
    regionalFrom: "",
    campusApproved: false,
    admission: "pending",
    education: "auto",
    language: "",
    theme: "",
    tracks: {},
    entryReady: false,
    recentEarthScience: false,
    civicExempt: false,
    connection: false,
    complete: true,
    forecast: true,
    honors: false,
    earned: "",
    target: "",
    limit: "18",
  };
}
const validPeriod = (v: string) => /^1\d{2}[248]$/.test(v);
function columbusTerms(v: StudyForm, periods: string[]) {
  return periods.filter(
    (term) =>
      (v.campusChoices?.[term] ??
        (v.move && term >= v.move ? "COL" : v.campus)) === "COL",
  );
}
export function studyDates(v: StudyForm, now = new Date()) {
  const origin = Math.min(2090, now.getFullYear());
  const recent = Array.from({ length: 19 }, (_, i) => origin - 11 + i).flatMap(
    (year) => [2, 4, 8].map((n) => "1" + String(year).slice(-2) + n),
  );
  const terms = [...new Set([v.entry, v.start, ...recent])]
    .filter(validPeriod)
    .sort();
  const periods = guideTerms(v.start, v.graduation, v.summer);
  return {
    entry: terms,
    start: terms,
    graduation: planningHorizon(v.start, 12, v.summer),
    periods,
    col: columbusTerms(v, periods),
  };
}
export function updateDates(
  v: StudyForm,
  patch: Partial<
    Pick<
      StudyForm,
      "entry" | "start" | "graduation" | "summer" | "campus" | "move"
    >
  >,
): StudyForm {
  const next = { ...v, ...patch };
  if (
    Object.entries(patch).some(
      ([key, value]) => value !== v[key as keyof StudyForm],
    )
  )
    delete next.campusChoices;
  if (next.start < next.entry) {
    if (patch.start) next.entry = next.start;
    else next.start = next.entry;
  }
  if (next.start !== v.start) next.earned = "";
  if (next.exploration && next.exploration.start < next.entry)
    next.exploration = { ...next.exploration, start: next.entry };
  if (next.entry !== v.entry) next.target = "";
  if (v.incompleteCredits?.length)
    next.incompleteCredits = v.incompleteCredits.filter(
      (field) =>
        !(field === "earned" && next.start !== v.start) &&
        !(field === "target" && next.entry !== v.entry),
    );
  if (
    (next.entry !== v.entry && !patch.graduation) ||
    !guideTerms(next.start, next.graduation, next.summer).length
  )
    next.graduation = defaultGraduation(next.entry, next.start);
  const periods = guideTerms(next.start, next.graduation, next.summer);
  if (next.exploration && next.exploration.start > next.graduation)
    delete next.exploration;
  if (next.admission !== "admitted" && !periods.includes(next.admission))
    next.admission = "pending";
  if (
    next.specialization &&
    next.specialization !== "admitted" &&
    !periods.includes(next.specialization)
  )
    next.specialization = "pending";
  // A later planning window can start after the intended move. Keep the
  // destination without carrying approval or regional permissions to a new date.
  if (
    next.campus === v.campus &&
    next.campus !== "COL" &&
    patch.move === undefined &&
    v.move &&
    v.move < next.start &&
    guideTerms(v.start, v.graduation, v.summer).includes(v.move)
  ) {
    next.move = next.start;
  }
  if (
    next.campus !== v.campus ||
    next.campus === "COL" ||
    !periods.includes(next.move)
  )
    next.move = "";
  if (next.campus !== v.campus || next.move !== v.move) {
    next.regional = [];
    next.campusApproved = false;
    // Consent is scoped to a particular pre-move route. Do not extend it
    // to a new campus or a different set of terms.
    if (next.visitMode === "compare") delete next.visitMode;
  }
  if (!next.move || next.move <= next.start) delete next.visitMode;
  // Cutting a summer or shortening a plan cannot bring a student's
  // opt-in forward. Continue on the next allowed term, or disable it.
  if (next.regional.length) {
    const from = next.campus === "COL" ? next.start : next.move;
    next.regionalFrom =
      (from && periods.find((t) => t >= from && t >= next.regionalFrom)) || "";
    if (!next.regionalFrom) next.regional = [];
  } else next.regionalFrom = "";
  if (next.graduation < "1302") next.civicExempt = false;
  return next;
}
type Preferences = {
  pace: Pace;
  sensitive: string[];
  interests: string[];
  heavyLimit: number;
};
export const creditFields = {
  limit: { required: true, min: 1, max: 30, step: 0.5 },
  preferredLimit: { required: false, min: 1, max: 30, step: 0.5 },
  earned: { required: false, min: 0, max: 999, step: "any" },
  target: { required: false, min: 1, max: 300, step: "any" },
} as const;
export type CreditField = keyof typeof creditFields;
export function invalidCreditFields(form: StudyForm, recorded: number) {
  return (Object.keys(creditFields) as CreditField[]).filter((field) => {
    if (form.incompleteCredits?.includes(field)) return true;
    const { required, min, max, step } = creditFields[field];
    const raw = form[field] ?? "";
    if (raw === "" && field !== "earned") return required;
    const value = raw === "" ? recorded : Number(raw);
    return (
      !Number.isFinite(value) ||
      value < min ||
      value > max ||
      (field === "preferredLimit" && value > Number(form.limit)) ||
      (step !== "any" && !Number.isInteger(value / step))
    );
  });
}
export function studyRequest(
  tree: RefTree,
  v: StudyForm,
  preferences: Preferences | null,
  recorded: number,
  asOf = new Date(),
) {
  const periods = guideTerms(v.start, v.graduation, v.summer);
  const limit = Number(v.limit),
    priorCredits = v.earned === "" ? recorded : Number(v.earned);
  if (
    !preferences ||
    !periods.length ||
    !validPeriod(v.entry) ||
    (v.exploration &&
      (v.exploration.start < v.entry ||
        v.exploration.start > v.graduation ||
        programStage(v.exploration) !== "exploration" ||
        !explorationTerms(v.exploration.start, v.exploration.role).length)) ||
    v.entry > v.start ||
    invalidCreditFields(v, recorded).length > 0 ||
    !referenceCampuses.includes(v.campus) ||
    (v.move && (v.campus === "COL" || !periods.includes(v.move))) ||
    (v.entryPath !== undefined &&
      !["current_osu", "external_transfer", "unknown"].includes(v.entryPath)) ||
    (v.visitMode !== undefined &&
      !["strict", "compare", "no_col", "no_travel"].includes(v.visitMode)) ||
    (v.specialization !== undefined &&
      !["admitted", "pending", ...periods].includes(v.specialization)) ||
    !["admitted", "pending", ...periods].includes(v.admission)
  )
    return null;
  const firstCol = columbusTerms(v, periods)[0] ?? "";
  const regional = firstCol
    ? [
        ...new Set(
          v.regional.filter(
            (c) => c !== "COL" && referenceCampuses.includes(c),
          ),
        ),
      ]
    : [];
  const regionalFrom = regional.length ? v.regionalFrom || firstCol : undefined;
  if (
    regionalFrom &&
    (!periods.includes(regionalFrom) || regionalFrom < firstCol)
  )
    return null;
  const campuses = Object.fromEntries(
    periods
      .filter((t) => v.move && t >= v.move)
      .map((t) => [t, "COL" as const]),
  );
  const { pace, interests, sensitive, heavyLimit } = preferences;
  const degree: DegreeGoal = {
    entry: v.entry,
    graduation: v.graduation,
    admission: v.admission,
    education: v.education,
    tracks: v.tracks,
    pace,
    interests,
    entryReady: v.entryReady,
    campusApproved: !!v.move && v.campusApproved,
  };
  const policy = degreePolicy(tree.program, degree);
  if (policy.bachelor) {
    degree.complete = v.complete;
    if (v.target) degree.target = Number(v.target);
    if (policy.newGE) {
      degree.theme = v.theme || undefined;
      degree.connection = v.connection;
      degree.recentEarthScience = v.recentEarthScience;
      if (policy.language) degree.language = v.language || undefined;
    }
    if (policy.civic) degree.civicExempt = v.civicExempt;
  }
  const options: StudyOptions = {
    start: v.start,
    count: periods.length,
    entryAsOf: asOf.toISOString(),
    ...(v.entryPath && { entryPath: v.entryPath }),
    ...(v.exploration && { exploration: v.exploration }),
    ...(policy.bachelor && { specialization: v.specialization ?? "pending" }),
    ...(v.visitMode &&
      v.campus !== "COL" &&
      v.move > v.start &&
      tree.program.career === "UGRD" && { visitMode: v.visitMode }),
    summer: v.summer,
    limit,
    ...(v.preferredLimit ? { preferredLimit: Number(v.preferredLimit) } : {}),
    priorCredits,
    forecast: v.forecast,
    ...(v.forecast && v.offeringHistory && { offeringHistory: true }),
    honors: v.honors,
    sensitive,
    heavyLimit,
    campuses,
    regional,
    regionalFrom,
    ...(policy.bachelor
      ? { degree }
      : tree.program.career === "UGRD"
        ? {
            campusPlan: degree,
          }
        : {}),
  };
  const compare: Campus[] = [
    ...(v.campus !== "COL" ? ["COL" as const] : []),
    ...regional.filter((c) => c !== v.campus),
  ];
  return { options, compare };
}

const defaultPreferences: Preferences = {
  pace: {},
  interests: [],
  sensitive: [],
  heavyLimit: 20,
};
export function savedStudyGoal(
  input: Pick<StudyInput, "tree" | "options"> & {
    catalog: Pick<StudyInput["catalog"], "campus">;
  },
) {
  const { options, catalog } = input;
  const d = options.degree ?? options.campusPlan;
  if (!d || input.tree.program.career !== "UGRD") return;
  if (options.degree && !degreePolicy(input.tree.program, d).bachelor) return;
  const periods = guideTerms(options.start, d.graduation, options.summer);
  if (periods.length !== options.count) return;
  const move =
    catalog.campus !== "COL"
      ? (periods.find((t) => options.campuses?.[t] === "COL") ?? "")
      : "";
  // Store only a representable route. An arbitrary per-term schedule must never
  // turn into a one-way move on the next visit.
  if (
    periods.some(
      (t) =>
        (options.campuses?.[t] ?? catalog.campus) !==
        (move && t >= move ? "COL" : catalog.campus),
    )
  )
    return;
  let tracks: Record<string, string> = {};
  if (options.degree) {
    try {
      tracks = Object.fromEntries(
        studyTracks(input.tree, !!options.honors, d.tracks).map((t) => [
          t.path,
          t.selected.path,
        ]),
      );
    } catch {
      return;
    }
  }
  const saved = studyGoalSchema.safeParse({
    entry: d.entry,
    start: options.start,
    graduation: d.graduation,
    summer: options.summer,
    campus: catalog.campus,
    move,
    regional: options.regional ?? [],
    regionalFrom: options.regionalFrom ?? "",
    campusApproved: !!d.campusApproved,
    admission: d.admission,
    entryPath: options.entryPath,
    exploration: options.exploration,
    specialization: options.specialization,
    visitMode: move > options.start ? options.visitMode : undefined,
    education: d.education,
    tracks,
    language: d.language ?? "",
    theme: d.theme ?? "",
    connection: !!d.connection,
    recentEarthScience: !!d.recentEarthScience,
    civicExempt: !!d.civicExempt,
    complete: d.complete ?? false,
    forecast: options.forecast,
    honors: !!options.honors,
    limit: options.limit,
    target: d.target,
  });
  return saved.success ? saved.data : undefined;
}

/** Change an attached program only. Does not create links, place courses,
 * change board locations, or persist transient course and pace preferences. */
export function editedStudyGoal(
  plan: Plan,
  tree: RefTree,
  options: StudyOptions,
  campus: Campus,
): Plan | undefined {
  const programs = plan.programs.filter((p) => sameReference(p, tree));
  if (
    programs.length !== 1 ||
    tree.program.hold ||
    tree.version.state === "hold"
  )
    return;
  const goal = savedStudyGoal({ tree, options, catalog: { campus } });
  const program = programs[0];
  if (
    !goal ||
    JSON.stringify(program.studyGoal) === JSON.stringify(goal) ||
    studyRouteConflicts(plan, goal).length
  )
    return;
  return {
    ...plan,
    reviewed: false,
    programs: plan.programs.map((p) =>
      p === program ? { ...p, studyGoal: goal } : p,
    ),
  };
}

export function existingStudyRequest(
  plan: Plan,
  tree: RefTree,
  now = new Date(),
) {
  const form = initialStudy(plan, now, tree);
  const request = studyRequest(tree, form, defaultPreferences, 0, now);
  // Leave an automatic total unset so the solver re-reads the transcript.
  if (request && form.earned === "") delete request.options.priorCredits;
  return request?.options.degree ? { ...request, form } : null;
}
export function suggestedVersion(p: RefProgram, programs: Plan["programs"]) {
  const refs = new Set(
    programs.flatMap((row) =>
      row.reference?.programId === p.id ? [row.reference.versionId] : [],
    ),
  );
  const applied = new Set(
    programs.flatMap((row) =>
      row.code === p.code && row.appliedVersion ? [row.appliedVersion] : [],
    ),
  );
  return (
    (refs.size === 1 ? p.versions.find((v) => refs.has(v.id)) : undefined) ??
    (applied.size === 1
      ? p.versions.find((v) => applied.has(v.label))
      : undefined) ??
    p.versions.find((v) => v.treeId) ??
    p.versions[0]
  );
}
