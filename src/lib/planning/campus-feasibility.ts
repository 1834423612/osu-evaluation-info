import { academicRows, postedAttempts } from "./academic-evidence.ts";
import type { PlanCourse } from "./model.ts";
import { degreeBranches } from "./degree-branches.ts";
import {
  isUniversitySurvey,
  planningHorizon,
  universitySurvey,
} from "./degree-policy.ts";
import {
  referenceCareerKey,
  type Campus,
  type RefNode,
  type RefTree,
} from "./reference-model.ts";
import { ruleRoutes, type Estimate } from "./reference-needs.ts";
import { effectiveGrade } from "./final-grades.ts";
import { scale, units } from "./reference-optimizer.ts";
import { minimums } from "./reference-plan.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { regionalCompletion } from "./regional-programs.ts";
import { degreeCreditKey } from "./degree-overlap.ts";
import {
  academicCampus,
  placedCatalogEvidence,
  semesterCampus,
  staleDraftScope,
} from "./schedule.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { evaluateCampusTerm, type VisitRow } from "./visit-policy.ts";
import { homeFor } from "./study-campus.ts";
import { campusIndex, exactHours } from "./study-campus.ts";

type Index = ReturnType<typeof campusIndex>;
type Window = { terms: string[]; home: Campus; allowed: Campus[] };
type Evidence = {
  code: string;
  term: string;
  observedTerm: string;
  campus: Campus;
  hours: number;
};
export type CampusAvailability = {
  state:
    | "published"
    | "forecast"
    | "elsewhere"
    | "missing"
    | "unpublished"
    | "review"
    | "conflict";
  evidence: Evidence[];
};
export type CampusSelection = CampusAvailability & {
  code: string;
  term: string | null;
  campus: Campus | null;
  source: "registered" | "planned" | "in-progress" | "suggested";
  alternatives?: string[];
};
export type CampusRequirement = {
  path: string;
  title: string;
  codes: string[];
  progress: string[];
  limits: ReturnType<typeof minimums>;
  current: CampusAvailability;
  stay: CampusAvailability;
  phases: CampusAvailability[];
};

function windows(index: Index, periods: string[]) {
  const phases: Window[] = [];
  for (const term of periods) {
    const home = index.home(term),
      allowed = index.allowed(term),
      last = phases.at(-1);
    if (last && last.allowed.join() === allowed.join()) last.terms.push(term);
    else phases.push({ home, allowed, terms: [term] });
  }
  return phases;
}

// Undefined is absence in a published snapshot. A conflicting identity or
// unknown hours must remain distinguishable from an absent listing.
function offering(
  index: Index,
  code: string,
  term: string,
  campus: Campus,
): Evidence | null | undefined {
  const observedTerm = index.observed(term, code, campus);
  if (!observedTerm) return undefined;
  const row = index.at(code, observedTerm, campus);
  if (row === undefined || row?.status === "inactive") return undefined;
  const hours = exactHours(row);
  return row?.verifiedRules && hours !== null
    ? { term, observedTerm, code, campus, hours }
    : null;
}
function selection(
  index: Index,
  periods: string[],
  code: string,
  term: string | null,
  campus: Campus | null,
  source: CampusSelection["source"],
  conflict = false,
  draft?: PlanCourse["draftCampus"],
): CampusSelection {
  const selected = { code, term, campus, source };
  if (!campus && conflict)
    return { ...selected, state: "conflict", evidence: [] };
  if (!term || !campus || !periods.includes(term))
    return { ...selected, state: "review", evidence: [] };
  const row = offering(index, code, term, campus);
  const alternatives = [...index.catalogs.keys()]
    .filter((c) => c !== campus)
    .sort(index.compare(term))
    .map((c) => offering(index, code, term, c))
    .filter((x) => !!x);
  if (conflict || !index.accepts(term, campus, draft))
    return { ...selected, state: "conflict", evidence: alternatives };
  if (!index.observed(term, code, campus))
    return { ...selected, state: "unpublished", evidence: [] };
  if (
    row === null ||
    !index.catalogs.has(campus) ||
    (!row && source === "in-progress")
  )
    return { ...selected, state: "review", evidence: [] };
  if (row)
    return {
      ...selected,
      state: row.term === row.observedTerm ? "published" : "forecast",
      evidence: [row],
    };
  return {
    ...selected,
    state: alternatives.length ? "elsewhere" : "missing",
    evidence: alternatives,
  };
}

