"use client";
import { useEffect, useMemo, useState } from "react";
import type { AcademicDay } from "@/lib/calendar/academic";
import { ssleNotices } from "@/lib/calendar/ssle";
import {
  openActivationDates,
  ssleCourseKey,
  type RosterCourse,
} from "@/lib/calendar/ssle-roster";

const calendarUrl = "/api/calendar/academic?scope=ssle";
let calendarCache:
  { expires: number; request: Promise<{ days: AcademicDay[] }> } | undefined;

function readCalendar() {
  if (calendarCache && calendarCache.expires > Date.now())
    return calendarCache.request;
  const request = fetch(calendarUrl, { signal: AbortSignal.timeout(15000) })
    .then(async (response) => {
      if (!response.ok) throw Error("SSLE dates unavailable");
      const body = await response.json();
      if (!Array.isArray(body.days)) throw Error("Invalid SSLE dates");
      return body as { days: AcademicDay[] };
    })
    .catch((error) => {
      if (calendarCache?.request === request) calendarCache = undefined;
      throw error;
    });
  calendarCache = { expires: Date.now() + 300000, request };
  return request;
}

// Key results by URL so switching terms cannot briefly show the previous roster.
export function useSsleRead<T>(url: string | null, refresh = 0) {
  const [result, setResult] = useState<{
    url: string;
    data?: T;
    error?: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    async function read() {
      try {
        let data: T;
        if (url === calendarUrl) {
          data = (await readCalendar()) as T;
        } else {
          const response = await fetch(url!, {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(15000),
            ]),
          });
          if (!response.ok) throw Error("SSLE roster unavailable");
          const rows = await response.json();
          if (!Array.isArray(rows)) throw Error("Invalid SSLE roster");
          data = rows as T;
        }
        if (!controller.signal.aborted) setResult({ url: url!, data });
      } catch {
        if (!controller.signal.aborted) setResult({ url: url!, error: true });
      }
    }
    void read();
    const timer = refresh ? window.setInterval(read, refresh) : undefined;
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [url, attempt, refresh]);
  return {
    data: result?.url === url ? result?.data : undefined,
    error: result?.url === url && result.error,
    retry: () => setAttempt((n) => n + 1),
  };
}

export function useSsleCalendar() {
  const calendar = useSsleRead<{ days: AcademicDay[] }>(calendarUrl, 300000);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    let timer: number;
    function tick() {
      clearTimeout(timer);
      setNow(new Date());
      timer = window.setTimeout(tick, 60000 - (Date.now() % 60000));
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return { ...calendar, now };
}

export function useOpenSsleCourses(termCode: string) {
  const { data, now } = useSsleCalendar();
  const term =
    now && termCode && data
      ? ssleNotices(data.days, now, termCode).find((n) => n.closes)?.day.ssle
          .term
      : undefined;
  const { data: roster } = useSsleRead<RosterCourse[]>(
    term ? "/api/ssle/roster?term=" + encodeURIComponent(term) : null,
    300000,
  );
  return useMemo(() => {
    const keys = new Set<string>();
    if (!term || !now || !data || !roster) return keys;
    const dates = openActivationDates(data.days, now, term);
    for (const row of roster)
      if (dates.has(row.activationDate))
        keys.add(ssleCourseKey(row.campus, row.subject, row.catalogNumber));
    return keys;
  }, [term, now, data, roster]);
}
