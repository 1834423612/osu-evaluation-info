"use client";
import { useEffect, useRef, useState } from "react";
import { emptyPlan, type Plan } from "@/lib/planning/model";
import {
  PLANNING_EVENT,
  affectsPlanningStorage,
  planningState,
  planningScope,
  savePlanningLocal,
  updatePlanningLocal,
} from "@/lib/planning/client-sync";
import {
  confirmTransfer,
  type TransferPreview,
} from "@/lib/planning/plan-transfer";
import { reconcilePlans } from "@/lib/planning/reconcile";
import { usePlanRecovery } from "./use-plan-recovery";

/** Keep a local editing base so incoming sync never overwrites a newer draft. */
export function usePlanningWorkspace(account: string | null) {
  const [plan, renderPlan] = useState<Plan>(emptyPlan);
  const [loadedAccount, setLoadedAccount] = useState<string | null | undefined>(
    undefined,
  );
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState("");
  const [storageError, setStorageError] = useState(false);
  const editor = useRef({
    plan: emptyPlan() as Plan | null,
    base: null as Plan | null,
    loaded: false,
    active: false,
    writing: false,
  });
  const flush = useRef<() => Promise<boolean>>(async () => false);
  const recovery = usePlanRecovery(account, plan, commit);
  const { record } = recovery;
  const transferred = useRef<string | null>(null);
  useEffect(() => {
    const draft = {
      plan: emptyPlan() as Plan | null,
      base: null as Plan | null,
      loaded: false,
      active: true,
      writing: false,
    };
    editor.current = draft;
    let pending: Promise<boolean> | null = null;
    const publish = () => {
      if (!draft.active) return;
      renderPlan(draft.plan ?? emptyPlan());
      setSaved(JSON.stringify(draft.base ?? emptyPlan()));
    };
    const write = async () => {
      if (!draft.loaded) return false;
      draft.writing = true;
      try {
        while (JSON.stringify(draft.plan) !== JSON.stringify(draft.base)) {
          const sent = draft.plan;
          const value = await savePlanningLocal(
            account,
            draft.base,
            sent,
            record,
          );
          draft.plan = reconcilePlans(sent, draft.plan, value);
          draft.base = value;
          publish();
        }
        if (draft.active) setStorageError(false);
        return true;
      } catch {
        if (draft.active) setStorageError(true);
        return false;
      } finally {
        draft.writing = false;
      }
    };
    flush.current = () => {
      if (pending) return pending;
      pending = write().finally(() => {
        pending = null;
      });
      return pending;
    };
    const receive = () => {
      try {
        const value = planningState(account).plan;
        // Synced-at timestamps and template bookkeeping do not change a draft.
        if (
          draft.loaded &&
          JSON.stringify(value) === JSON.stringify(draft.base)
        )
          return;
        // A committed snapshot is already validated. Reconcile only real
        // unsaved edits: normalizing untouched groups would invalidate undo.
        draft.plan =
          draft.loaded &&
          JSON.stringify(draft.plan) !== JSON.stringify(draft.base)
            ? reconcilePlans(draft.base, draft.plan, value)
            : value;
        draft.base = value;
        draft.loaded = true;
        publish();
        if (draft.active) {
          setReady(true);
          setLoadedAccount(account);
          setStorageError(false);
        }
      } catch {
        if (draft.active) {
          setReady(true);
          setLoadedAccount(account);
          setStorageError(true);
        }
      }
    };
    // Saving already rebases the current draft against the committed result.
    const external = () => {
      if (!draft.writing) receive();
    };
    const storage = (event: StorageEvent) => {
      if (affectsPlanningStorage(account, event)) external();
    };
    queueMicrotask(receive);
    window.addEventListener(PLANNING_EVENT, external);
    window.addEventListener("storage", storage);
    const retry = () => void flush.current();
    window.addEventListener("online", retry);
    return () => {
      draft.active = false;
      window.removeEventListener(PLANNING_EVENT, external);
      window.removeEventListener("storage", storage);
      window.removeEventListener("online", retry);
      void flush.current();
    };
  }, [account, record]);
  function setPlan(value: Plan | ((previous: Plan) => Plan)) {
    const draft = editor.current;
    if (!draft.loaded) return;
    draft.plan =
      typeof value === "function" ? value(draft.plan ?? emptyPlan()) : value;
    renderPlan(draft.plan);
    void flush.current();
  }
  // Do not stage a replacement as a normal optimistic edit. It is safe to
  // display only after the preview still matches under the shared write lock.
  async function commit(
    edit: (current: Plan | null) => Plan,
    onCommit: (before: Plan | null, after: Plan | null) => void,
  ) {
    const draft = editor.current;
    if (!draft.active || !draft.loaded || !(await flush.current()))
      throw Error("transfer_storage");
    try {
      await updatePlanningLocal(
        account,
        (current) => {
          if (
            !draft.active ||
            draft.writing ||
            planningScope() !== account ||
            JSON.stringify(draft.plan) !== JSON.stringify(current)
          )
            throw Error("transfer_stale");
          if (account && planningState(account).conflict)
            throw Error("transfer_conflict");
          return edit(current);
        },
        onCommit,
      );
    } catch (error) {
      if (draft.active) window.dispatchEvent(new Event(PLANNING_EVENT));
      throw error;
    }
  }
  async function transfer(preview: TransferPreview, undo = false) {
    await commit(
      (current) => confirmTransfer(preview, current, undo),
      (before, after) => {
        if (undo) {
          if (transferred.current) recovery.consume(transferred.current);
          transferred.current = null;
        } else transferred.current = record(before, after, true);
      },
    );
  }
  return {
    recovery,
    plan: loadedAccount === account ? plan : emptyPlan(),
    setPlan,
    ready: loadedAccount === account && ready,
    saved,
    storageError,
    transfer,
    persist: () => flush.current(),
  };
}