type Progress = Map<string, Pick<Estimate, "hours" | "grade">>;

function studentEvidence(
  input: StudyInput,
  preview: Pick<StudyPlan, "picks" | "reservations">,
  index: Index,
  periods: string[],
) {
  const { plan, options } = input;
  const conflicts = new Set<string>(),
    rows = academicRows(plan, conflicts, "workload");
  const attempts = postedAttempts(plan);
  const existingProofs = placedCatalogEvidence(plan);
  const completed: {
    code: string;
    term: string;
    campus: Campus | null;
    units: number;
  }[] = [];
  const progress: Progress = new Map(),
    selected: CampusSelection[] = [];
  const end = periods.at(-1)!;
  const moves =
    periods.find(
      (t) => index.home(t) === "COL" && input.catalog.campus !== "COL",
    ) ?? null;
  const cutoff = moves ?? end + "~";
  const hours = new Map<
    string,
    { term: string; earned: boolean; amount: number }
  >();
  // Imported plans often have exact OSU sections but no recorded credit
  // origin. Show that scenario separately. It cannot set the application
  // term, turn a transfer into resident hours, or unlock a campus change.
  const unmatched = new Map<
    string,
    { code: string; term: string; hours: number; registered: boolean }
  >();
  let transfer = 0,
    exam = 0,
    uncertain = false;
  const entry = (options.degree ?? options.campusPlan)?.entry;
  function count(code: string, term: string, amount: number, earned: boolean) {
    if (term >= cutoff || !amount) return;
    const key = degreeCreditKey(code);
    const prior = hours.get(key);
    if (
      !prior ||
      (earned && !prior.earned) ||
      (earned === prior.earned && term < prior.term)
    )
      hours.set(key, { term, amount: units(amount), earned });
  }
  for (const { course, term: label, semester } of rows) {
    const {
      status,
      subject,
      number,
      credits,
      catalogPlacement: proof,
    } = course;
    if (!subject || !number) continue;
    const code = subject + " " + number;
    const term =
      label === "credit" || label === "unassigned"
        ? null
        : semesterCatalogCode(label);
    // academicRows keeps a selected draft but downgrades its status if
    // evidence is missing. Preserve it for review without claiming credit.
    if (
      status === "unknown" &&
      course.id &&
      (!term || term >= periods[0]) &&
      label !== "credit"
    ) {
      const original = semester.courses.find((c) => c.id === course.id);
      if (
        original &&
        (original.status === "planned" || original.status === "in-progress") &&
        (!original.userStatus || original.userStatus === "registered")
      ) {
        selected.push({
          code,
          term,
          campus: !term
            ? null
            : academicCampus(plan, original, label, semester),
          source:
            original.userStatus === "registered"
              ? "registered"
              : original.status,
          state: "review",
          evidence: [],
        });
        uncertain = true;
      }
    }
    if (
      status !== "completed" &&
      status !== "in-progress" &&
      status !== "planned"
    )
      continue;
    const attempt = attempts.get(code + "|" + label + "|" + status);
    const supported = attempt?.hours ?? credits;
    const ambiguous =
      !!course.repeated ||
      conflicts.has(code + "|" + label) ||
      attempt?.campus === null;
    const unknownOrigin =
      semester.creditOrigin === "unknown" || attempt?.unknownOrigin;
    if (
      term &&
      term < cutoff &&
      (attempt?.disputed || ambiguous || unknownOrigin)
    )
      uncertain = true;
    const posted = status !== "planned";
    if (posted && (!term || term <= end) && !ambiguous && !attempt?.disputed)
      progress.set(code, {
        hours: supported ?? 0,
        grade: status === "completed" ? effectiveGrade(course) : undefined,
      });
    if (status === "completed") {
      if (term && periods.includes(term)) {
        const campus =
          ambiguous || unknownOrigin || attempt?.disputed || !supported
            ? null
            : (attempt?.campus ??
              academicCampus(plan, course, label, semester));
        completed.push({ code, term, campus, units: units(supported ?? 0) });
      }
      if (semester.creditOrigin === "exam") exam += units(credits ?? 0);
      else if (semester.creditOrigin === "transfer")
        transfer += units(credits ?? 0);
      else if (
        ambiguous ||
        !term ||
        !entry ||
        term < entry ||
        !supported ||
        unknownOrigin
      )
        uncertain = true;
      else count(code, term, supported, true);
      if (!credits) uncertain = true;
      continue;
    }
    if (
      status === "in-progress" &&
      term &&
      term < cutoff &&
      (!supported || !entry || term < entry)
    )
      uncertain = true;
    if (term && term < periods[0]) {
      if (
        status === "in-progress" &&
        supported &&
        entry &&
        term >= entry &&
        !ambiguous &&
        !unknownOrigin
      )
        count(code, term, supported, false);
      continue;
    }
    const campus =
      term && attempt?.campus !== null
        ? (attempt?.campus ?? academicCampus(plan, course, label, semester))
        : null;
    const row = term && campus ? index.at(code, term, campus) : undefined;
    const home = semesterCampus(plan, label);
    const staleDraft = staleDraftScope(plan, course, label, home);
    const stale =
      proof &&
      (proof.campus !== campus ||
        proof.term !== label ||
        (proof.homeCampus && proof.homeCampus !== home) ||
        proof.career !==
          (referenceCareerKey(input.tree.program) === "LAW"
            ? "Law"
            : input.tree.program.career) ||
        proof.hours !== exactHours(row));
    const conflict =
      !!term &&
      (ambiguous ||
        !!attempt?.disputed ||
        !!staleDraft ||
        !!stale ||
        home !== index.home(term) ||
        (status === "in-progress" &&
          credits !== null &&
          exactHours(row) !== null &&
          credits !== exactHours(row)));
    const item = selection(
      index,
      periods,
      code,
      term,
      campus,
      status === "planned" && course.userStatus === "registered"
        ? "registered"
        : status,
      conflict,
      course.draftCampus,
    );
    const reserved = preview.reservations?.find(
      (r) => r.code === code && r.campus === campus && r.term === term,
    );
    if (!conflict && reserved?.path) {
      // A family reservation carries no authority to choose a decimal suffix.
      item.state = "review";
      item.evidence = [];
      item.alternatives = reserved.alternatives;
    }
    selected.push(item);
    // A suggestion saved on the local board has no transcript origin. Its
    // exact campus/term placement or still-valid seasonal reservation only
    // supports the same projection, never postsecondary earned credit.
    const localSuggestion =
      !posted &&
      !!course.id &&
      (existingProofs.has(course.id) ||
        (!!course.studySuggestion &&
          !!reserved &&
          reserved.observedTerm === course.studySuggestion.observedTerm &&
          course.studySuggestion.term === label));
    if (
      term &&
      !conflict &&
      !unknownOrigin &&
      status === "in-progress" &&
      supported &&
      entry &&
      term >= entry
    ) {
      // The transcript can establish the load of an ongoing course even
      // outside the public catalog window. Keep offering status separate.
      count(code, term, supported, false);
    } else if (
      term &&
      !conflict &&
      !posted &&
      (!unknownOrigin || localSuggestion) &&
      (item.state === "published" || item.state === "forecast")
    ) {
      count(code, term, item.evidence[0].hours, false);
    } else if (term && term < cutoff) {
      uncertain = true;
      if (
        unknownOrigin &&
        !posted &&
        !conflict &&
        term >= (entry ?? periods[0]) &&
        item.state === "published" &&
        !course.studySuggestion &&
        !course.draftCampus &&
        !course.repeated &&
        row?.verifiedRules &&
        item.evidence[0].hours > 0 &&
        (credits === null || credits === item.evidence[0].hours)
      ) {
        const key = degreeCreditKey(code);
        if (!unmatched.has(key) || unmatched.get(key)!.term > term)
          unmatched.set(key, {
            term,
            code,
            hours: item.evidence[0].hours,
            registered: item.source === "registered",
          });
      }
    }
  }
  for (const p of preview.picks) {
    const item = selection(
      index,
      periods,
      p.code,
      p.term,
      p.campus ?? index.home(p.term),
      "suggested",
      false,
      index.visit(p.code, p.term),
    );
    selected.push(item);
    if (
      (item.state === "published" || item.state === "forecast") &&
      item.evidence[0].observedTerm === p.observedTerm
    )
      count(p.code, p.term, item.evidence[0].hours, false);
  }
  // The plan has no HS graduation date or official cumulative GPA. Dated
  // institutional work since entry is a proxy. Never use generic priorCredits.
  let earned = 0,
    projected = 0,
    applyTerm: string | null = null;
  for (const item of [...hours.values()].sort((a, b) =>
    a.term.localeCompare(b.term),
  )) {
    if (item.earned) earned += item.amount;
    else projected += item.amount;
    if (!applyTerm && earned + projected >= units(30)) applyTerm = item.term;
  }
  const earliestTerm = applyTerm
    ? (periods.find((t) => t > applyTerm!) ?? null)
    : null;
  const pending = [...unmatched.entries()]
    .filter(([key]) => !hours.has(key))
    .map(([, v]) => v)
    .sort(
      (a, b) => a.term.localeCompare(b.term) || a.code.localeCompare(b.code),
    );
  const pendingHours = pending.reduce((s, x) => s + units(x.hours), 0) / scale;
  let conditionalTerm: string | null = null;
  if (!applyTerm && pending.length) {
    let subtotal = 0;
    for (const item of [
      ...hours.values(),
      ...pending.map((x) => ({ term: x.term, amount: units(x.hours) })),
    ].sort((a, b) => a.term.localeCompare(b.term))) {
      subtotal += item.amount;
      if (subtotal >= units(30)) {
        conditionalTerm = item.term;
        break;
      }
    }
  }
  const survey = universitySurvey(plan);
  return {
    selected,
    dated: [...hours.values()],
    completed,
    progress,
    survey,
    transition: {
      term: moves,
      earned: earned / scale,
      projected: projected / scale,
      pending,
      pendingHours,
      conditionalTerm,
      transfer: transfer / scale,
      exam: exam / scale,
      uncertain,
      applyTerm,
      earliestTerm,
    },
  };
}

