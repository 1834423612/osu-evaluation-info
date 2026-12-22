"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { BundleCatalog } from "@/lib/lists/substitution-types";

// Share one immutable release across the picker and the URL reader. Editing
// several slots or switching variants must not reload the course directory.
type Snapshot = { release: string; catalog?: BundleCatalog; failed?: boolean };
let current: Snapshot | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function update(value: Snapshot) {
  current = value;
  for (const listener of listeners) listener();
}
async function load(release: string) {
  const request = { release };
  update(request);
  try {
    const result = await fetch(
      "/api/pathways/options?catalog=" + encodeURIComponent(release),
    );
    if (!result.ok) throw Error();
    const catalog: BundleCatalog = await result.json();
    if (catalog.release !== release || !catalog.courses || !catalog.metrics)
      throw Error();
    if (current === request) update({ release, catalog });
  } catch {
    if (current === request) update({ release, failed: true });
  }
}
export function useBundleCatalog(release: string | undefined, active = true) {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
  useEffect(() => {
    if (active && release && current?.release !== release) void load(release);
  }, [active, release]);
  const match = release && snapshot?.release === release ? snapshot : undefined;
  return {
    catalog: match?.catalog,
    failed: active && !!match?.failed,
    loading: active && !!release && !match?.catalog && !match?.failed,
    retry: () => {
      if (release) void load(release);
    },
  };
}
