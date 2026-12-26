"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { StudyEvent } from "@/lib/planning/study-counterfactual";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import type { StudyRisk } from "@/lib/planning/study-risk";
import { runStudyRisk } from "./study-worker-client";

type Request = { event: StudyEvent; extend?: boolean };
type Probe = { request: Request; result: StudyRisk };
type State = {
  owner: StudyPlan;
  automatic: StudyRisk[];
  probes: Probe[];
};
type Activity = {
  pending?: Request | "auto";
  failed?: Request | "auto";
};
const idle: Activity = {};
const noSubscription = () => () => {};
function riskActivity(owner: StudyPlan, enabled: boolean) {
  let snapshot = idle;
  const listeners = new Set<() => void>();
  return {
    owner,
    enabled,
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(next: Activity) {
      if (snapshot === next) return;
      snapshot = next;
      for (const listener of listeners) listener();
    },
  };
}

// Only the affected row needs to render when a probe starts or is cancelled.
// Automatic checks share their status with the summary and review panel.
export function useRiskActivity(
  tools: RiskTools | undefined,
  scope: "automatic" | "summary" | { code: string; term: string },
) {
  const activity = tools?.activity;
  return useSyncExternalStore(
    activity?.subscribe ?? noSubscription,
    () => {
      const state = activity?.read() ?? idle;
      const request = state.pending ?? state.failed;
      if (!request) return idle;
      if (request === "auto") return typeof scope === "string" ? state : idle;
      if (typeof scope === "string")
        return scope === "summary" && !tools?.automatic.length ? state : idle;
      const { code, term } = request.event;
      return code === scope.code && term === scope.term ? state : idle;
    },
    () => idle,
  );
}

const fresh = (owner: StudyPlan): State => ({
  owner,
  automatic: owner.risks?.slice(0, 3) ?? [],
  probes: [],
});
export type RiskTools = ReturnType<typeof useStudyRisk>;

// Keep observations separate from the plan, approvals and editing history.
// Comparing the owner object also invalidates a retry of an identical solve.
export function useStudyRisk(
  input: StudyInput,
  preview: StudyPlan,
  active: boolean,
  remainingMs = 1500,
) {
  const [state, setState] = useState(() => fresh(preview));
  const inflight = useRef<Request | undefined>(undefined);
  const running = useRef<AbortController | null>(null);
  const enabled =
    !active &&
    !preview.blockedByExisting &&
    preview.terms.length > 0 &&
    (!!preview.picks.length || !!preview.reservations?.length);
  const available = Number.isFinite(remainingMs)
    ? Math.max(0, Math.min(1500, remainingMs))
    : 0;
  const activity = useMemo(
    () => riskActivity(preview, enabled),
    [preview, enabled],
  );
  const current = useMemo(
    () =>
      activity.enabled && state.owner === activity.owner
        ? state
        : fresh(activity.owner),
    [activity, state],
  );
  const cancel = useCallback(
    (request?: Request) => {
      if (request && inflight.current !== request) return;
      running.current?.abort();
      running.current = null;
      inflight.current = undefined;
      activity.publish(idle);
    },
    [activity],
  );
  const run = useCallback(
    async (request?: Request, retry = false) => {
      if (!enabled) return;
      const budget = request || retry ? 40000 : available;
      if (!budget) return;
      running.current?.abort();
      const owner = new AbortController();
      running.current = owner;
      inflight.current = request;
      if (!request) setState(fresh(preview));
      activity.publish({ pending: request ?? "auto" });
      let outcome = idle;
      try {
        // A forced placement addresses the destination. The result and this
        // UI still belong to the selected occurrence in the source term.
        const wire =
          request?.event.kind === "forceTerm" && request.event.to
            ? {
                ...request,
                event: { ...request.event, term: request.event.to },
              }
            : request;
        const rows = await runStudyRisk(
          input,
          preview,
          owner.signal,
          budget,
          wire,
        );
        if (owner.signal.aborted || running.current !== owner) return;
        const hit = rows[0];
        if (
          request &&
          (!hit ||
            hit.event !== request.event.kind ||
            hit.course !== request.event.code ||
            hit.term !== request.event.term)
        )
          throw Error("invalid");
        setState((prev) => {
          if (!request)
            return { ...fresh(preview), automatic: rows.slice(0, 3) };
          const base = prev.owner === preview ? prev : fresh(preview);
          const probes = base.probes.filter(
            (p) => p.result.course !== hit.course || p.result.term !== hit.term,
          );
          return {
            ...base,
            probes: [{ request, result: hit }, ...probes].slice(0, 5),
          };
        });
      } catch {
        if (!owner.signal.aborted && running.current === owner)
          outcome = { failed: request ?? "auto" };
      } finally {
        if (running.current === owner) {
          running.current = null;
          inflight.current = undefined;
          activity.publish(outcome);
        }
      }
    },
    [input, preview, enabled, available, activity],
  );
  useEffect(() => {
    // Defer until the initial schedule has rendered. Strict-mode cleanup can
    // abort the timer before a throw-away worker receives any input.
    const timer = window.setTimeout(() => {
      if (enabled && available) void run();
      else setState(fresh(preview));
    }, 0);
    return () => {
      window.clearTimeout(timer);
      running.current?.abort();
      running.current = null;
      inflight.current = undefined;
      activity.publish(idle);
    };
  }, [activity, run, enabled, available, preview]);
  const rows = useMemo(() => {
    const manual = current.probes.map((p) => p.result);
    return [
      ...current.automatic.filter(
        (r) => !manual.some((m) => r.course === m.course && r.term === m.term),
      ),
      ...manual,
    ];
  }, [current.automatic, current.probes]);
  return { ...current, enabled, run, cancel, rows, activity };
}