type CampusPreview = Pick<StudyPlan, "picks" | "reservations">;
export function campusDecisions(input: StudyInput, preview: CampusPreview) {
  const o = input.options;
  const periods = planningHorizon(o.start, o.count, o.summer);
  const index = campusIndex(input);
  const { transition, selected, completed, dated } = studentEvidence(
    input,
    preview,
    index,
    periods,
  );
  return periods.map((term) => {
    const prior = dated.filter((d) => d.term < term);
    const rows: VisitRow[] = selected
      .filter((r) => r.term === term)
      .map((r) => ({
        campus: r.campus,
        code: r.code,
        hours: r.evidence[0]?.hours ?? null,
        state:
          r.state === "published" || r.state === "forecast"
            ? r.state
            : "review",
      }));
    for (const r of completed)
      if (r.term === term)
        rows.push({
          campus: r.campus,
          code: r.code,
          hours: r.units / scale,
          state: "posted",
        });
    for (const r of preview.reservations ?? [])
      if (r.term === term && !rows.some((s) => s.code === r.code))
        rows.push({
          campus: r.campus,
          code: r.code,
          hours: r.hours,
          state: "forecast",
        });
    const amount = (earned: boolean) =>
      prior
        .filter((d) => d.earned === earned)
        .reduce((n, d) => n + d.amount, 0) / scale;
    return evaluateCampusTerm(
      {
        term,
        homeCampus: index.home(term),
        entry: (o.degree ?? o.campusPlan)?.entry,
        career: input.tree.program.career,
        mode: o.visitMode,
        priorEarned:
          !prior.length &&
          (transition.uncertain || transition.exam || transition.transfer)
            ? null
            : amount(true),
        priorConditional: amount(false),
        applyTerm: transition.applyTerm,
        gpa: o.entryEvidence?.osuGpa,
      },
      rows,
    );
  });
}
export function visitReview(input: StudyInput, preview: CampusPreview) {
  // Do not trust adjustments. Unpinned picks and imported drafts must also pass.
  if (
    input.catalog.campus === "COL" &&
    !Object.values(input.options.campuses ?? {}).some((c) => c !== "COL")
  )
    return;
  if (
    ![...preview.picks, ...(preview.reservations ?? [])].some(
      (p) => p.campus === "COL" && homeFor(input, p.term) !== "COL",
    ) &&
    !input.plan.semesters.some((s) =>
      s.courses.some(
        (c) =>
          c.draftCampus?.campus === "COL" ||
          c.catalogPlacement?.campus === "COL" ||
          s.campus === "COL",
      ),
    )
  )
    return;
  const visits = campusDecisions(input, preview).filter(
    (d) => d.homeCampus !== "COL" && d.visitCount > 0,
  );
  return (
    visits.find((d) => d.decision === "block") ??
    visits.find((d) => d.decision === "review")
  );
}
export function visitConflict(input: StudyInput, preview: CampusPreview) {
  const d = visitReview(input, preview);
  return d ? { code: d.courses[0], ...d } : null;
}

