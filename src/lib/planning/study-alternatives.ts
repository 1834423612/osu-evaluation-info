import { academicRows } from "./academic-evidence.ts";
import { periodLabel, planningHorizon } from "./degree-policy.ts";
import type { Campus } from "./reference-model.ts";
import { units } from "./reference-optimizer.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { courseCampus, semesterCampus, staleDraftScope } from "./schedule.ts";
import { campusIndex, exactHours, visitingDraft } from "./study-campus.ts";

export type StudyAlternative = {
  code: string;
  scheduledTerm: string;
  scheduledCampus: Campus;
  term: string;
  campus: Campus;
  home: Campus;
  observedTerm: string;
  hours: number;
  kind: "earlier" | "other-campus" | "visit" | "later";
  forecast: boolean;
  needsRoom: boolean;
};

type Placement = Pick<
  StudyAlternative,
  "code" | "scheduledTerm" | "scheduledCampus"
>;

/** A short list of catalog leads, never solver placements. Offering records
 * contain no section modality, seat count or enrollment authorization. */
export function studyAlternatives(
  input: StudyInput,
  preview: StudyPlan,
  // Interactive rows can show all eligible seasons. Summary consumers keep
  // the first useful lead per course.
  expand?: { draft?: { code: string; from: string } },
): StudyAlternative[] {
  const { plan, options, catalog } = input;
  if (
    !catalog.publication ||
    preview.publication !== catalog.publication ||
    (!expand && !input.catalogs?.length)
  )
    return [];
  const index = campusIndex(input);
  const periods = planningHorizon(options.start, options.count, options.summer);
  const dates = new Map(periods.map((t) => [periodLabel(t), t]));
  const loads = new Map(preview.terms.map((t) => [t.term, t]));
  // A minimum standing requirement can rule out an apparent lead. Counting all
  // projected credit here is only an upper bound, never an admission check.
  let total = units(preview.priorCredits) + units(preview.budget?.carry ?? 0);
  const before = new Map<string, number>();
  for (const term of periods) {
    before.set(term, total);
    total += units(loads.get(term)?.load ?? 0);
  }
  const entry = options.degree?.entry;
  const conflicts = new Set<string>();
  const rows = academicRows(plan, conflicts, "workload");
  const scheduled = new Map(preview.picks.map((p) => [p.code, p.term]));
  const priority: StudyAlternative[] = [];
  const earlier: StudyAlternative[] = [];
  const drafts: (Placement & { original?: string })[] = [];
  for (const { course, term: label, semester, protectedRecord } of rows) {
    const scheduledTerm = dates.get(label);
    if (!scheduledTerm || !course.subject || !course.number) continue;
    const code = course.subject + " " + course.number;
    scheduled.set(code, scheduledTerm);
    if (
      protectedRecord ||
      course.status !== "planned" ||
      course.userStatus ||
      course.repeated ||
      course.section ||
      course.personalResult ||
      course.catalogPlacement ||
      conflicts.has(code + "|" + label) ||
      plan.schedule.sectionChoices?.[label]?.[code]?.length ||
      semesterCampus(plan, label) !== index.home(scheduledTerm) ||
      staleDraftScope(plan, course, label, index.home(scheduledTerm))
    )
      continue;
    const original = dates.get(
      (semester.term ?? course.term ?? "").replaceAll(" ", ""),
    );
    const scheduledCampus = courseCampus(plan, course, label);
    if (!index.accepts(scheduledTerm, scheduledCampus, course.draftCampus))
      continue;
    drafts.push({
      code,
      scheduledTerm,
      scheduledCampus,
      original,
    });
  }

  function lead(
    p: Placement,
    kind: StudyAlternative["kind"],
    term: string,
    campus: Campus,
  ): StudyAlternative | undefined {
    const observedTerm = index.observed(term, p.code, campus);
    if (!observedTerm) return;
    const row = index.at(p.code, observedTerm, campus);
    const hours = exactHours(row);
    if (!row?.verifiedRules || !hours) return;
    const load = loads.get(term);
    const needsRoom =
      term !== p.scheduledTerm &&
      (!load ||
        load.blocked ||
        units(load.load) + units(load.reservedHours ?? 0) + units(hours) >
          units(options.limit));
    return {
      code: p.code,
      scheduledTerm: p.scheduledTerm,
      scheduledCampus: p.scheduledCampus,
      term,
      campus,
      home: index.home(term),
      observedTerm,
      hours,
      kind,
      forecast: observedTerm !== term,
      needsRoom,
    };
  }

  function away(p: Placement, term: string) {
    const home = index.home(term);
    const seen = index.observed(term, p.code, home);
    if (!seen || index.at(p.code, seen, home) !== undefined) return;
    const kind = term === p.scheduledTerm ? "other-campus" : "earlier";
    if (home === "COL") {
      for (const campus of index
        .allowed(term)
        .filter((c) => c !== home)
        .sort(index.compare(term))) {
        const found = lead(p, kind, term, campus);
        if (found) return found;
      }
      return;
    }
    if (
      options.visitMode === "no_col" ||
      options.visitMode === "no_travel" ||
      input.tree.program.career !== "UGRD" ||
      !visitingDraft(
        { homeCampus: home, campus: "COL", term: periodLabel(term) },
        home,
        term,
        entry,
      )
    )
      return;
    return lead(p, kind, term, "COL");
  }

  function earlierTerm(
    p: Placement,
    prerequisites: string[] = [],
    minimumPrior = 0,
  ) {
    if (p.scheduledCampus !== "COL") return;
    let best: StudyAlternative | undefined;
    for (const term of periods) {
      if (term >= p.scheduledTerm) break;
      if (
        index.home(term) === "COL" ||
        (before.get(term) ?? 0) < units(minimumPrior) ||
        prerequisites.some((code) => (scheduled.get(code) ?? "") >= term)
      )
        continue;
      const alt = away(p, term);
      if (!alt) continue;
      if (!best || !alt.needsRoom) best = alt;
      if (!alt.needsRoom) break;
    }
    if (best) earlier.push(best);
  }

  for (const p of drafts) {
    const { code, scheduledTerm, scheduledCampus, original } = p;
    if (expand) {
      if (expand.draft?.code !== code) continue;
      const from = expand.draft.from;
      for (const term of periods) {
        if (term < from || term === scheduledTerm) continue;
        const alt =
          term === from
            ? away(p, term)
            : lead(
                p,
                term < scheduledTerm ? "earlier" : "later",
                term,
                index.home(term),
              );
        if (alt) {
          priority.push(alt);
          // Later seasons have to leave room for the prerequisite chain.
          // Offer the nearest home fallback, as in automatic recovery.
          if (term > scheduledTerm) break;
        }
      }
      continue;
    }
    const home = index.home(scheduledTerm);
    const blocked = preview.gaps.some(
      (g) =>
        g.kind === "unknown_load" &&
        g.title === code &&
        g.detail === periodLabel(scheduledTerm),
    );
    if (home !== scheduledCampus || blocked) {
      const alt =
        home !== scheduledCampus
          ? lead(p, "visit", scheduledTerm, scheduledCampus)
          : away(p, scheduledTerm);
      if (alt) priority.push(alt);
      for (const term of periods) {
        if (term <= scheduledTerm) continue;
        const later = lead(p, "later", term, index.home(term));
        if (later) {
          priority.push(later);
          break;
        }
      }
      continue;
    }
    const prior =
      original && original < scheduledTerm ? away(p, original) : undefined;
    if (prior) priority.push(prior);
    else earlierTerm(p);
  }
  // The summary is short, but every course row needs its own alternatives.
  for (const p of preview.picks) {
    if (expand) {
      const placement = {
        code: p.code,
        scheduledTerm: p.term,
        scheduledCampus: p.campus ?? index.home(p.term),
      };
      for (const term of periods) {
        if (term > p.term) break;
        if (
          (before.get(term) ?? 0) < units(p.minimumPrior ?? 0) ||
          p.prerequisites.some((code) => (scheduled.get(code) ?? "") >= term)
        )
          continue;
        const home = index.home(term);
        const campuses = index.allowed(term);
        if (
          home !== "COL" &&
          options.visitMode !== "no_col" &&
          options.visitMode !== "no_travel" &&
          term > index.latest &&
          input.tree.program.career === "UGRD" &&
          visitingDraft(
            { homeCampus: home, campus: "COL", term: periodLabel(term) },
            home,
            term,
            entry,
          ) &&
          (options.visitMode === "compare" ||
            (!drafts.some(
              (d) => d.scheduledTerm === term && d.scheduledCampus === "COL",
            ) &&
              !preview.picks.some(
                (other) =>
                  other.code !== p.code &&
                  other.term === term &&
                  other.campus === "COL",
              )))
        )
          campuses.push("COL");
        for (const campus of campuses) {
          if (term === p.term && campus === placement.scheduledCampus) continue;
          const alt = lead(
            placement,
            term === p.term ? "other-campus" : "earlier",
            term,
            campus,
          );
          if (alt) earlier.push(alt);
        }
      }
      continue;
    }
    earlierTerm(
      {
        code: p.code,
        scheduledTerm: p.term,
        scheduledCampus: p.campus ?? index.home(p.term),
      },
      p.prerequisites,
      p.minimumPrior,
    );
  }
  return priority.concat(
    earlier.sort(
      (a, b) =>
        Number(a.needsRoom) - Number(b.needsRoom) ||
        a.term.localeCompare(b.term) ||
        a.scheduledTerm.localeCompare(b.scheduledTerm) ||
        a.code.localeCompare(b.code, "en"),
    ),
  );
}
