"use client";
import { debugResponse } from "@/lib/debug/services";
import { useCallback, useEffect, useState } from "react";

type Read<T> = { url: string; data?: T; error?: boolean };
const cache = new Map<string, { expires: number; request: Promise<unknown> }>();
function read(url: string) {
  const time = Date.now();
  for (const [key, item] of cache) if (item.expires <= time) cache.delete(key);
  const existing = cache.get(url);
  if (existing) return existing.request;
  // Both public reads feed the evaluation banner. The SSLE-only academic
  // calendar has its own key; planning calendars never use this hook.
  const request = debugResponse(
    "evaluations",
    "ssle:" + url,
    () => fetch(url, { signal: AbortSignal.timeout(15000) }),
    () => (url.includes("/calendar/") ? { days: [] } : []),
  )
    .then(async (response) => {
      if (!response.ok) throw Error("SSLE source unavailable");
      const data = await response.json();
      if (!Array.isArray(url.includes("/calendar/") ? data?.days : data))
        throw Error("Invalid SSLE response");
      return data;
    })
    .catch((error) => {
      if (cache.get(url)?.request === request) cache.delete(url);
      throw error;
    });
  cache.set(url, { expires: time + 300000, request });
  return request;
}

// One in-flight read per URL. Keep a failed refresh visible as stale data only for its own key.
export function useSSLERead<T>(url: string | null) {
  const [result, setResult] = useState<Read<T>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return;
    let active = true;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const data = (await read(url)) as T;
        if (active) setResult({ url, data });
      } catch {
        if (active)
          setResult((previous) => ({
            url,
            data: previous?.url === url ? previous.data : undefined,
            error: true,
          }));
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 300000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [url, attempt]);
  const retry = useCallback(() => {
    if (url) cache.delete(url);
    setAttempt((n) => n + 1);
  }, [url]);
  return {
    data: result?.url === url ? result?.data : undefined,
    error: result?.url === url && result.error,
    retry,
  };
}
