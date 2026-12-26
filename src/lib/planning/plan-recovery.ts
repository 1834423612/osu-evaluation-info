import { z } from "zod";
import { planSchema, type Plan } from "./model.ts";
import { createScenario } from "./scenarios.ts";
import { studyStamp } from "./study-session.ts";

export const retentionMs = 7 * 24 * 60 * 60 * 1000;
export const recoveryLimit = 8;
const maxChars = 1_200_000;
type Owner = string | null;
const part = z.object({
  id: z.string().min(1).nullable(),
  index: z.int().min(-1).max(19),
  title: z.string().max(60),
  before: planSchema.refine(
    (p) =>
      !p.scenarios &&
      !p.schedule.calendars &&
      !p.schedule.officialCalendarPresentation,
  ),
  expected: z.string().max(80).nullable(),
});
const schema = z.object({
  id: z.string().min(1).max(100),
  at: z.int().nonnegative(),
  kind: z.enum(["plan", "transfer", "change"]),
  parts: z.array(part).min(1).max(21),
});
export type RecoveryItem = z.infer<typeof schema>;
/** Never put a sibling plan, calendar or future version of a plan in the bin. */
function primary(plan: Plan) {
  const board = { ...plan, schedule: { ...plan.schedule } };
  delete board.scenarios;
  delete board.schedule.calendars;
  delete board.schedule.officialCalendarPresentation;
  return board;
}
function board(plan: Plan, id: Owner) {
  return id === null
    ? primary(plan)
    : plan.scenarios?.find((s) => s.id === id)?.plan;
}
function removed(before: Plan, after: Plan) {
  const lost = (a: string[] | undefined, b: string[] | undefined) => {
    if (!a?.length) return false;
    const ids = new Set(b);
    return a.some((id) => !ids.has(id));
  };
  const keys = (rows?: { id: string }[]) => rows?.map((r) => r.id);
  const courses = (p: Plan) =>
    p.semesters.flatMap((s) => s.courses.map((c) => c.id ?? ""));
  const old = courses(before),
    next = courses(after);
  return (
    old.length > next.length ||
    lost(old, next) ||
    lost(keys(before.documents), keys(after.documents)) ||
    lost(keys(before.programs), keys(after.programs)) ||
    lost(keys(before.requirements), keys(after.requirements)) ||
    lost(keys(before.schedule.groups), keys(after.schedule.groups)) ||
    lost(before.schedule.terms, after.schedule.terms) ||
    lost(
      Object.keys(after.schedule.removedYears ?? {}),
      Object.keys(before.schedule.removedYears ?? {}),
    )
  );
}
export function recoveryRecord(
  before: Plan,
  after: Plan,
  transfer: boolean,
  id: string,
  at = Date.now(),
): RecoveryItem | null {
  const parts: RecoveryItem["parts"] = [];
  function collect(id: Owner, title: string, original: Plan, index: number) {
    const next = board(after, id);
    if (
      next &&
      (transfer
        ? JSON.stringify(original) === JSON.stringify(next)
        : !removed(original, next))
    )
      return;
    parts.push({
      id,
      title,
      index,
      before: original,
      expected: next ? studyStamp(next) : null,
    });
  }
  collect(null, "", primary(before), -1);
  before.scenarios?.forEach((s, i) => collect(s.id, s.title, s.plan, i));
  if (!parts.length) return null;
  return {
    id,
    at,
    kind: transfer
      ? "transfer"
      : parts.some((p) => !p.expected)
        ? "plan"
        : "change",
    parts,
  };
}
function validTime(item: RecoveryItem, now: number) {
  return now >= item.at && now - item.at < retentionMs;
}
// A quota failure may affect several consecutive changes. Keep the newest
// snapshot even for a single oversized workspace. Older snapshots share a
// fixed budget and expire independently, without touching the durable journal.
export function temporaryRecoveries(
  entries: RecoveryItem[],
  next?: RecoveryItem,
  now = Date.now(),
) {
  if (!next) {
    const live = entries.filter((entry) => validTime(entry, now));
    return live.length === entries.length ? entries : live;
  }
  const kept: RecoveryItem[] = [];
  let remaining = maxChars * 2;
  for (const item of [next, ...entries]) {
    if (!validTime(item, now) || kept.some((entry) => entry.id === item.id))
      continue;
    remaining -= JSON.stringify(item).length;
    if (kept.length && remaining < 0) break;
    kept.push(item);
    if (kept.length === recoveryLimit) break;
  }
  return kept;
}

