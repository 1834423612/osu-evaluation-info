"use client";
import { useSyncExternalStore } from "react";
import { debugTools } from "@/lib/debug/client";

export type Preview = {
  stamp: number;
  preset?: string;
  term?: string;
  course?: string;
};
const key = "ssle:dev-preview";
let current: Preview | null = null;
let restored = false;
const listeners = new Set<() => void>();
function readPreview() {
  if (!restored) {
    restored = true;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (
        saved &&
        Number.isFinite(new Date(saved.stamp).getTime()) &&
        typeof saved.stamp === "number"
      )
        current = saved;
    } catch {}
  }
  return current;
}
function setPreview(value: Preview | null) {
  current = value;
  restored = true;
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {}
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const debugAuthorized = () =>
  debugTools.getSnapshot().authorized &&
  debugTools.getSnapshot().expiresAt > Date.now();
export function usePreviewClock() {
  const authorized = useSyncExternalStore(
    debugTools.subscribe,
    debugAuthorized,
    () => false,
  );
  const enabled = process.env.NODE_ENV === "development" || authorized;
  const value = useSyncExternalStore(subscribe, readPreview, () => null);
  return { enabled, preview: enabled ? value : null, setPreview };
}