// Split only mandatory conjunctions. Keep a k-of-n decision and all its
// nested branches together, including simultaneous count and credit floors.
function decisions(tree: RefTree) {
  const children = new Map<string, RefNode[]>(),
    groups: { nodes: RefNode[]; aggregate: boolean }[] = [];
  for (const node of tree.nodes) {
    if (!node.parent || node.check || minimums(node).optional) continue;
    if (!children.has(node.parent)) children.set(node.parent, []);
    children.get(node.parent)!.push(node);
  }
  function visit(node: RefNode, banned: Set<string>, parent?: RefNode[]) {
    const limits = minimums(node);
    if (node.check || limits.optional) return;
    const excluded = new Set([...banned, ...node.excluded]);
    const branch = children.get(node.path) ?? [];
    const all =
      limits.all ||
      (limits.children === null && !limits.credits && !limits.courses) ||
      limits.children === branch.length;
    const split = !parent && all && !node.options.length && !limits.restricted;
    const aggregate = split && branch.length > 0;
    if (aggregate) {
      for (const child of branch) visit(child, excluded);
      if (!limits.credits && !limits.courses) return;
    }
    if (
      split &&
      limits.all &&
      !branch.length &&
      !limits.credits &&
      !limits.courses
    )
      return;
    const group = parent ?? [];
    if (!parent) groups.push({ nodes: group, aggregate });
    group.push({
      ...node,
      options: node.options.filter((c) => !excluded.has(c)),
    });
    if (!limits.restricted)
      for (const child of branch) visit(child, excluded, group);
  }
  visit(tree.nodes[0], new Set());
  return groups;
}

