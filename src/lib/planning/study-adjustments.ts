import { visitReview } from "./campus-feasibility.ts";
import type { StudyInput, StudyPlan, Proposal } from "./reference-solver.ts";
import type { Campus } from "./reference-model.ts";
import { minimums } from "./reference-plan.ts";
import { campusIndex, exactHours } from "./study-campus.ts";
import { previewStudy } from "./study-draft-move.ts";
import { academicRows } from "./academic-evidence.ts";
import {
  individualConsent,
  restrictedToAnotherProgram,
  specialExperience,
} from "./degree-fit.ts";

export class StudyConflict extends Error {
  readonly reasons: string[];
  readonly conflicts: { term: string; courses: string[] }[];
  constructor(input: StudyInput, p: StudyPlan, edits: StudyEdit[]) {
    super("study_conflict");
    const d = visitReview(input, p);
    this.reasons = d?.reasons ?? [...new Set(p.gaps.map((g) => g.kind))];
    this.conflicts = d
      ? [{ term: d.term, courses: d.courses }]
      : edits.flatMap((e) =>
          e.kind === "pool" ? [] : [{ term: e.term, courses: [e.code] }],
        );
  }
}
export type StudyEdit =
  | { kind: "pool"; path: string; codes: string[] }
  | { kind: "place"; code: string; term: string; campus: Campus; from: string }
  | { kind: "draft"; code: string; term: string };

export type StudyItem = {
  code: string;
  title?: string;
  hours: number | null;
  published: boolean;
  disabled?: "used" | "unavailable" | "restricted";
};
export type StudyPool = {
  path: string;
  title: string;
  active: string[];
  items: StudyItem[];
  hours: number;
  count: number;
  theme: boolean;
  official: boolean;
  exactHours: boolean;
  exactCount: boolean;
};

const amount = (p: Proposal) => p.credits ?? p.estimatedHours ?? 0;
const within = (path: string, group: string) =>
  path === group || path.startsWith(group + ".");

