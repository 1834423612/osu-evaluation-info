import { browserStorage } from "../preferences/browser-storage.ts";
import { programRole } from "./audit-groups.ts";
import type { Plan } from "./model.ts";
import type { RefProgram } from "./reference-model.ts";
import { studyStamp } from "./study-session.ts";
import { suggestedVersion } from "./study-settings.ts";

type Store = Pick<Storage, "getItem" | "setItem">;
const key = (scope: string, kind: string) =>
  "course-atlas:program-view:v1:" + studyStamp(scope) + ":" + kind;

export function readProgressId(scope: string, plan: Plan, store?: Store) {
  try {
    const selected = (store ?? browserStorage()).getItem(
      key(scope, "progress"),
    );
    return selected
      ? plan.programs.find((p) => studyStamp(p.id) === selected)?.id
      : undefined;
  } catch {
    return undefined;
  }
}

export function rememberProgressId(scope: string, id: string, store?: Store) {
  try {
    (store ?? browserStorage()).setItem(key(scope, "progress"), studyStamp(id));
  } catch {
    /* Read-only storage still permits an in-memory choice. */
  }
}

export type DirectoryVersion = [id: number, version: number];
export function directoryVersions(
  scope: string,
  store?: Store,
): DirectoryVersion[] {
  try {
    const raw = (store ?? browserStorage()).getItem(key(scope, "directory"));
    if (!raw || raw.length > 4096) return [];
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value
          .filter(
            (entry): entry is DirectoryVersion =>
              Array.isArray(entry) &&
              entry.length === 2 &&
              entry.every((id) => Number.isSafeInteger(id) && id > 0),
          )
          .slice(0, 48)
      : [];
  } catch {
    return [];
  }
}
export function rememberDirectoryVersion(
  scope: string,
  id: number,
  version: number,
  store?: Store,
) {
  const selected: DirectoryVersion = [id, version];
  const next = [
    selected,
    ...directoryVersions(scope, store).filter(([key]) => key !== id),
  ].slice(0, 48);
  try {
    (store ?? browserStorage()).setItem(
      key(scope, "directory"),
      JSON.stringify(next),
    );
  } catch {
    /* Do not make opening a program depend on storage. */
  }
  return next;
}

export function versionForDirectory(
  p: RefProgram,
  plan: Plan,
  versions: DirectoryVersion[],
  balance: boolean,
) {
  const last = versions.find(([id]) => id === p.id)?.[1];
  const previous = p.versions.find((v) => v.id === last);
  if (previous && (!balance || previous.treeId)) return previous;
  return suggestedVersion(p, plan.programs);
}

export type ProgramPin = "declared" | "intended" | "added";
const priority = { declared: 3, added: 2, intended: 1 };
// Display associations only. Never attach audit rules by title or infer
// enrollment from a public reference, a pre-major or a matching prefix.
export function programPins(programs: RefProgram[], plan: Plan) {
  const ids = new Set(programs.map((p) => p.id));
  const codes = new Map<string, number | null>();
  for (const p of programs)
    if (p.code) codes.set(p.code, codes.has(p.code) ? null : p.id);
  const pins = new Map<number, ProgramPin>();
  for (const row of plan.programs) {
    if (plan.hiddenPrograms?.includes(row.code ?? "")) continue;
    const id =
      row.reference?.programId ?? (row.code ? codes.get(row.code) : null);
    if (!id || !ids.has(id)) continue;
    const role = programRole(plan, row);
    if (role === "supplement") continue;
    const pin = role === "declared" || role === "intended" ? role : "added";
    const current = pins.get(id);
    if (!current || priority[pin] > priority[current]) pins.set(id, pin);
  }
  return pins;
}
export function pinRank(pin: ProgramPin | undefined) {
  return pin ? priority[pin] : 0;
}