function assess(
  input: StudyInput,
  index: Index,
  tree: RefTree,
  progress: Progress,
  recorded: Progress,
) {
  const codes = [...new Set(tree.nodes.flatMap((n) => n.options))];
  const fixed = new Map<string, Estimate>();
  for (const code of codes) {
    const attempt = progress.get(code);
    if (attempt)
      fixed.set(code, {
        code,
        ...attempt,
        fixed: true,
        rank: 0,
        available: true,
      });
  }
  const run = (estimates: Map<string, Estimate>) =>
    ruleRoutes(tree, estimates, 4, undefined, !!input.options.degree);
  if (fixed.size && run(fixed).routes.some((r) => !r.gaps.length)) return null;
  const remaining = codes.filter(
    (c) => !recorded.has(c) && (input.options.honors || !/[0-9]H$/.test(c)),
  );
  const manual = tree.nodes.some(
    (n) => minimums(n).restricted || (!n.options.length && n.unresolved.length),
  );
  function check(
    terms: string[],
    allowed: (term: string) => Campus[],
  ): CampusAvailability {
    let uncertain = false,
      observed = false;
    const rows: Evidence[] = [];
    for (const term of terms) {
      if (!index.observed(term)) continue;
      observed = true;
      const local = allowed(term);
      if (local.some((c) => !index.catalogs.has(c))) uncertain = true;
      for (const campus of index.catalogs.keys()) {
        for (const code of remaining) {
          const r = offering(index, code, term, campus);
          if (r) rows.push(r);
          else if (r === null && local.includes(campus)) uncertain = true;
        }
      }
    }
    const rank = (r: Evidence) =>
      Number(r.term !== r.observedTerm) +
      (allowed(r.term).includes(r.campus) ? 0 : 2);
    rows.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        index.campusRank(a.term, a.campus) -
          index.campusRank(b.term, b.campus) ||
        a.term.localeCompare(b.term) ||
        a.campus.localeCompare(b.campus, "en"),
    );
    // Add alternatives in confidence order. Never let a comparison campus
    // authorize a local placement, or a projected term replace a published one.
    for (const tier of [0, 1, 3]) {
      const candidates = rows.filter((r) => rank(r) <= tier);
      if (!candidates.some((r) => rank(r) >= Math.min(2, tier))) continue;
      const estimates = new Map(fixed);
      const byCode = new Map<string, Evidence[]>();
      for (const row of candidates) {
        if (!byCode.has(row.code)) byCode.set(row.code, []);
        byCode.get(row.code)!.push(row);
      }
      for (const [code, batch] of byCode) {
        const amounts = [...new Set(batch.map((r) => units(r.hours)))];
        estimates.set(code, {
          code,
          hours: batch[0].hours,
          amounts,
          available: true,
          fixed: false,
          rank: rank(batch[0]),
        });
      }
      const result = run(estimates);
      const success = result.routes.find((r) => !r.gaps.length);
      if (success) {
        const evidence = success.needs.flatMap(
          (n) =>
            byCode
              .get(n.code)
              ?.find(
                (r) => n.amount === undefined || units(r.hours) === n.amount,
              ) ?? [],
        );
        return {
          state:
            tier === 0
              ? "published"
              : tier === 1
                ? "forecast"
                : uncertain
                  ? "review"
                  : "elsewhere",
          evidence,
        };
      }
      if (result.limited) uncertain = true;
    }
    return {
      state:
        uncertain || manual || !remaining.length
          ? "review"
          : observed
            ? "missing"
            : "unpublished",
      evidence: [],
    };
  }
  return { check, codes, progress: [...fixed.keys()] };
}

