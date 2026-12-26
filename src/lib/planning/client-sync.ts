import { publicationFetch } from "../user-data/publication-fetch.ts";
import {
  emptyPlan,
  loadPlan,
  planFormatHeaders,
  planSchema,
  PLAN_STORAGE_KEY,
  type Plan,
} from "./model.ts";
import { reconcilePlans } from "./reconcile.ts";
import { genericRequirementTemplates } from "./generic-template.ts";
import { withSavedMutation } from "../saved/mutations.ts";
import { assertAuthenticatedAccount } from "../saved/scope.ts";
import { readSyncState } from "../sync/database.ts";
import { syncFeatures, type SyncFeatures } from "../sync/features.ts";
import {
  projectSyncPlan,
  planConflicts,
  planDomainFeatures,
  domainConflictDifferences,
} from "./sync-selection.ts";
export const PLANNING_EVENT = "course-atlas:planning-change";
export const PLANNING_SCOPE_EVENT = "course-atlas:planning-scope";
let scope: string | null = null;
export const PLANNING_SYNC_REQUEST = "course-atlas:planning-sync-request";
export const planningScope = () => scope;
export function setPlanningScope(account: string | null) {
  if (scope === account) return;
  scope = account;
  window.dispatchEvent(new Event(PLANNING_SCOPE_EVENT));
}
export function subscribePlanningScope(callback: () => void) {
  window.addEventListener(PLANNING_SCOPE_EVENT, callback);
  return () => window.removeEventListener(PLANNING_SCOPE_EVENT, callback);
}
export type PlanningState = {
  plan: Plan | null;
  base: Plan | null;
  /** Latest full server payload; base advances only for enabled domains. */
  cloud?: Plan | null;
  version: number;
  templateDigest?: string;
  templateStatus?: "saved" | "account-required" | "retry";
  templateAttempt?: number;
  syncedAt?: string;
  problem?: "unavailable" | "conflict";
  conflict?: { remote: Plan | null; version: number; paths: string[] };
};
function key(account: string) {
  return PLAN_STORAGE_KEY + ":account:" + account;
}
export function affectsPlanningStorage(
  account: string | null,
  event: StorageEvent,
) {
  return (
    (event.storageArea === null || event.storageArea === localStorage) &&
    (event.key === null ||
      event.key === (account ? key(account) : PLAN_STORAGE_KEY) ||
      (!!account &&
        event.key === PLAN_STORAGE_KEY &&
        !localStorage.getItem(key(account))))
  );
}
export function planningState(account: string | null): PlanningState {
  if (!account) return { plan: loadPlan(localStorage), base: null, version: 0 };
  const raw = localStorage.getItem(key(account));
  if (!raw) return { plan: loadPlan(localStorage), base: null, version: 0 };
  const value = JSON.parse(raw);
  return {
    ...value,
    plan: value.plan ? planSchema.parse(value.plan) : null,
    base: value.base ? planSchema.parse(value.base) : null,
    ...(value.cloud ? { cloud: planSchema.parse(value.cloud) } : {}),
    ...(value.conflict?.remote
      ? {
          conflict: {
            ...value.conflict,
            remote: planSchema.parse(value.conflict.remote),
          },
        }
      : {}),
    version: Number(value.version) || 0,
  };
}
function commit(account: string | null, state: PlanningState) {
  if (account) localStorage.setItem(key(account), JSON.stringify(state));
  else if (state.plan)
    localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(state.plan));
  else localStorage.removeItem(PLAN_STORAGE_KEY);
}
function notify() {
  window.dispatchEvent(new Event(PLANNING_EVENT));
}
export function requestPlanningSync() {
  window.dispatchEvent(new Event(PLANNING_SYNC_REQUEST));
}
export async function savePlanningLocal(
  account: string | null,
  base: Plan | null,
  plan: Plan | null,
  onCommit?: (before: Plan | null, after: Plan | null) => void,
) {
  return updatePlanningLocal(
    account,
    (current) => reconcilePlans(base, plan, current),
    onCommit,
  );
}

// Append a draft only after acquiring the same lock as backup and sync writes.
export async function updatePlanningLocal(
  account: string | null,
  update: (current: Plan | null) => Plan | null,
  onCommit?: (before: Plan | null, after: Plan | null) => void,
) {
  const result = await withSavedMutation(() => {
    if (account) assertAuthenticatedAccount(account);
    const current = planningState(account);
    const next = { ...current, plan: update(current.plan) };
    commit(account, next);
    // The optional local recovery journal uses this same synchronous lock.
    // A journal failure must never report a committed plan as unsaved.
    try {
      onCommit?.(current.plan, next.plan);
    } catch {
      /* Already committed. */
    }
    return next.plan;
  });
  notify();
  requestPlanningSync();
  return result;
}
function genericPlan(plan: Plan) {
  const result = emptyPlan();
  result.documents.push({
    id: "template",
    source: "expanded-audit",
    auditMode: "unknown",
    pdfOrigin: "export",
    catalogTerm: null,
  });
  for (const [index, template] of genericRequirementTemplates(plan).entries()) {
    const documentId = "template",
      programId = `program-${index}`;
    result.programs.push({
      id: programId,
      documentId,
      code: template.programCode,
      title: template.title,
      appliedVersion: template.appliedVersion,
      catalogTerm: template.catalogTerm,
      declaration: "unknown",
      remainingCredits: null,
    });
    result.requirements.push(
      ...template.requirements.map((r) => ({
        ...r,
        id: `${programId}-${r.id}`,
        parentId: r.parentId ? `${programId}-${r.parentId}` : null,
        documentId,
        programId,
        page: null,
      })),
    );
  }
  return planSchema.parse(result);
}
type PlanDomain = "planning" | "calendars";
const inFlight = new Map<
  string,
  { domain?: PlanDomain; work: Promise<void> }
