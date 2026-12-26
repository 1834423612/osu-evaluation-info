import { historyIndex } from "./study-offering-evidence.ts";
import { seasonLookup, type SeasonSupport } from "./study-season-history.ts";
import type { StudyInput, StudyOptions } from "./reference-profile.ts";
import type { PlanCourse } from "./model.ts";
import { periodLabel } from "./degree-policy.ts";
import {
  referenceCampuses,
  referenceCareer,
  referenceCareerKey,
  type Campus,
  type ProgramCatalog,
  type TermOffering,
} from "./reference-model.ts";

export function homeFor(
  input: Pick<StudyInput, "catalog" | "options">,
  term: string,
): Campus {
  return input.options.campuses?.[term] ?? input.catalog.campus;
}

export function allowedCampuses(
  home: Campus,
  term: string,
  options: Pick<StudyOptions, "regional" | "regionalFrom">,
): Campus[] {
  if (home !== "COL" || (options.regionalFrom && term < options.regionalFrom))
    return [home];
  return [
    ...new Set([
      home,
      ...(options.regional ?? []).filter(
        (c) => referenceCampuses.includes(c) && c !== "COL",
      ),
    ]),
  ];
}

// This exception is scoped to a single draft. It never expands the
// campuses available to the optimizer for other courses in that semester.
export function visitingDraft(
  draft: PlanCourse["draftCampus"],
  home: Campus,
  term: string,
  entry?: string,
) {
  return (
    !!draft &&
    home !== "COL" &&
    draft.campus === "COL" &&
    draft.homeCampus === home &&
    draft.term === periodLabel(term) &&
    !!entry &&
    Number(term) >= Number(entry) + 10
  );
}