// Charging is determined by campus, not by pooling all regional credits.
// Flag a possible change in the majority without assigning a billing campus.
function crossCampusTerms(
  index: Index,
  periods: string[],
  selected: CampusSelection[],
  completed: ReturnType<typeof studentEvidence>["completed"],
) {
  return periods.flatMap((term) => {
    const home = index.home(term),
      credits = new Map<Campus, number>();
    let forecast = false,
      incomplete = false;
    for (const row of completed) {
      if (row.term !== term) continue;
      if (!row.campus) {
        incomplete = true;
        continue;
      }
      credits.set(row.campus, (credits.get(row.campus) ?? 0) + row.units);
    }
    for (const row of selected) {
      if (row.term !== term) continue;
      if (row.state !== "published" && row.state !== "forecast") {
        incomplete = true;
        continue;
      }
      const offer = row.evidence[0];
      credits.set(
        offer.campus,
        (credits.get(offer.campus) ?? 0) + units(offer.hours),
      );
      if (row.state === "forecast") forecast = true;
    }
    const campuses = [...credits.keys()].filter((c) => c !== home);
    if (!campuses.length) return [];
    const total = [...credits.values()].reduce((sum, n) => sum + n, 0);
    const majorityAway =
      !incomplete && campuses.some((c) => 2 * credits.get(c)! > total);
    return [{ term, home, campuses, majorityAway, forecast }];
  });
}