>();
export function syncPlanning(
  account: string,
  domain?: PlanDomain,
): Promise<void> {
  const current = inFlight.get(account);
  if (current) {
    if (current.domain === domain) return current.work;
    return current.work
      .catch(() => {})
      .then(() => syncPlanning(account, domain));
  }
  const work = runPlanningSync(account, domain).finally(() => {
    if (inFlight.get(account)?.work === work) inFlight.delete(account);
  });
  inFlight.set(account, { domain, work });
  return work;
}
async function runPlanningSync(account: string, domain?: PlanDomain) {
  assertAuthenticatedAccount(account);
  const preferences = await readSyncState(account),
    enabledFeatures = syncFeatures(preferences);
  if (
    !preferences.enabled ||
    (domain && !enabledFeatures[domain]) ||
    (!enabledFeatures.planning && !enabledFeatures.calendars)
  )
    return;
  try {
    await synchronizePlanning(
      account,
      domain ? planDomainFeatures(domain) : enabledFeatures,
      enabledFeatures,
    );
  } catch (error) {
    await withSavedMutation(() => {
      assertAuthenticatedAccount(account);
      const local = planningState(account);
      commit(account, {
        ...local,
        problem: local.conflict ? "conflict" : "unavailable",
      });
    });
    notify();
    throw error;
  }
}
function pendingPlanConflict(
  state: PlanningState,
  remote: Plan | null,
  version: number,
  features: SyncFeatures,
) {
  const paths = planConflicts(
    state.base,
    projectSyncPlan(state.plan, state.base, features),
    projectSyncPlan(remote, state.base, features),
  );
  return paths.length
    ? { remote, version, paths: [...new Set(paths)] }
    : undefined;
}
// A private sync never needs an external observation. Only a deliberate
// rollback response from the server allows one publication attempt.
export async function uploadPlanningBackup(
  account: string,
  version: number,
  plan: Plan | null,
  stillEnabled: () => Promise<boolean>,
) {
  const url = "/api/planning/backup";
  const headers = {
    "Content-Type": "application/json",
    ...planFormatHeaders,
    "X-Waho-Account": account,
  };
  const init = {
    method: "PUT",
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ accountId: account, version, plan: plan }),
  };
  const result = await fetch(url, {
    ...init,
    redirect: "error",
    headers: { ...headers, "X-Waho-Calendar-Check": "1" },
  });
  if (
    result.status !== 428 ||
    (await result.clone().json()).error !== "calendar_publication_required"
  )
    return result;
  if (!(await stillEnabled())) return;
  return publicationFetch(url, {
    ...init,
    headers: { ...headers, "X-Waho-Calendar-Update": "1" },
  });
}

