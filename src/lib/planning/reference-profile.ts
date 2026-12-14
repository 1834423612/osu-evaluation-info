import type { Plan } from "./model.ts";
import { semesterCampus } from "./workspace.ts";
import { academicRows, academicStatus } from "./academic-evidence.ts";
import { semesterCatalogCode } from "./simulation.ts";
import {
  referenceCareerKey,
  referenceCareer,
  referenceEdition,
  type ProgramCatalog,
  type RefTree,
  type TermOffering,
  type Requisite,
} from "./reference-model.ts";
import {
  dependencies,
  units,
  type Ordering,
  type Predicate,
  type Slot,
  type Load,
} from "./reference-optimizer.ts";
import type { Estimate, StudyIssue } from "./reference-needs.ts";

export type StudyOptions = {
  start: string;
  count: number;
  summer: boolean;
  forecast: boolean;
  limit: number;
  heavyLimit: number;
  sensitive: string[];
  honors?: boolean;
  priorCredits?: number;
};
export type StudyInput = {
  tree: RefTree;
  catalog: ProgramCatalog;
  options: StudyOptions;
  plan: Plan;
};
export function planningHorizon(start: string, count: number, summer: boolean) {
  if (
    !/^1\d{2}[248]$/.test(start) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 12
  )
    throw Error("invalid_horizon");
  const years = Number(start.slice(1, 3));
  const periods: string[] = [];
  for (let year = years; year <= 99 && periods.length < count; year++) {
    for (const n of [2, 4, 8]) {
      const term = "1" + String(year).padStart(2, "0") + n;
      if (term < start || (!summer && n === 4 && term !== start)) continue;
      periods.push(term);
      if (periods.length === count) break;
    }
  }
  if (periods.length !== count) throw Error("invalid_horizon");
  return periods;
}
export function periodLabel(term: string) {
  const season = (
    { 2: "Spring", 4: "Summer", 8: "Autumn" } as Record<string, string>
  )[term[3]];
  if (!season || !/^1\d{2}[248]$/.test(term)) throw Error("invalid_period");
  return season + "20" + term.slice(1, 3);
}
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
): Predicate {
  const review: Predicate = {
    op: "review",
    message: text,
    cost:
      value &&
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
    asPredicate(node, order, text, owner, eligible);
  if (!value) return review;
  if ((value.op === "course" || value.op === "pattern") && value.code) {
    const code = value.code;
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
        args: [{ op: "course", code: "ECON 2002.01", order }, review],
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
    if (pattern || stat) {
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
          args: variants.map((c) => ({ op: "course", code: c, order })),
        };
        return stat ? { op: "all", args: [match, review] } : match;
      }
      return pattern ? { op: "false" } : { op: "course", code, order };
    }
    return { op: "course", code, order };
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
    if (value.op === "minimum_grade")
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
  const earned = new Map<string, number>();
  const dated = new Map<string, number>();
  for (const semester of plan.semesters)
    for (const course of semester.courses) {
      const status = academicStatus(course, semester);
      if (status !== "completed" && status !== "in-progress") continue;
      const term =
        semester.creditOrigin === "exam" || semester.creditOrigin === "transfer"
          ? null
          : (semester.term ?? course.term)?.replaceAll(" ", "");
      const code = course.subject + " " + course.number;
      const amount = units(course.credits ?? 0);
      if (!term || semesterCatalogCode(term) < before) {
        if (status === "completed")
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

function exactHours(row: TermOffering | null | undefined) {
  if (
    !row ||
    row.status !== "fixed" ||
    row.credits === null ||
    !Number.isFinite(row.credits) ||
    row.credits < 0 ||
    row.credits > 99 ||
    row.credits !== row.min ||
    row.credits !== row.max
  )
    return null;
  return row.credits;
}

export function prepareStudy({ plan, tree, catalog, options }: StudyInput) {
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
  const introductions = new Set(
    tree.nodes.filter((n) => isSurvey(n.title)).flatMap((n) => n.options),
  );
  const observations = academicRows(plan);
  // Supplemental offerings may resolve a locked course outside this program.
  // Only explicit options of the current tree can create candidate slots.
  const candidates = new Set(tree.nodes.flatMap((node) => node.options));
  const possibleSurvey = observations.find(
    (r) =>
      r.course.kind === "course" &&
      r.course.evidenceRole === "observation" &&
      ["completed", "in-progress", "planned"].includes(r.course.status) &&
      /^1100(?:\.\d{1,2})?H?$/.test(r.course.number ?? "") &&
      /\bSurvey\b/i.test(r.course.title ?? ""),
  );
  const career = referenceCareer(program);
  const offerings = new Map<string, Map<string, TermOffering | null>>();
  for (const row of catalog.offerings) {
    if (
      !career ||
      row.career !== career ||
      row.campus !== catalog.campus ||
      !catalog.terms.includes(row.term)
    )
      continue;
    const terms = offerings.get(row.code) ?? new Map();
    // An exact academic identity must be unique at this campus and term.
    terms.set(row.term, terms.has(row.term) ? null : row);
    offerings.set(row.code, terms);
  }
  const sensitive = new Set(
    options.sensitive.map((s) => s.trim().toUpperCase()),
  );
  const focus = (code: string) =>
    sensitive.has(code) || sensitive.has(code.split(" ")[0]) ? 1 : 0;
  const latest = [...catalog.terms].sort().at(-1)!;
  const base: Load[] = periods.map(() => ({
    amount: 0,
    heavy: 0,
    effort: 0,
    blocked: false,
  }));
  const fixed: Record<string, number> = {};
  const observationsByCode = new Map<string, (typeof observations)[number]>();
  const checks: StudyIssue[] = [],
    gaps: StudyIssue[] = [];
  const estimates = new Map<string, Estimate>();
  const existing = new Set<string>();
  const historicalPlans = new Set<string>();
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
  for (const s of plan.semesters)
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
      if (!candidates.has(code) || existing.has(code)) continue;
      existing.add(code);
      checks.push({
        kind: "alternative",
        title: code,
        path: "",
        detail: inactive.get(c.id),
      });
    }
  const level = referenceCareerKey(program) === "LAW" ? "Law" : program.career;
  const scheduled: {
    code: string;
    at: number;
    row: TermOffering;
    amount: number;
  }[] = [];
  const lockedExclusions = new Set<string>();
  const unknownTerms = new Set<number>();
  const parentCampus = (term: string) =>
    plan.schedule.campuses?.[term] ??
    plan.semesters.find((s) => s.term?.replace(/ /g, "") === term && s.campus)
      ?.campus;
  const occupied = new Set<string>();
  const forecast: {
    at: number;
    code: string;
    amount: number;
    eligible: number;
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
    if (termCode) occupied.add(termCode);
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
    const live =
      code && termCode && semesterCampus(plan, term) === catalog.campus
        ? offerings.get(code)?.get(termCode)
        : null;
    // A saved plan's estimate may come from a different term or campus.
    // Retain transcript evidence, but require the exact catalog for a plan.
    const planned = course.status === "planned";
    // A plan before the requested horizon is neither earned credit nor an
    // immovable future commitment. Preserve the record and flag it for review.
    if (planned && at < 0 && course.id) historicalPlans.add(course.id);
    const proof = planned ? course.catalogPlacement : null;
    const liveHours = exactHours(live);
    const mismatch =
      !!proof &&
      (proof.career !== level ||
        proof.campus !== catalog.campus ||
        proof.term !== term ||
        proof.hours !== liveHours);
    const registered = course.status === "in-progress";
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
          : liveHours
        : (course.credits ?? liveHours);
    const unverifiedPlan =
      planned && (at < 0 || !live?.verifiedRules || hours === null);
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
                  standing.dated.get(term + " " + code) ?? amount,
                );
          forecast.push({ at, code, amount, eligible });
        }
      }
      if (code) {
        load.heavy += focus(code);
        load.effort += focus(code) * 2;
      }
    }
    if (!code) continue;
    existing.add(code);
    if (planned && usable && at >= 0 && live && !mismatch) {
      if (live.verifiedRules && hours !== null)
        scheduled.push({ code, at, row: live, amount: units(hours) });
      else
        for (const rule of live.rules)
          checks.push({
            path: "",
            title: code,
            kind: "condition",
            detail: rule.text,
          });
    }
    if (!mismatch && usable && live?.verifiedRules)
      for (const clause of live.rules)
        if (clause.kind === "exclusion") {
          for (const item of clause.mentions)
            if (item !== code) lockedExclusions.add(item);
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
    if (fixed[code] === undefined || fixed[code] > slot) {
      fixed[code] = slot;
      observationsByCode.set(code, row);
      estimates.set(code, {
        code,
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
  for (const { at, code, amount, eligible } of forecast.sort(
    (a, b) => a.at - b.at,
  )) {
    const credit = counted.has(code) ? 0 : eligible;
    if (credit > 0) counted.add(code);
    if (credit < amount)
      base[at].unverified = (base[at].unverified ?? 0) + amount - credit;
  }
  for (let i = 0; i < periods.length; i++) {
    const t = periodLabel(periods[i]);
    const pinned = parentCampus(t) ?? (occupied.has(periods[i]) ? "COL" : null);
    if (pinned && catalog.campus !== pinned) {
      base[i].blocked = true;
      gaps.push({ path: "", title: t, kind: "campus", detail: pinned });
    }
    if (
      base[i].amount > units(options.limit) ||
      base[i].heavy > options.heavyLimit
    ) {
      base[i].blocked = true;
      gaps.push({ path: "", title: t, kind: "capacity" });
    }
  }
  const invalidCampus =
    !!program.campuses.length && !program.campuses.includes(catalog.campus);
  if (invalidCampus) {
    gaps.push({
      path: "0",
      title: program.title,
      kind: "campus",
      detail: catalog.campus,
    });
  }
  const slots = new Map<string, Slot[]>();
  const eligible = new Set([
    ...Array.from(offerings.keys()).filter((code) => candidates.has(code)),
    ...Object.keys(fixed),
  ]);
  function constraints(code: string, row: TermOffering) {
    const depends: Predicate[] = [],
      excludes: string[] = [],
      review: string[] = [];
    let minimumPrior = 0;
    for (const rule of row.rules) {
      const order = knownOrder(rule.kind);
      if (order) {
        depends.push(
          asPredicate(rule.expression, order, rule.text, code, eligible),
        );
        if (career === "Undergraduate" && order === "before")
          minimumPrior = Math.max(
            minimumPrior,
            standingFloor(rule.expression, rule.text),
          );
        if (rule.parse === "reference_expression") review.push(rule.text);
      } else if (rule.kind === "exclusion") {
        excludes.push(...rule.mentions.filter((c) => c !== code));
        if (
          !rule.mentions.length ||
          rule.parse === "text_only" ||
          rule.mentions.some((c) => c.includes(".XX"))
        )
          review.push(rule.text);
      } else review.push(rule.text);
    }
    return { depends, excludes, review, minPrior: units(minimumPrior) };
  }
  // The base already contains these loads. Keep their constraints separate
  // from both earned credit and the optional decision variables.
  const locked = scheduled.map(({ code, at, row, amount }) => ({
    code,
    slot: {
      at,
      amount,
      heavy: focus(code),
      effort: focus(code) * 2,
      observedTerm: row.term,
      projected: false,
      ...constraints(code, row),
    },
  }));
  const revisions = [...catalog.terms].sort().reverse();
  for (const [code, terms] of offerings) {
    if (
      !candidates.has(code) ||
      existing.has(code) ||
      lockedExclusions.has(code) ||
      (!options.honors && /\dH$/.test(code))
    )
      continue;
    const choices: Slot[] = [];
    const introductory = introductions.has(code);
    if (
      possibleSurvey &&
      [...terms.values()].some((row) =>
        row?.rules.some(
          (clause) =>
            clause.kind === "exclusion" &&
            /credit for any (?:OSU )?survey course/i.test(clause.text),
        ),
      )
    ) {
      checks.push({
        path: "",
        kind: "condition",
        title: code,
        detail: [
          possibleSurvey.course.subject,
          possibleSurvey.course.number,
          possibleSurvey.course.title,
        ]
          .filter(Boolean)
          .join(" "),
      });
      continue;
    }
    for (let at = 0; at < periods.length; at++) {
      const term = periods[at];
      const published = catalog.terms.includes(term);
      if (!published && (!options.forecast || term <= latest)) continue;
      // No carry-forward if the course is absent in an already published term.
      const observedTerm = published
        ? term
        : revisions.find((t) => t[3] === term[3]);
      if (!observedTerm) continue;
      const row = terms.get(observedTerm);
      const hours = exactHours(row);
      if (!row?.verifiedRules || hours === null) continue;
      const { depends, excludes, review, minPrior } = constraints(code, row);
      const heavy = focus(code);
      const effort = heavy
        ? 2
        : depends.flatMap(dependencies).some(focus)
          ? 1
          : 0;
      if (excludes.some((c) => existing.has(c))) continue;
      choices.push({
        at,
        amount: units(hours),
        heavy,
        effort,
        depends,
        excludes,
        review,
        ...(minPrior && { minPrior }),
        ...(introductory && { timingCost: 25000 * at }),
        observedTerm,
        projected: term !== observedTerm,
      });
    }
    if (!choices.length) continue;
    slots.set(code, choices);
    const amounts = [...new Set(choices.map((s) => s.amount))].sort(
      (a, b) => a - b,
    );
    estimates.set(code, {
      code,
      hours: amounts[0] / units(1),
      ...(amounts.length > 1 && { amounts }),
      fixed: false,
      rank:
        choices[0].effort * 3 +
        Number(choices.every((s) => s.projected)) * 3 +
        Number(/H$/.test(code)) +
        Math.min(...choices.map((s) => s.review.length)),
      available: true,
    });
  }
  // A broad elective pool may be trimmed before placement. Prioritize
  // existing dependencies during route generation, without introducing
  // any course or relaxing any leaf or parent rule.
  const supporting = new Set(
    locked.flatMap(({ slot }) => slot.depends.flatMap(dependencies)),
  );
  for (const code of supporting) {
    const estimate = estimates.get(code);
    if (estimate && !estimate.fixed) estimate.rank -= 32;
  }
  const needed = new Map<string, number>();
  for (const candidates of slots.values()) {
    for (const code of new Set(
      candidates.flatMap((s) => s.depends.flatMap(dependencies)),
    )) {
      needed.set(code, (needed.get(code) ?? 0) + 1);
    }
  }
  for (const [code, n] of needed) {
    const estimate = estimates.get(code);
    if (estimate && !estimate.fixed) estimate.rank -= Math.min(12, n * 3);
  }
  return {
    periods,
    slots,
    base,
    fixed,
    observationsByCode,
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