// Display the audit's own alternatives. Never flatten an AND branch into a
// pick-one list, or treat an unrelated course with the same prefix as eligible.
export function studyPools(input: StudyInput, preview: StudyPlan) {
  const index = campusIndex(input);
  const nodes = new Map(input.tree.nodes.map((n) => [n.path, n]));
  const children = new Map<string, typeof input.tree.nodes>();
  for (const n of nodes.values())
    if (n.parent) {
      const list = children.get(n.parent) ?? [];
      list.push(n);
      children.set(n.parent, list);
    }
  const held = new Set(
    academicRows(input.plan, undefined, "workload").map(
      ({ course: c }) => c.subject + " " + c.number,
    ),
  );
  const taken = new Set(preview.picks.map((p) => p.code));
  const result = new Map<string, StudyPool>();
  for (const pick of preview.picks) {
    if (result.has(pick.code)) continue;
    const leaf = nodes.get(pick.path);
    const parent = leaf?.parent && nodes.get(leaf.parent);
    const siblings = parent && children.get(parent.path);
    const tag = /^degree\/(F[1-7]|T[1-8]|CIV)$/.exec(pick.path)?.[1];
    const theme = !!tag?.startsWith("T");
    const group =
      parent &&
      siblings &&
      !minimums(parent).all &&
      !parent.check &&
      !parent.options.length &&
      siblings.length > 1 &&
      siblings.every(
        (n) =>
          !children.has(n.path) &&
          !n.check &&
          n.rules.some((r) => r.kind === "course"),
      )
        ? parent
        : leaf;
    if (!tag && (!group || group.check || minimums(group).restricted)) continue;
    const path = group?.path ?? pick.path;
    const picks = preview.picks.filter((p) => within(p.path, path));
    const active = picks.map((p) => p.code);
    const limits = group && minimums(group);
    const banned = new Set<string>();
    for (let n = group; n; n = n.parent ? nodes.get(n.parent) : undefined)
      for (const c of n.excluded) banned.add(c);
    const leaves = group
      ? group === leaf
        ? [group]
        : children.get(group.path)!
      : [];
    const unresolved = new Set(leaves.flatMap((n) => n.unresolved));
    const pool = tag
      ? [...index.offerings]
          .filter(([, rows]) =>
            [...rows.values()].some((r) => r?.tags?.includes(tag)),
          )
          .map(([code]) => code)
      : leaves.flatMap((n) =>
          [...n.options, ...n.unresolved].filter(
            (c) => !n.excluded.includes(c) && !banned.has(c),
          ),
        );
    if (pool.length <= active.length) continue;
    const items: StudyItem[] = [];
    for (const code of new Set(pool)) {
      const rows = preview.terms.flatMap(({ term }) =>
        index.candidates(code, term),
      );
      const row = rows[0];
      const hours = exactHours(row);
      if (
        tag &&
        (!row ||
          !hours ||
          rows.some(
            (r) =>
              !r.tags?.includes(tag) ||
              exactHours(r) !== hours ||
              individualConsent(r) ||
              specialExperience(r) ||
              restrictedToAnotherProgram(r, input.tree.program),
          ) ||
          (theme
            ? row.tags?.includes("CIV") ||
              !(
                hours === 3 ||
                (hours === 4 && row.tags?.some((t) => /^H[1-4]$/.test(t)))
              )
            : hours < (tag === "F5" ? 4 : 3))) &&
        !active.includes(code)
      )
        continue;
      const disabled =
        held.has(code) || (taken.has(code) && !active.includes(code))
          ? "used"
          : unresolved.has(code) || !row || !hours
            ? "unavailable"
            : /H$/.test(code) && !input.options.honors
              ? "restricted"
              : undefined;
      items.push({
        code,
        title: row?.title,
        hours,
        published: rows.some((r) =>
          preview.terms.some((t) => t.term === r.term),
        ),
        disabled,
      });
    }
    if (!items.some((i) => !i.disabled && !active.includes(i.code))) continue;
    const matched = new Set(
      preview.matched.filter((m) => within(m.path, path)).map((m) => m.code),
    );
    const earned = items.reduce(
      (sum, i) => sum + (matched.has(i.code) ? (i.hours ?? 0) : 0),
      0,
    );
    const hours = theme
      ? 4
      : limits?.credits
        ? Math.max(0, limits.credits - earned)
        : tag
          ? Math.min(3, amount(pick))
          : 0;
    const count = Math.max(
      1,
      Math.max(limits?.courses ?? 0, limits?.children ?? 0) - matched.size,
    );
    const choice: StudyPool = {
      path,
      title: group?.title ?? tag!,
      active,
      items,
      hours,
      count,
      theme,
      official: !!group,
      exactHours: !!limits?.exactCredits,
      exactCount: !!(limits?.exactCourses || limits?.exactChildren),
    };
    for (const p of picks) result.set(p.code, choice);
  }
  return result;
}

export function fitsPool(pool: StudyPool, items: StudyItem[]) {
  const hours = items.reduce((sum, i) => sum + (i.hours ?? 0), 0);
  if (
    !items.length ||
    items.some((i) => i.disabled) ||
    new Set(items.map((i) => i.code)).size !== items.length
  )
    return false;
  if (pool.theme)
    return items.length === 1
      ? hours === 4
      : items.length === 2 &&
          hours === 6 &&
          new Set(items.map((i) => i.code.split(" ")[0])).size === 2;
  return (
    (pool.exactHours ? hours === pool.hours : hours >= pool.hours) &&
    (pool.exactCount ? items.length === pool.count : items.length >= pool.count)
  );
}

