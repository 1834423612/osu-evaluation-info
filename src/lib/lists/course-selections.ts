import type { Pathway, PathwayTerm, Variant } from "./pathway-schedule.ts";
import { bestOffering, selectionKey, surveyPair } from "./pathway-schedule.ts";
import type {
  SubstitutionResult,
  BundleCatalog,
} from "./substitution-types.ts";
import { resolveBundle } from "./pathway-bundles.ts";
import { mapSwaps } from "./pathway-comparison.ts";
import { copyPlanShare } from "../planning/share-snapshot.ts";
import { planSchema, type Plan } from "../planning/model.ts";
import { toPlanShare } from "./pathway-schedule.ts";

// Links carry course codes only. Resolve each member against the published
// release before allowing any credits or classifications into the schedule.
export function bindSelections(
  data: Pathway,
  variant: Variant,
  results: Record<string, SubstitutionResult>,
  catalog?: BundleCatalog,
  swaps: string[] = [],
): Pathway {
  const assigned = variant.schedule ?? { ...data.base, ...variant.changes };
  const occupied = new Set(Object.keys(assigned));
  const pair = surveyPair(data, variant);
  const usable: Record<string, SubstitutionResult> = {};
  for (const [original, source] of Object.entries(results)) {
    let row = source;
    if (
      !Object.hasOwn(assigned, original) ||
      original === pair[1] ||
      variant.transfer?.target === original ||
      original !== row.course ||
      row.major !== data.code ||
      (!data.authorPlan && row.variant !== variant.id) ||
      (data.release && row.release !== data.release)
    )
      continue;
    if (data.authorPlan) {
      const slots = original === pair[0] ? pair : [original];
      if (
        !data.release ||
        !variant.referenceVariant ||
        row.variant !== variant.referenceVariant ||
        row.term !== assigned[original] ||
        row.campus !== data.target?.campus ||
        row.campus !== data.meta.campus ||
        !slots.every((code) => variant.referenceSlots?.includes(code)) ||
        !(row.requiredCredits > 0) ||
        row.requiredCredits !==
          slots.reduce((n, code) => n + (variant.plannedHours?.[code] ?? 0), 0)
      )
        continue;
    }
    if (row.bundle && catalog) {
      const value = swaps.find(
        (s) =>
          s.startsWith(original + "|") && s.includes(" + ") && s.length < 160,
      );
      const key = value?.slice(original.length + 1);
      if (key && !row.options.some((o) => selectionKey(o.codes) === key)) {
        const custom = resolveBundle(catalog, row, key.split(" + "), occupied);
        if (custom)
          row = {
            ...row,
            catalog: { ...row.catalog, ...custom.catalog },
            options: [custom.choice, ...row.options],
          };
      }
    }
    const options = row.options.filter((o) => {
      if (
        !o.codes.length ||
        o.codes.length > 3 ||
        (data.authorPlan &&
          o.codes.length > 1 &&
          o.credits < row.requiredCredits) ||
        new Set(o.codes).size !== o.codes.length
      )
        return false;
      const members = o.codes.map((c, i) =>
        bestOffering(row.catalog[c], o.referenceTerms[i] ?? assigned[original]),
      );
      return (
        o.codes.every(
          (c, i) =>
            (!Object.hasOwn(assigned, c) ||
              (original === pair[0] &&
                pair.includes(c) &&
                o.codes.length === 2)) &&
            members[i] &&
            /^[A-Z][A-Z& ]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/.test(c),
        ) &&
        Math.abs(
          o.credits - members.reduce((sum, m) => sum + (m?.credits ?? 0), 0),
        ) < 0.001
      );
    });
    usable[original] = {
      ...row,
      options: data.authorPlan
        ? options.map((o) => ({
            ...o,
            status: "planning" as const,
            observed:
              o.observed &&
              row.term === assigned[original] &&
              row.campus === data.target?.campus,
          }))
        : options,
    };
  }
  return { ...data, substitutions: { variant: variant.id, results: usable } };
}

export function readSelections(data: Pathway, id: string, values: string[]) {
  const selected = mapSwaps(data, id, values);
  const variant = data.variants.find((v) => v.id === id);
  const assigned = variant?.schedule ?? { ...data.base, ...variant?.changes };
  for (const [original, code] of Object.entries(selected)) {
    if (Object.hasOwn(assigned, code) || variant?.transfer?.target === original)
      delete selected[original];
  }
  const used = new Set(Object.values(selected));
  if (data.substitutions?.variant === id)
    for (const [original, pool] of Object.entries(data.substitutions.results)) {
      if (selected[original]) continue;
      const found = pool.options.find(
        ({ codes }) =>
          values.includes(original + "|" + selectionKey(codes)) &&
          codes.every((c) => !used.has(c)),
      );
      if (found) {
        selected[original] = selectionKey(found.codes);
        for (const c of found.codes) used.add(c);
      }
    }
  return selected;
}

export function summarizeSelection(
  variant: Variant,
  terms: PathwayTerm[],
  shifted = false,
) {
  let publishedHours = 0,
    estimatedHours = 0;
  for (const { items, key } of terms)
    for (const item of items) {
      if (item.reserved || item.transfer) continue;
      if (
        !shifted &&
        key === item.observed &&
        item.classes &&
        (!item.evidenceCampus || item.evidenceCampus === "COL")
      )
        publishedHours += item.credits;
      else estimatedHours += item.credits;
    }
  return { ...variant, publishedHours, estimatedHours };
}

export function copyPathway(
  workspace: Plan,
  terms: PathwayTerm[],
  title: string,
  campus: string | undefined,
  scenarioId: string,
  uuid: () => string,
) {
  const copied = copyPlanShare(
    workspace,
    toPlanShare(terms, title, campus),
    scenarioId,
    uuid,
  );
  const plan = copied.scenarios!.at(-1)!.plan;
  // Only the private copy receives workload estimates. They do not travel
  // with a plan share and never enter an academic record's credits.
  for (const term of terms) {
    const semester = plan.semesters.find((s) => s.term === term.term);
    const home = plan.schedule.campuses?.[term.term] ?? "COL";
    for (const item of term.items) {
      if (item.transfer || item.reserved) continue;
      const course = semester?.courses.find(
        (c) => c.subject + " " + c.number === item.code,
      );
      if (!course?.id) continue;
      // A manually authored course has its own hours, but an unobserved
      // alternative can inherit an unrelated original course's hours.
      if (
        (item.observed || item.code === item.original) &&
        (item.evidenceCampus ?? (item.observed ? "COL" : home)) === home &&
        (item.credits > 0 || (item.observed && item.credits === 0)) &&
        item.credits <= 99
      )
        course.pathwayEstimate = {
          code: item.code,
          term: term.term,
          campus: home,
          hours: item.credits,
        };
      if (!item.survey) continue;
      (plan.schedule.groups ??= []).push({
        id: uuid(),
        kind: "alternatives",
        title: "University Survey",
        term: term.term,
        courseIds: [course.id],
        selectedCourseId: course.id,
      });
    }
  }
  return planSchema.parse(copied);
}
