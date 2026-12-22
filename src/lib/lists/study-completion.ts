import type { Study, StudyCourse } from "./model.ts";
import type { Pathway } from "./pathway-schedule.ts";
import { studyVersionFrom } from "./study.ts";
import { text, type Locale } from "../i18n.ts";

type Version = Study["versions"][number];

export function reservedCode(title: string, hours: number) {
  return "@" + title.trim() + "|" + hours;
}

type CompletionRequest = {
  study: Study;
  versionIndex: number;
  program: Pathway;
  variantId: string;
  locale: Locale;
  replace?: boolean;
  previousProgram?: Pathway;
};

// Keep the author's order, extra courses, annotations and source section IDs.
// A program describes planning slots, not enrollment or earned credit.
export function completeStudy({
  study,
  versionIndex,
  program,
  variantId,
  locale,
  replace = false,
  previousProgram,
}: CompletionRequest) {
  const current = study.versions[versionIndex];
  const source = program.variants.find((v) => v.id === variantId);
  if (!current || !source || study.program !== program.code) return null;
  const reference = studyVersionFrom(program, source, locale);
  const sameCampus = study.campus === program.meta.campus;
  const sameEdition =
    !study.versionLabel || study.versionLabel === program.versionLabel;
  const applyRows = sameCampus && (sameEdition || replace);
  // A variant switch advances only untouched library defaults. Edited text
  // belongs to the author even when other fields still match the old edition.
  const basis = current.basis;
  const priorProgram =
    program.code === basis?.program ? program : previousProgram;
  const prior =
    basis &&
    priorProgram &&
    basis.program === priorProgram.code &&
    basis.publication === priorProgram.meta.publication &&
    basis.edition === priorProgram.versionLabel &&
    (basis.variant !== variantId || basis.program !== program.code)
      ? priorProgram.variants.find((v) => v.id === basis.variant)
      : undefined;
  const previous =
    prior && priorProgram
      ? studyVersionFrom(priorProgram, prior, locale)
      : undefined;
  const earlier = new Map(previous?.courses.map((c) => [c.code, c]));
  const sameText = (value: string, en?: string, zh?: string) =>
    value === en || value === zh;
  const sameList = (list: string[], old?: string[]) =>
    !!old && list.length === old.length && list.every((v, i) => v === old[i]);
  const targets = new Map(reference.courses.map((c) => [c.code, c]));
  const assigned = new Set(current.courses.map((c) => c.code));
  const matches = (c: StudyCourse) =>
    applyRows && targets.get(c.code)?.period === c.period;
  const matched = current.courses.filter(matches);
  const referenceTransfer = reference.transfer;
  const existing = current.transfer;
  const wasDefault =
    previous?.transfer &&
    existing &&
    previous.transfer.code === existing.code &&
    previous.transfer.referenceTerm === existing.referenceTerm &&
    previous.transfer.fallback === existing.fallback;
  const canUpdateTransfer =
    (replace || wasDefault) &&
    existing &&
    matched.some((c) => c.code === existing.code);
  let transfer = canUpdateTransfer ? undefined : existing;
  if (referenceTransfer) {
    const target = matched.find((c) => c.code === referenceTransfer.code);
    if (
      target &&
      (!target.options.length ||
        replace ||
        sameList(target.options, earlier.get(target.code)?.options))
    ) {
      if (!transfer) transfer = { ...referenceTransfer };
      else if (transfer.code === target.code && !transfer.referenceTerm)
        transfer = {
          ...transfer,
          referenceTerm: referenceTransfer.referenceTerm,
        };
    }
  }
  let skippedOptions = 0;
  const changed: string[] = [];
  const courses = current.courses.map((c) => {
    const row = targets.get(c.code);
    if (!row || !matches(c)) return c;
    const priorRow = earlier.get(c.code);
    const previousMatch = priorRow?.period === c.period ? priorRow : undefined;
    const options =
      transfer?.code === c.code
        ? []
        : row.options.filter((code) => !assigned.has(code));
    skippedOptions += row.options.length - options.length;
    const item: StudyCourse = {
      ...c,
      title: replace || !c.title.trim() ? row.title : c.title,
      // Empty manual rows start at 0. A titled 0-credit activity is intentional.
      hours:
        replace ||
        !Number.isFinite(c.hours) ||
        (!c.title.trim() && c.hours === 0)
          ? row.hours
          : c.hours,
      requirement:
        replace ||
        !c.requirement.trim() ||
        c.requirement === previousMatch?.requirement
          ? row.requirement
          : c.requirement,
      options:
        replace ||
        !c.options.length ||
        sameList(c.options, previousMatch?.options)
          ? options
          : c.options,
      next:
        replace || !c.next.length || sameList(c.next, previousMatch?.next)
          ? row.next
          : c.next,
      areas:
        replace || !c.areas.length || sameList(c.areas, previousMatch?.areas)
          ? row.areas
          : c.areas,
      review: replace ? row.review : c.review,
    };
    if (JSON.stringify(item) !== JSON.stringify(c)) changed.push(c.code);
    return item;
  });
  const fill = (value: string, fallback: string) =>
    replace || !value.trim() ? fallback : value;
  const name =
    !current.name.trim() ||
    ["Main plan", "主方案"].includes(current.name) ||
    sameText(current.name, prior?.title, prior?.titleZh)
      ? reference.name
      : current.name;
  const version: Version = {
    ...current,
    basis: reference.basis,
    name,
    note:
      current.note.trim() && !sameText(current.note, prior?.note, prior?.noteZh)
        ? current.note
        : reference.note,
    checks:
      replace ||
      sameList(current.checks, previous?.checks) ||
      !current.checks.some((s) => s.trim())
        ? reference.checks
        : current.checks,
    gaps:
      replace ||
      sameList(current.gaps, previous?.gaps) ||
      !current.gaps.some((s) => s.trim())
        ? reference.gaps
        : current.gaps,
    courses,
  };
  if (transfer) version.transfer = transfer;
  else delete version.transfer;
  const oldProgram =
    prior && priorProgram?.code !== program.code ? priorProgram : undefined;
  const result: Study = {
    ...study,
    versionLabel: fill(study.versionLabel, program.versionLabel),
    minimum:
      replace || !study.minimum || study.minimum === oldProgram?.minimum
        ? program.minimum
        : study.minimum,
    track: fill(
      sameText(study.track, oldProgram?.track, oldProgram?.trackZh)
        ? ""
        : study.track,
      text(locale, program.track, program.trackZh),
    ),
    assumptions: fill(
      sameText(
        study.assumptions,
        oldProgram?.assumptions,
        oldProgram?.assumptionsZh,
      )
        ? ""
        : study.assumptions,
      text(locale, program.assumptions, program.assumptionsZh),
    ),
    sources:
      replace ||
      sameList(study.sources, oldProgram?.sources) ||
      !study.sources.some((s) => s.trim())
        ? program.sources
        : study.sources,
    versions: study.versions.map((v, i) => (i === versionIndex ? version : v)),
  };
  return {
    study: result,
    matched: matched.length,
    changed,
    skipped: current.courses.filter((c) => !matches(c)).map((c) => c.code),
    missing: reference.courses
      .filter((c) => !assigned.has(c.code))
      .map((c) => c.code),
    skippedOptions,
    sameCampus,
    sameEdition,
  };
}