export function campusFeasibility(input: StudyInput, preview: StudyPlan) {
  const index = campusIndex(input);
  const periods = planningHorizon(
    input.options.start,
    input.options.count,
    input.options.summer,
  );
  const phases = windows(index, periods);
  const first = input.catalog.campus;
  const { tree } = degreeBranches(input, index);
  const { selected, completed, progress, survey, transition } = studentEvidence(
    input,
    preview,
    index,
    periods,
  );
  const assigned = new Map(preview.matched.map((m) => [m.code, m.path]));
  const requirements: CampusRequirement[] = [];
  for (const { nodes, aggregate } of decisions(tree)) {
    const root = nodes[0],
      paths = new Set(nodes.map((n) => n.path));
    // The solver records explicitly allowed sharing as a conditional
    // check on the second requirement. Never count a new attempt for it.
    const shared = new Set(
      preview.checks
        .filter((c) => c.kind === "condition" && paths.has(c.path))
        .map((c) => c.detail),
    );
    const actual = new Map(
      [...progress].filter(
        ([code]) =>
          !assigned.has(code) ||
          paths.has(assigned.get(code)!) ||
          shared.has(code),
      ),
    );
    if (
      survey?.confirmed &&
      actual.has(survey.code) &&
      isUniversitySurvey(root.title)
    )
      continue;
    // Transferred credit may use a college orientation number. Only an
    // institutional survey observation can settle this campus check.
    if (isUniversitySurvey(root.title) && !survey?.confirmed)
      for (const option of nodes.flatMap((n) => n.options))
        actual.delete(option);
    const group = assess(input, index, { ...tree, nodes }, actual, progress);
    if (!group) continue;
    // Report a combined floor only when it adds a separate unresolved
    // constraint. A track-level floor must not obscure mandatory courses.
    const available = (item: CampusAvailability) =>
      item.state === "published" || item.state === "forecast";
    if (
      aggregate &&
      requirements.some(
        (r) => r.path.startsWith(root.path + ".") && !available(r.current),
      )
    )
      continue;
    const current = group.check(periods, index.allowed);
    if (aggregate && available(current)) continue;
    const stay =
      phases.length === 1 &&
      phases[0].allowed.length === 1 &&
      phases[0].home === first
        ? current
        : group.check(periods, () => [first]);
    const breakdown =
      phases.length === 1
        ? [current]
        : phases.map((p) => group.check(p.terms, index.allowed));
    requirements.push({
      path: root.path,
      title: root.title,
      codes: group.codes,
      progress: group.progress,
      limits: minimums(root),
      current,
      stay,
      phases: breakdown,
    });
  }
  const destination = phases.at(-1)!.home;
  return {
    initial: regionalCompletion(tree.program, first),
    destination: regionalCompletion(tree.program, destination),
    phases,
    requirements,
    selected,
    transition,
    crossCampus: crossCampusTerms(index, periods, selected, completed),
  };
}