export function exactHours(row: TermOffering | null | undefined) {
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

/** One snapshot, one program/version. Never fill a missing season with the
 * other campus or silently switch a previously scheduled course. */
export function campusIndex(input: StudyInput) {
  const { catalog, tree, options } = input;
  const career = referenceCareer(tree.program);
  const catalogs = new Map<Campus, ProgramCatalog>();
  const offerings = new Map<string, Map<string, TermOffering | null>>();
  const terms = [...catalog.terms].sort().reverse();
  const latest = terms[0];
  for (const batch of [catalog, ...(input.catalogs ?? [])]) {
    if (
      batch.status !== "published" ||
      batch.edition !== catalog.edition ||
      batch.programId !== catalog.programId ||
      batch.versionId !== catalog.versionId ||
      batch.publication !== catalog.publication ||
      batch.terms.length !== terms.length ||
      !batch.terms.every((t) => terms.includes(t)) ||
      catalogs.has(batch.campus) ||
      !referenceCampuses.includes(batch.campus)
    )
      throw Error("reference_mismatch");
    catalogs.set(batch.campus, batch);
    for (const row of batch.offerings) {
      if (
        !career ||
        row.career !== career ||
        row.campus !== batch.campus ||
        !terms.includes(row.term)
      )
        continue;
      const entries =
        offerings.get(row.code) ?? new Map<string, TermOffering | null>();
      const key = batch.campus + "|" + row.term;
      entries.set(key, entries.has(key) ? null : row);
      offerings.set(row.code, entries);
    }
  }
  const home = (term: string) => homeFor(input, term);
  const allowed = (term: string) => allowedCampuses(home(term), term, options);
  const accepts = (
    term: string,
    campus: Campus,
    draft?: PlanCourse["draftCampus"],
  ) =>
    allowed(term).includes(campus) ||
    (campus === "COL" &&
      options.visitMode !== "no_col" &&
      tree.program.career === "UGRD" &&
      visitingDraft(draft, home(term), term, options.degree?.entry));
  const archive = historyIndex(input);
  const lookup = seasonLookup(input);
  const seasonal = lookup?.support;
  const projected = new Map<string, TermOffering>();
  const inferred = new Map<string, ReturnType<typeof archive.summary>>();
  function recurring(code: string, term: string, campus: Campus) {
    if (!lookup || term <= latest || terms.some((t) => t[3] === term[3]))
      return;
    const key = [code, campus, term[3]].join("|");
    if (inferred.has(key)) return inferred.get(key);
    const summary = archive.summary(code, term, campus);
    const result =
      summary &&
      !summary.observations.some((o) =>
        archive.hasObservation(code, o.term, campus),
      )
        ? lookup.project(code, term, campus, summary)
        : undefined;
    if (result)
      projected.set([code, campus, result.row.term].join("|"), result.row);
    inferred.set(key, result?.summary);
    return result?.summary;
  }
  const history = {
    ...archive,
    summary: (code: string, term: string, campus: Campus) =>
      recurring(code, term, campus) ?? archive.summary(code, term, campus),
  };
  function observed(term: string, code?: string, campus?: Campus) {
    if (input.history && code && campus && options.forecast && term > latest) {
      const seen = terms.find((t) => t[3] === term[3]);
      if (!seen) {
        const projectedTerm = recurring(code, term, campus)?.lastOffered;
        if (projectedTerm) return projectedTerm;
      }
      const evidence = archive.summary(code, term, campus);
      const last = evidence?.observations.at(-1);
      if (
        last?.state === "ambiguous" ||
        (last?.state === "unknown" &&
          history.hasObservation(code, last.term, campus))
      )
        return;
      if (
        !seen ||
        last?.state === "absent" ||
        offerings.get(code)?.get(campus + "|" + seen) === undefined
      ) {
        const projection = history.projection(code, term, campus);
        if (projection) {
          projected.set([code, campus, projection.term].join("|"), projection);
          return projection.term;
        }
        if (last?.state === "absent") return;
      }
    }
    return terms.includes(term)
      ? term
      : options.forecast && term > latest
        ? terms.find((t) => t[3] === term[3])
        : undefined;
  }
  function at(code: string, term: string, campus: Campus) {
    if (!terms.includes(term))
      return projected.get([code, campus, term].join("|"));
    return offerings.get(code)?.get(campus + "|" + term);
  }
  // Only the exact semester can supply a missing workload. A printed code
  // with a live conflict, including ambiguous or variable hours, stays unresolved.
  function existingHours(course: PlanCourse, term: string, campus: Campus) {
    if (
      !course.subject ||
      !course.number ||
      course.kind !== "course" ||
      course.evidenceRole !== "observation" ||
      !["planned", "in-progress"].includes(course.status) ||
      !accepts(term, campus, course.draftCampus) ||
      !terms.includes(term)
    )
      return null;
    const code = course.subject + " " + course.number;
    const live = at(code, term, campus);
    if (live !== undefined) return exactHours(live);
    if (course.studySuggestion || course.catalogPlacement || course.draftCampus)
      return null;
    const pages = catalogs
      .get(campus)
      ?.referenceHours?.filter(
        (page) =>
          page.term === term &&
          page.campus === campus &&
          page.career === referenceCareerKey(tree.program),
      );
    if (pages?.length !== 1) return null;
    const n = pages[0].hours[code];
    return Number.isFinite(n) &&
      n > 0 &&
      n <= 99 &&
      (course.credits === null || course.credits === n)
      ? n
      : null;
  }
  // On otherwise identical choices prefer a program-listed location,
  // then the home campus. Checkbox and API response order are not intent.
  function campusRank(term: string, campus: Campus) {
    const listed = tree.program.campuses;
    return (
      (listed.length && !listed.includes(campus) ? 2 : 0) +
      Number(home(term) !== campus)
    );
  }
  const compare = (term: string) => (a: Campus, b: Campus) =>
    campusRank(term, a) - campusRank(term, b) || a.localeCompare(b, "en");
  const placements = new Map<
    string,
    { term?: string; campus?: Campus; conflict?: boolean }
  >();
  for (const edit of options.adjustments ?? []) {
    if (edit.kind === "pool" || edit.kind === "draft") continue;
    const pin = placements.get(edit.code) ?? {};
    if ("term" in edit) {
      if (pin.term && pin.term !== edit.term) pin.conflict = true;
      pin.term = edit.term;
    }
    if ("campus" in edit) {
      if (pin.campus && pin.campus !== edit.campus) pin.conflict = true;
      pin.campus = edit.campus;
    }
    placements.set(edit.code, pin);
  }
  function visit(code: string, term: string) {
    const pin = placements.get(code);
    const origin = home(term);
    if (
      !pin ||
      pin.conflict ||
      (pin.term && pin.term !== term) ||
      pin.campus !== "COL" ||
      options.visitMode === "no_col" ||
      origin === "COL" ||
      term <= latest ||
      !options.forecast ||
      tree.program.career !== "UGRD"
    )
      return;
    const draft = {
      term: periodLabel(term),
      homeCampus: origin,
      campus: pin.campus,
    };
    if (visitingDraft(draft, origin, term, options.degree?.entry)) return draft;
  }
  function candidates(code: string, term: string) {
    const pin = placements.get(code);
    if (pin?.conflict || (pin?.term && pin.term !== term)) return [];
    const campuses = pin?.campus
      ? accepts(term, pin.campus, visit(code, term))
        ? [pin.campus]
        : []
      : allowed(term);
    return campuses.sort(compare(term)).flatMap((campus) => {
      const seen = observed(term, code, campus);
      if (!seen) return [];
      const row = at(code, seen, campus);
      const summary = history.summary(code, term, campus);
      if (
        (summary?.reason === "ambiguous" &&
          summary.observations.at(-1)?.state === "ambiguous") ||
        (summary?.reason === "unavailable" && summary.known === 3)
      )
        return [];
      return row?.verifiedRules && exactHours(row) !== null ? [row] : [];
    });
  }
  // Permission to add a second campus is derived from the home semester.
  // A pending Columbus move therefore affects every seat in that semester.
  const awaitingTransfer = (term: string) =>
    tree.program.career === "UGRD" &&
    !(options.degree ?? options.campusPlan)?.campusApproved &&
    input.catalog.campus !== "COL" &&
    home(term) === "COL";
  return {
    history,
    seasonal,
    catalogs,
    offerings,
    home,
    allowed,
    accepts,
    existingHours,
    at,
    observed,
    candidates,
    visit,
    compare,
    campusRank,
    latest,
    terms,
    awaitingTransfer,
  };
}

export type ForecastReservation = {
  offeringHistory?: SeasonSupport;
  history?: import("./study-offering-evidence.ts").OfferingEvidence;
  term: string;
  code: string;
  campus: Campus;
  observedTerm: string;
  alternatives: string[];
  hours: number;
  path?: string;
};

/** A future draft is kept in its own semester. A shorthand family can
 * reserve capacity only when all active, explicit decimal options under
 * one auditable path agree on fixed hours. It never chooses a suffix. */
export function draftReservation(
  input: StudyInput,
  index: ReturnType<typeof campusIndex>,
  code: string,
  term: string,
  campus: Campus,
  draft?: PlanCourse["draftCampus"],
): ForecastReservation | null {
  if (
    !input.options.forecast ||
    term <= index.latest ||
    !index.accepts(term, campus, draft)
  )
    return null;
  const observedTerm = index.observed(term, code, campus);
  if (!observedTerm) return null;
  const exact = index.at(code, observedTerm, campus);
  const hours = exactHours(exact);
  if (exact?.verifiedRules && hours !== null) {
    const offeringHistory = index.seasonal?.(
      exact,
      term,
      index.history.summary(code, term, campus),
    );
    return {
      term,
      code,
      observedTerm,
      campus,
      alternatives: [code],
      hours,
      ...(offeringHistory && { offeringHistory }),
      ...(input.history?.state === "ready" && {
        history: index.history.summary(code, term, campus),
      }),
    };
  }
  if (exact !== undefined || !/^[A-Z& ]+ \d{4}$/.test(code)) return null;
  const family = (c: string) =>
    c.startsWith(code + ".") && /\.\d{1,2}$/.test(c);
  const branches = input.tree.nodes.filter(
    (n) => !n.check && n.options.some(family),
  );
  if (branches.length !== 1 || branches[0].options.includes(code)) return null;
  const branch = branches[0];
  const alternatives = branch.options.filter(
    (c) =>
      family(c) &&
      !branch.excluded.includes(c) &&
      index.at(c, observedTerm, campus) !== undefined,
  );
  if (!alternatives.length) return null;
  const rows = alternatives.map((c) => index.at(c, observedTerm, campus));
  const first = exactHours(rows[0]);
  if (
    first === null ||
    rows.some((r) => !r?.verifiedRules || exactHours(r) !== first)
  )
    return null;
  return {
    term,
    code,
    observedTerm,
    campus,
    alternatives,
    hours: first,
    path: branch.path,
  };
}

/** A draft can retain the shared restrictions without impersonating a
 * specific decimal course. Reciprocal exclusions between variants are
 * already enforced by reserving the entire family. Any material difference
 * in requirements is left for explicit section selection. */
export function sharedVariantRules(
  index: ReturnType<typeof campusIndex>,
  r: ForecastReservation,
) {
  if (!r.path || !r.alternatives.length) return null;
  const members = new Set([r.code, ...r.alternatives]);
  const digits = r.code.split(" ").at(-1)!;
  if (!/^\d{4}$/.test(digits)) return null;
  const suffix = new RegExp("\\b" + digits + "\\.\\d{1,2}\\b", "g");
  let baseline: string | undefined, common: TermOffering | undefined;
  for (const alt of r.alternatives) {
    const row = index.at(alt, r.observedTerm, r.campus);
    if (!row?.verifiedRules || exactHours(row) !== r.hours) return null;
    const rules = row.rules.map((rule) =>
      rule.kind !== "exclusion"
        ? rule
        : {
            ...rule,
            mentions: rule.mentions.filter((c) => !members.has(c)),
          },
    );
    const key = JSON.stringify(
      rules.map((rule, i) =>
        rule.kind !== "exclusion"
          ? rule
          : {
              ...rule,
              text: rule.text.replace(suffix, (n) =>
                row.rules[i].mentions.some(
                  (m) => members.has(m) && m.endsWith(" " + n),
                )
                  ? digits + ".XX"
                  : n,
              ),
            },
      ),
    );
    if (baseline !== undefined && key !== baseline) return null;
    baseline = key;
    common ??= { ...row, code: r.code, rules };
  }
  return common ?? null;
}
