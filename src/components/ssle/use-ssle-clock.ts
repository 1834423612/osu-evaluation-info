"use client";
import * as React from "react";
import {
  type SSLELifecyclePolicy,
  type SSLELifecycleInput,
  SSLE_DAY,
  SSLEPolicy,
} from "@/lib/calendar/ssle-lifecycle";

/** Production clock: minute/phase-boundary updates, never one roster render per second.
 * Pass the same initialNow on the server and the first client render. The optional
 * controlledNow is for tests and previews; it never advances itself. */
export function useSSLEClock(
  lifecycle: SSLELifecycleInput,
  options: {
    policy?: Partial<SSLELifecyclePolicy>;
    initialNow?: Date;
    controlledNow?: Date;
  } = {},
) {
  const [current, setCurrent] = React.useState<Date | null>(
    () => options.controlledNow ?? options.initialNow ?? null,
  );
  const controlledStamp = options.controlledNow?.getTime();
  const updatedDays = SSLEPolicy(options.policy).updatedDays;
  // A primitive signature is intentional: callers may construct arrays inline.
  const boundarySignature = (lifecycle.publications ?? [])
    .flatMap((publication) => {
      const at = Date.parse(publication.publishedAt);
      return Number.isFinite(at) ? [at, at + updatedDays * SSLE_DAY] : [];
    })
    .sort((a, b) => a - b)
    .join(",");
  const publicationBoundaries = React.useMemo(
    () => (boundarySignature ? boundarySignature.split(",").map(Number) : []),
    [boundarySignature],
  );
  const refresh = React.useCallback(() => {
    if (controlledStamp === undefined) setCurrent(new Date());
  }, [controlledStamp]);
  React.useEffect(() => {
    if (controlledStamp !== undefined) return;
    let timer: number | undefined;
    const tick = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (document.hidden) return;
      const time = Date.now();
      setCurrent(new Date(time));
      const nextMinute = (Math.floor(time / 60_000) + 1) * 60_000;
      const nextBoundary =
        publicationBoundaries.find((at) => at > time) ?? nextMinute;
      timer = window.setTimeout(
        tick,
        Math.max(40, Math.min(nextMinute, nextBoundary) - time + 20),
      );
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [controlledStamp, publicationBoundaries]);
  return { now: options.controlledNow ?? current, refresh };
}
