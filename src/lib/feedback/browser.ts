import { browserContext } from "../telemetry/context.ts";
import { currentUmamiVisitor, telemetryAllowed } from "../telemetry/client.ts";
import {
  ANALYTICS_KEY,
  parseAnalyticsPreference,
} from "../analytics/privacy.ts";
import {
  errorText,
  redactLog,
  type Diagnostics,
  type DiagnosticPreview,
  safeRoute,
} from "./protocol.ts";

type Log = Diagnostics["logs"][number];
const logs: Log[] = [];
let onIssue: (() => void) | null = null;
let pendingIssue = false;
let lastPrompt = 0;
let lastSignature = "";
const restricted = () =>
  /^\/(?:account|admin|auth|calendar|planning|lists|saved|share|transfer|history|feedback)(?:\/|$)/.test(
    location.pathname,
  );
const now = () => new Date().toISOString();

function record(level: Log["level"], value: string, issue = false) {
  if (!value || typeof window === "undefined") return;
  const text = restricted()
    ? "[private page] " + safeRoute(location.pathname)
    : value;
  const prior = logs.at(-1);
  if (prior?.text !== text || prior?.level !== level)
    logs.push({ level, at: now(), text });
  if (logs.length > 96) logs.shift();
  if (!issue) return;
  // Avoid recursive error loops and interruption storms. The user can still
  // submit a report from the launcher during the cooldown.
  if (Date.now() - lastPrompt < (lastSignature === text ? 300_000 : 60_000))
    return;
  lastPrompt = Date.now();
  lastSignature = text;
  if (onIssue) onIssue();
  else pendingIssue = true;
}
export function reportFeedbackError(error: unknown) {
  record("boundary", errorText(error), true);
}

export function watchFeedbackErrors(prompt: () => void) {
  onIssue = prompt;
  if (pendingIssue) {
    pendingIssue = false;
    queueMicrotask(prompt);
  }
  const pending = new Map<Promise<unknown>, number>();
  const handled = (event: PromiseRejectionEvent) => {
    clearTimeout(pending.get(event.promise));
    pending.delete(event.promise);
  };
  const reject = (event: PromiseRejectionEvent) => {
    if (pending.size >= 12 || event.defaultPrevented) return;
    // A handler may be installed just after the rejection is dispatched.
    pending.set(
      event.promise,
      window.setTimeout(() => {
        handled(event);
        if (!event.defaultPrevented)
          record("rejection", errorText(event.reason), true);
      }, 800),
    );
  };
  const failed = (event: Event) => {
    if (event instanceof ErrorEvent) {
      if (!event.defaultPrevented)
        record("exception", errorText(event.error ?? event.message), true);
      return;
    }
    if (event.target instanceof HTMLScriptElement && event.target.src) {
      const asset = new URL(event.target.src, location.href);
      if (
        asset.origin === location.origin &&
        asset.pathname.startsWith("/_next/static/")
      )
        record("script", "Application script could not load", true);
    }
  };
  const restore = (["warn", "error"] as const).map((level) => {
    const original = console[level];
    const capture = (...args: unknown[]) => {
      original.apply(console, args);
      // Never serialize arbitrary objects, request bodies, input values or getters.
      try {
        const text = args
          .slice(0, 6)
          .map((arg) =>
            typeof arg === "string" ? redactLog(arg) : errorText(arg),
          )
          .filter(Boolean)
          .join(" ")
          .trim()
          .slice(0, 4096);
        if (text) record(level, text);
      } catch {
        /* Reporting must not change console behavior. */
      }
    };
    console[level] = capture;
    return () => {
      if (console[level] === capture) console[level] = original;
    };
  });
  window.addEventListener("error", failed, true);
  window.addEventListener("unhandledrejection", reject);
  window.addEventListener("rejectionhandled", handled);
  return () => {
    if (onIssue === prompt) onIssue = null;
    window.removeEventListener("error", failed, true);
    window.removeEventListener("unhandledrejection", reject);
    window.removeEventListener("rejectionhandled", handled);
    for (const id of pending.values()) clearTimeout(id);
    for (const fn of restore) fn();
  };
}

function umamiIds(): Diagnostics["umami"] {
  try {
    if (!telemetryAllowed() || !window.umami || restricted()) return;
    const found = window.umami.getSession?.() as
      Record<string, unknown> | undefined;
    const ids: NonNullable<Diagnostics["umami"]> = {};
    for (const key of ["sessionId", "visitId", "replayId"] as const) {
      if (
        key === "replayId" &&
        !parseAnalyticsPreference(localStorage.getItem(ANALYTICS_KEY)).replay
      )
        continue;
      const value = found?.[key];
      if (
        typeof value === "string" &&
        /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(
          value,
        )
      )
        ids[key] = value;
    }
    const distinct = currentUmamiVisitor();
    if (distinct) ids.distinctId = distinct;
    return Object.keys(ids).length ? ids : undefined;
  } catch {
    return;
  }
}
export function feedbackDiagnostics(): DiagnosticPreview {
  const result: DiagnosticPreview = {
    at: now(),
    userAgent: navigator.userAgent.slice(0, 2048) || "unknown",
    languages: [...navigator.languages]
      .slice(0, 12)
      .map((lang) => lang.slice(0, 64))
      .filter(Boolean),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "unknown",
    release: process.env.NEXT_PUBLIC_BUILD_HASH || undefined,
    logs: logs
      .filter((row) => Date.now() - Date.parse(row.at) < 600_000)
      .slice(),
    umami: umamiIds(),
  };
  try {
    const context = browserContext();
    // Network location is never inferred via an external provider here.
    delete context.network;
    result.context = context;
  } catch {
    /* Browser restrictions should not stop the user from reporting. */
  }
  return result;
}