export function canRestore(plan: Plan, item: RecoveryItem) {
  return item.parts.every(({ id, expected }) => {
    const current = board(plan, id);
    return current ? studyStamp(current) === expected : expected === null;
  });
}
export function restoreRecovery(
  plan: Plan,
  item: RecoveryItem,
  now = Date.now(),
  copy?: (title: string) => { id: string; title: string },
) {
  if (!validTime(item, now)) throw Error("recovery_expired");
  if (!copy && !canRestore(plan, item)) throw Error("recovery_stale");
  let result = plan;
  for (const { id, title, before, index } of item.parts) {
    if (copy) {
      const newPlan = copy(title);
      result = createScenario(result, newPlan.title, newPlan.id, before);
    } else if (id === null) {
      const { calendars, officialCalendarPresentation } = result.schedule;
      result = {
        ...before,
        schedule: {
          ...before.schedule,
          ...(calendars && { calendars }),
          ...(officialCalendarPresentation && { officialCalendarPresentation }),
        },
        ...(result.scenarios && { scenarios: result.scenarios }),
      };
    } else {
      const scenarios = [...(result.scenarios ?? [])];
      const position = scenarios.findIndex((s) => s.id === id);
      if (position < 0) scenarios.splice(index, 0, { id, title, plan: before });
      else scenarios[position] = { ...scenarios[position], plan: before };
      result = { ...result, scenarios };
    }
  }
  return planSchema.parse(result);
}

/** Local only. Mutate under the same account lock as a planning write. */
export function recoveryStore(
  account: Owner,
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">,
) {
  const key =
    "course-atlas:planning-recovery:v1:" +
    (account === null ? "guest" : "account:" + account);
  const port = () => storage ?? localStorage;
  function read(now = Date.now()) {
    const raw = port().getItem(key);
    if (!raw || raw.length > maxChars) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, recoveryLimit).flatMap((v) => {
      const item = schema.safeParse(v);
      return item.success && validTime(item.data, now) ? [item.data] : [];
    });
  }
  function write(entries: RecoveryItem[]) {
    if (!entries.length) {
      port().removeItem(key);
      return [];
    }
    const limited = entries.slice(0, recoveryLimit);
    while (limited.length) {
      const raw = JSON.stringify(limited);
      if (raw.length <= maxChars) {
        try {
          port().setItem(key, raw);
          return limited;
        } catch (error) {
          // Dropping an older entry can only help when storage is full.
          if (
            limited.length === 1 ||
            !(error instanceof DOMException) ||
            error.name !== "QuotaExceededError"
          )
            throw error;
        }
      }
      limited.pop();
    }
    throw Error("recovery_size");
  }
  return {
    key,
    read,
    prune(now = Date.now()) {
      const items = read(now);
      if (port().getItem(key) !== (items.length ? JSON.stringify(items) : null))
        write(items);
      return items;
    },
    add(item: RecoveryItem, now = Date.now()) {
      if (!validTime(item, now)) throw Error("recovery_expired");
      // Canonicalize property order now so a freshly shown toast and a
      // re-read from storage compare equal inside the commit lock.
      return write([
        schema.parse(item),
        ...read(now).filter((x) => x.id !== item.id),
      ]);
    },
    remove(id: string, now = Date.now()) {
      return write(read(now).filter((x) => x.id !== id));
    },
  };
}