// Shortcuts are computed from the same eligible pool as the manual picker.
// A bounded sample never limits search or manual selection of the full pool.
export function studyBundles(pool: StudyPool, query: string) {
  const items = pool.items.filter((i) => !i.disabled && i.hours);
  const matches = (i: StudyItem) =>
    (i.code + " " + (i.title ?? ""))
      .toLowerCase()
      .replaceAll(/\s/g, "")
      .includes(query);
  const bundles: StudyItem[][] = [];
  let branches = 0;
  function extend(selected: StudyItem[], start: number) {
    if (fitsPool(pool, selected)) {
      if (
        selected.length > 1 &&
        selected.some((i) => !pool.active.includes(i.code)) &&
        selected.some(matches) &&
        !selected.some((_, n) =>
          fitsPool(
            pool,
            selected.filter((_, i) => i !== n),
          ),
        )
      )
        bundles.push(selected);
      return;
    }
    if (
      selected.length >=
      (pool.theme
        ? 2
        : Math.min(8, Math.max(3, pool.active.length, pool.count)))
    )
      return;
    for (let i = start; i < items.length; i++) {
      if (++branches > 3000 || bundles.length >= 60) return;
      extend([...selected, items[i]], i + 1);
    }
  }
  items.sort((a, b) => Number(matches(b)) - Number(matches(a)));
  extend([], 0);
  return bundles;
}

export function updateEdits(
  edits: StudyEdit[],
  edit: StudyEdit,
  pool?: StudyPool,
) {
  const keep = edits.filter((e) =>
    edit.kind === "pool"
      ? e.kind === "pool"
        ? e.path !== edit.path
        : !pool?.active.includes(e.code) || edit.codes.includes(e.code)
      : e.kind === "pool" || edit.code !== e.code,
  );
  return [...keep, edit];
}

// A trial is atomic. Re-run the normal solver and verify the chosen courses
// actually landed, including when a narrow search fell back to another route.
export async function adjustStudy(
  input: StudyInput,
  edits: StudyEdit[],
  run: Parameters<typeof previewStudy>[1],
  original = input.plan,
  mode: "auto" | "later" = "auto",
  before?: StudyPlan,
) {
  if (!edits.length) return previewStudy(input, run, original, mode);
  const trial = { ...input, options: { ...input.options, adjustments: edits } };
  const job = await previewStudy(trial, run, original, mode);
  const { preview } = job;
  // A new GE gap can be hidden by extra elective hours. Preserve coverage
  // even when the total credit projection remains above the target.
  const incomplete = new Set(["missing", "partial"]);
  const covered = new Set(
    before?.degree
      ?.filter((row) => !incomplete.has(row.state))
      .map((row) => row.key),
  );
  if (
    preview.blockedByExisting ||
    preview.degree?.some(
      (row) => covered.has(row.key) && incomplete.has(row.state),
    ) ||
    preview.terms.some(
      (t) =>
        t.blocked ||
        t.load + (t.reservedHours ?? 0) > input.options.limit + 1e-6,
    ) ||
    (before &&
      (preview.gaps.length > before.gaps.length ||
        preview.gaps.some(
          (issue) =>
            !before.gaps.some(
              (previous) =>
                previous.kind === issue.kind &&
                previous.path === issue.path &&
                previous.title === issue.title,
            ),
        ) ||
        (preview.budget?.remaining ?? 0) > (before.budget?.remaining ?? 0)))
  )
    throw new StudyConflict(job.input, preview, edits);
  for (const e of edits) {
    if (e.kind === "draft") {
      if (job.move?.code !== e.code || job.move.to !== e.term)
        throw new StudyConflict(job.input, preview, edits);
    } else if (e.kind === "place") {
      if (
        !preview.picks.some(
          (p) =>
            p.code === e.code && p.term === e.term && p.campus === e.campus,
        )
      )
        throw new StudyConflict(job.input, preview, edits);
    } else {
      const picks = preview.picks.filter((p) => within(p.path, e.path));
      if (
        !e.codes.length ||
        new Set(e.codes).size !== e.codes.length ||
        picks.length !== e.codes.length ||
        !e.codes.every((code) => picks.some((p) => p.code === code)) ||
        preview.gaps.some((g) => within(g.path, e.path))
      )
        throw new StudyConflict(job.input, preview, edits);
    }
  }
  return job;
}
