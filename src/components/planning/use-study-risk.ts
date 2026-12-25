"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  pending?: Request | "auto";
  failed?: Request | "auto";
};
const fresh = (owner: StudyPlan): State => ({
  owner,
  automatic: [],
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
  const current = useMemo(
    () => (enabled && state.owner === preview ? state : fresh(preview)),
    [enabled, preview, state],
  );
  const cancel = useCallback((request?: Request) => {
    if (request && inflight.current !== request) return;
    running.current?.abort();
    running.current = null;
    setState((prev) => (prev.pending ? { ...prev, pending: undefined } : prev));
  }, []);
  const run = useCallback(
    async (request?: Request, retry = false) => {
      if (!enabled) return;
      const budget = request || retry ? 40000 : available;
      if (!budget) return;
      running.current?.abort();
      const owner = new AbortController();
      running.current = owner;
      inflight.current = request;
      setState((prev) => ({
        ...(prev.owner === preview && request ? prev : fresh(preview)),
        pending: request ?? "auto",
        failed: undefined,
      }));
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
          if (prev.owner !== preview) return prev;
          if (!request)
            return { ...fresh(preview), automatic: rows.slice(0, 3) };
          const probes = prev.probes.filter(
            (p) => p.result.course !== hit.course || p.result.term !== hit.term,
          );
          return {
            ...prev,
            pending: undefined,
            probes: [{ request, result: hit }, ...probes].slice(0, 5),
          };
        });
      } catch {
        if (!owner.signal.aborted && running.current === owner)
          setState((prev) =>
            prev.owner === preview
              ? { ...prev, pending: undefined, failed: request ?? "auto" }
              : prev,
          );
      } finally {
        if (running.current === owner) {
          running.current = null;
          inflight.current = undefined;
        }
      }
    },
    [input, preview, enabled, available],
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
    };
  }, [run, enabled, available, preview]);
  const rows = useMemo(() => {
    const manual = current.probes.map((p) => p.result);
    return [
      ...current.automatic.filter(
        (r) => !manual.some((m) => r.course === m.course && r.term === m.term),
      ),
      ...manual,
    ];
  }, [current.automatic, current.probes]);
  return { ...current, enabled, run, cancel, rows };
}
