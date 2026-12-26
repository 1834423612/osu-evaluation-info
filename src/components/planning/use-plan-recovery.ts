"use client";
import { useCallback, useEffect, useState, useRef, useMemo } from "react";
import { withSavedMutation } from "@/lib/saved/mutations";
import { browserUuid } from "@/lib/uuid";
import { deletePlan } from "@/lib/planning/plan-transfer";
import { planningScope } from "@/lib/planning/client-sync";
import {
  canRestore,
  recoveryStore,
  recoveryRecord,
  restoreRecovery,
  temporaryRecoveries,
  type RecoveryItem,
} from "@/lib/planning/plan-recovery";
import type { Plan } from "@/lib/planning/model";

type Commit = (
  edit: (current: Plan | null) => Plan,
  onCommit: (before: Plan | null, after: Plan | null) => void,
) => Promise<void>;
export type PlanRecovery = ReturnType<typeof usePlanRecovery>;
export function usePlanRecovery(
  account: string | null,
  plan: Plan,
  commit: Commit,
) {
  const store = useMemo(() => recoveryStore(account), [account]);
  const [entries, setEntries] = useState<RecoveryItem[]>([]);
  const [temporary, setTemporary] = useState<RecoveryItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  useEffect(() => {
    let active = true;
    function refresh() {
      void withSavedMutation(() => {
        if (!active || planningScope() !== account) return;
        const now = Date.now();
        setTemporary((items) => temporaryRecoveries(items, undefined, now));
        const latest = store.prune();
        setEntries((old) =>
          old.length === latest.length &&
          old.every((item, i) => latest[i].id === item.id)
            ? old
            : latest,
        );
      }).catch(() => {
        if (active) setError(true);
      });
    }
    const sync = (e: StorageEvent) => {
      if (e.key === store.key || e.key === null) refresh();
    };
    refresh();
    window.addEventListener("storage", sync);
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      active = false;
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [account, store, open]);

  // Called only after the workspace commit succeeded, still under its lock.
  const record = useCallback(
    (before: Plan | null, after: Plan | null, transfer = false) => {
      if (!before || !after) return null;
      const item = recoveryRecord(before, after, transfer, browserUuid());
      if (!item) return null;
      try {
        setEntries(store.add(item));
      } catch {
        setTemporary((items) => temporaryRecoveries(items, item, item.at));
      }
      setNotice(item.id);
      setError(false);
      return item.id;
    },
    [store],
  );

  const isTemporary = (id: string) => temporary.some((item) => item.id === id);

  function consume(id: string) {
    setNotice((previous) => (previous === id ? null : previous));
    if (isTemporary(id))
      setTemporary((items) => items.filter((item) => item.id !== id));
    else setEntries(store.remove(id));
  }

  async function act(work: () => Promise<void>) {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    setError(false);
    try {
      await work();
      return true;
    } catch {
      setError(true);
      return false;
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  function discard(expected: Plan, id: string | null) {
    return act(() =>
      commit((current) => {
        if (!current || JSON.stringify(current) !== JSON.stringify(expected))
          throw Error("recovery_stale");
        return deletePlan(current, id);
      }, record),
    );
  }

  function restore(
    item: RecoveryItem,
    copy?: (title: string) => { id: string; title: string },
  ) {
    return act(() =>
      commit(
        (current) => {
          if (!current) throw Error("recovery_stale");
          // Another tab may have already consumed this entry.
          if (
            !isTemporary(item.id) &&
            !store
              .read()
              .some(
                (x) =>
                  x.id === item.id &&
                  JSON.stringify(x) === JSON.stringify(item),
              )
          )
            throw Error("recovery_stale");
          return restoreRecovery(current, item, Date.now(), copy);
        },
        () => consume(item.id),
      ),
    );
  }

  function forget(id: string) {
    return act(() =>
      withSavedMutation(() => {
        if (planningScope() !== account) throw Error("account_changed");
        consume(id);
      }),
    );
  }

  const items = temporary.length
    ? [...temporary, ...entries].sort((a, b) => b.at - a.at)
    : entries;
  const latest = items.find((item) => item.id === notice);
  const dismiss = useCallback(() => setNotice(null), []);
  return {
    entries: items,
    temporary: latest && isTemporary(latest.id) ? latest.id : undefined,
    isTemporary,
    notice: latest,
    dismiss,
    record,
    consume,
    discard,
    restore,
    forget,
    direct: (item: RecoveryItem) => canRestore(plan, item),
    open,
    show: (value: boolean) => {
      setError(false);
      setOpen(value);
    },
    error,
    pending,
  };
}