async function synchronizePlanning(
  account: string,
  features: SyncFeatures,
  enabledFeatures: SyncFeatures,
) {
  assertAuthenticatedAccount(account);
  const response = await fetch("/api/planning/backup", {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error("Planning sync unavailable");
  const remote = await response.json();
  if (remote.accountId !== account) throw Error("account_changed");
  assertAuthenticatedAccount(account);
  const latestPreferences = await readSyncState(account);
  if (
    !latestPreferences.enabled ||
    JSON.stringify(syncFeatures(latestPreferences)) !==
      JSON.stringify(enabledFeatures)
  )
    return;
  const remotePlan = remote.plan ? planSchema.parse(remote.plan) : null;
  let blocked = false;
  let prepared: PlanningState;
  prepared = await withSavedMutation(() => {
    assertAuthenticatedAccount(account);
    const local = planningState(account);
    // A faster tab may already have committed a newer server generation.
    if (remote.version < local.version) {
      blocked = true;
      return local;
    }
    const transfer = projectSyncPlan(local.plan, local.base, features);
    const received = projectSyncPlan(remotePlan, local.base, features);
    const paths = planConflicts(local.base, transfer, received);
    if (paths.length) {
      blocked = true;
      const next: PlanningState = {
        ...local,
        problem: "conflict",
        conflict: pendingPlanConflict(
          local,
          remotePlan,
          remote.version,
          enabledFeatures,
        ),
      };
      commit(account, next);
      return next;
    }
    const merged = reconcilePlans(local.base, transfer, received);
    const next: PlanningState = {
      ...local,
      plan: projectSyncPlan(merged, local.plan, features),
      base: received,
      cloud: remotePlan,
      version: remote.version,
      problem: undefined,
      conflict: undefined,
      syncedAt: new Date().toISOString(),
    };
    next.conflict = pendingPlanConflict(
      next,
      remotePlan,
      remote.version,
      enabledFeatures,
    );
    if (next.conflict) next.problem = "conflict";
    commit(account, next);
    return next;
  });
  notify();
  if (blocked) return;
  const sent = projectSyncPlan(prepared.plan, prepared.cloud ?? null, features);
  if (JSON.stringify(sent) !== JSON.stringify(prepared.cloud ?? null)) {
    const latestPreferences = await readSyncState(account);
    if (
      !latestPreferences.enabled ||
      JSON.stringify(syncFeatures(latestPreferences)) !==
        JSON.stringify(enabledFeatures)
    )
      return;
    const put = await uploadPlanningBackup(
      account,
      prepared.version,
      sent,
      async () => {
        assertAuthenticatedAccount(account);
        const prefs = await readSyncState(account);
        return (
          prefs.enabled &&
          JSON.stringify(syncFeatures(prefs)) ===
            JSON.stringify(enabledFeatures)
        );
      },
    );
    if (!put) return;
    if (!put.ok)
      throw Error(
        put.status === 409 ? "planning_conflict" : "Planning sync unavailable",
      );
    const saved = await put.json();
    if (saved.accountId !== account) throw Error("account_changed");
    prepared = await withSavedMutation(() => {
      assertAuthenticatedAccount(account);
      const current = planningState(account);
      if (saved.version < current.version) return current;
      const savedPlan = saved.plan ? planSchema.parse(saved.plan) : null;
      const next = {
        ...current,
        plan: projectSyncPlan(
          reconcilePlans(
            sent,
            projectSyncPlan(current.plan, sent, features),
            savedPlan,
          ),
          current.plan,
          features,
        ),
        base: projectSyncPlan(savedPlan, current.base, features),
        cloud: savedPlan,
        version: saved.version,
        syncedAt: new Date().toISOString(),
      };
      next.conflict = pendingPlanConflict(
        next,
        savedPlan,
        saved.version,
        enabledFeatures,
      );
      next.problem = next.conflict ? "conflict" : undefined;
      commit(account, next);
      return next;
    });
    notify();
  }
  if (!features.planning || !prepared.plan?.requirements.length) return;
  const templatePlan = genericPlan(prepared.plan);
  if (!templatePlan.requirements.length) return;
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(templatePlan)),
  );
  const digest = Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (
    digest === prepared.templateDigest ||
    Date.now() - (prepared.templateAttempt ?? 0) < 300000
  )
    return;
  assertAuthenticatedAccount(account);
  const submitted = await publicationFetch("/api/planning/templates", {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accountId: account, plan: templatePlan }),
  });
  await withSavedMutation(() => {
    assertAuthenticatedAccount(account);
    const current = planningState(account);
    commit(account, {
      ...current,
      templateAttempt: Date.now(),
      templateDigest: submitted.ok ? digest : current.templateDigest,
      templateStatus: submitted.ok
        ? "saved"
        : submitted.status === 403
          ? "account-required"
          : "retry",
    });
  });
  notify();
}
export async function resolvePlanningConflict(
  account: string,
  domain: PlanDomain,
  choice: "local" | "cloud",
  expected: {
    version: number;
    differences: ReturnType<typeof domainConflictDifferences>;
  },
) {
  const preferences = await readSyncState(account);
  if (!preferences.enabled || !syncFeatures(preferences)[domain])
    throw Error("sync_paused");
  await withSavedMutation(() => {
    assertAuthenticatedAccount(account);
    const local = planningState(account);
    const conflict = local.conflict;
    if (
      !conflict ||
      conflict.version !== expected.version ||
      JSON.stringify(
        domainConflictDifferences(
          local.base,
          local.plan,
          conflict.remote,
          domain,
        ),
      ) !== JSON.stringify(expected.differences)
    )
      throw Error("conflict_changed");
    const mask = planDomainFeatures(domain);
    const device = projectSyncPlan(local.plan, local.base, mask);
    const remote = projectSyncPlan(conflict.remote, local.base, mask);
    const merged =
      choice === "local"
        ? reconcilePlans(local.base, device, remote)
        : reconcilePlans(local.base, remote, device);
    const next: PlanningState = {
      ...local,
      plan: projectSyncPlan(merged, local.plan, mask),
      base: remote,
      cloud: conflict.remote,
      version: conflict.version,
    };
    next.conflict = pendingPlanConflict(
      next,
      conflict.remote,
      conflict.version,
      syncFeatures(preferences),
    );
    next.problem = next.conflict ? "conflict" : undefined;
    commit(account, next);
  });
  notify();
  await syncPlanning(account, domain);
}
