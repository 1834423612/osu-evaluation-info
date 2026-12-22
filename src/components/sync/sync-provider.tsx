"use client";
import { useEffect } from "react";
import { refreshTelemetryContext } from "@/lib/telemetry/client";
import { authClient } from "@/lib/auth/client";
import { setSavedScope, setAuthenticatedAccount } from "@/lib/saved/scope";
import {
  SYNC_EVENT,
  readSyncState,
  syncCycle,
  enableSync,
  previewMerge,
} from "@/lib/sync/client";
import {
  PLANNING_SYNC_REQUEST,
  setPlanningScope,
  syncPlanning,
} from "@/lib/planning/client-sync";
import { debugFlag } from "@/lib/debug/flags";
import { pullDevelopmentAccount } from "@/lib/development/client";
import { sameSyncContent } from "@/lib/sync/protocol";
import { syncFeatures } from "@/lib/sync/features";
export function SyncProvider() {
  const { data: session, isPending } = authClient.useSession();
  const accountId = session?.user.emailVerified ? session.user.id : null;
  useEffect(() => {
    if (isPending) return;
    setAuthenticatedAccount(accountId);
    void refreshTelemetryContext(accountId);
    let stopped = false,
      running = false,
      retryAfter = 0,
      failures = 0,
      timer: ReturnType<typeof setTimeout> | undefined;
    setSavedScope(null);
    setPlanningScope(accountId);
    async function tick() {
      if (stopped || running || !accountId || debugFlag("factory")) return;
      if (Date.now() < retryAfter) {
        schedule();
        return;
      }
      running = true;
      try {
        let state = await readSyncState(accountId);
        if (!state.initialized) {
          const preview = await previewMerge(accountId);
          if (stopped) return;
          await enableSync(accountId, preview, "initialize");
          state = await readSyncState(accountId);
        }
        if (stopped) return;
        if (state.initialized) setSavedScope(accountId);
        if (state.enabled) {
          const results = await Promise.allSettled([
            syncCycle(accountId),
            syncPlanning(accountId),
          ]);
          const failure = results.find(
            (result) => result.status === "rejected",
          );
          if (failure?.status === "rejected") throw failure.reason;
          if (
            !stopped &&
            Object.values(syncFeatures(state)).every(Boolean) &&
            (await pullDevelopmentAccount(accountId).catch(() => false))
          ) {
            if (stopped) return;
            await Promise.allSettled([
              syncCycle(accountId),
              syncPlanning(accountId),
            ]);
          }
          failures = 0;
          retryAfter = 0;
        } else if (
          state.initialized &&
          !state.needsReview &&
          state.conflicts.some(
            (c) =>
              c.local?.kind === "syllabus" &&
              sameSyncContent(c.local, c.remote.item),
          )
        ) {
          // Clear legacy check-only prompts locally even while uploads are paused.
          await syncCycle(accountId);
        }
      } catch {
        failures++;
        retryAfter =
          Date.now() + Math.min(60000, 2000 * 2 ** Math.min(failures, 5));
      } finally {
        running = false;
      }
    }
    function schedule() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(
        () => void tick(),
        Math.max(750, retryAfter - Date.now()),
      );
    }
    function pending() {
      if (accountId)
        void readSyncState(accountId)
          .then((s) => {
            if (
              !stopped &&
              navigator.onLine &&
              s.enabled &&
              syncFeatures(s).favorites &&
              s.outbox.length
            )
              schedule();
          })
          .catch(() => {});
    }
    void tick();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void tick();
    }, 30000);
    window.addEventListener("course-atlas:preferences", schedule);
    // Each tab schedules its own local writes. Storage events also include
    // sync acknowledgements. Scheduling those bounces requests between tabs.
    const resume = () => {
      if (document.visibilityState === "visible") schedule();
    };
    window.addEventListener(SYNC_EVENT, pending);
    window.addEventListener(PLANNING_SYNC_REQUEST, schedule);
    window.addEventListener("online", schedule);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("course-atlas:preferences", schedule);
      window.removeEventListener(SYNC_EVENT, pending);
      window.removeEventListener(PLANNING_SYNC_REQUEST, schedule);
      window.removeEventListener("online", schedule);
      document.removeEventListener("visibilitychange", resume);
      setSavedScope(null);
      setAuthenticatedAccount(null);
      setPlanningScope(null);
    };
  }, [accountId, isPending]);
  return null;
}
