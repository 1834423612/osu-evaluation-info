"use client";

import { bindUmamiVisitor } from "@/lib/telemetry/client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import {
  ANALYTICS_EVENT,
  ANALYTICS_KEY,
  analyticsPath,
  analyticsUrl,
  parseAnalyticsPreference,
  privateStudentTool,
  safeSearchTerm,
} from "@/lib/analytics/privacy";
import Script from "next/script";
import { normalizeCourseSearch } from "@/lib/analytics";
import { debugFlag, DEBUG_EVENT } from "@/lib/debug/flags";
import { useSyncExternalStore } from "react";

type EventProperties = Record<string, string | number | boolean>;
type PendingEvent = { name: string; properties: EventProperties };

declare global {
  interface Window {
    umami?: {
      identify?: (id: string) => void;
      track: (name: string, properties?: EventProperties) => void;
      captureException?: (
        error: unknown,
        options?: { tags?: Record<string, string> },
      ) => void;
      getSession?: () => { cache?: string };
    };
  }
}

const pendingEvents: PendingEvent[] = [];
const reportedErrors = new WeakSet<object>();
const subscribeClient = () => () => {};
export function analyticsEnabled() {
  if (
    typeof window === "undefined" ||
    privateStudentTool(window.location.pathname) ||
    debugFlag("skipAnalytics")
  )
    return false;
  if (
    navigator.doNotTrack === "1" ||
    (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl
  )
    return false;
  try {
    return parseAnalyticsPreference(localStorage.getItem(ANALYTICS_KEY))
      .enabled;
  } catch {
    return true;
  }
}
export function captureBrowserError(error: unknown, feature: string) {
  if (
    !analyticsEnabled() ||
    !error ||
    typeof error !== "object" ||
    reportedErrors.has(error)
  )
    return;
  reportedErrors.add(error);
  window.umami?.captureException?.(error, { tags: { feature } });
}
const scrollDepths = new WeakMap<Element, Set<number>>();

export function trackUmamiEvent(name: string, properties: EventProperties) {
  if (!analyticsEnabled()) {
    pendingEvents.length = 0;
    return;
  }
  if (window.umami?.track) {
    try {
      void Promise.resolve(window.umami.track(name, properties)).catch(
        () => {},
      );
    } catch {
      // Collection failures must not interrupt the action being measured.
    }
    return;
  }
  if (pendingEvents.length < 100) pendingEvents.push({ name, properties });
}

function flushPendingEvents() {
  bindUmamiVisitor();
  if (!analyticsEnabled()) {
    pendingEvents.length = 0;
    return;
  }
  const tracker = window.umami;
  if (!tracker?.track) return;
  while (pendingEvents.length) {
    const event = pendingEvents.shift();
    if (event) trackUmamiEvent(event.name, event.properties);
  }
}

function areaFor(element: Element) {
  const explicit = element.closest("[data-analytics-area]");
  if (explicit) return explicit.getAttribute("data-analytics-area") ?? "page";
  if (element.closest(".course-detail-drawer, .course-detail-panel"))
    return "course_details";
  if (element.closest(".mobile-filter-panel, .desktop-filters"))
    return "course_filters";
  if (element.closest(".course-card")) return "course_card";
  if (element.closest(".results-area")) return "course_results";
  if (element.closest(".main-nav")) return "navigation";
  if (element.closest(".site-footer")) return "footer";
  if (element.closest(".saved-shell")) return "saved_page";
  if (element.closest(".methodology-shell")) return "methodology_page";
  if (element.closest(".action-toast")) return "action_toast";
  return (
    analyticsPath(window.location.pathname).split("/").filter(Boolean)[0] ??
    "catalog"
  );
}

function actionFor(element: Element) {
  const explicit = element.getAttribute("data-analytics-action");
  if (explicit) return explicit;
  if (element.matches(".course-card")) return "course_open";
  if (element.closest(".course-card h2 button")) return "course_open";
  if (element.closest(".rating-trigger")) return "course_ratings_open";
  if (element.closest(".search-bar button")) return "course_search";
  if (element.closest(".search-bar input")) return "search_input";
  if (element.closest(".filter-search")) return "filter_search";
  if (element.closest(".filter-chip")) return "filter_option";
  if (element.closest(".mobile-filter-trigger")) return "filter_open";
  if (element.closest(".course-pagination")) return "pagination";
  if (element.matches('[role="tab"]')) return "tab_switch";
  if (element.matches('[role="option"]')) return "select_option";
  if (element.matches('[role="combobox"]')) return "select_open";
  if (element.matches('[role="menuitem"]')) return "menu_action";
  if (element.matches('[role="switch"]')) return "setting_toggle";
  if (element.matches('[role="button"]')) return "button_action";
  if (
    element.matches(
      'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"]',
    )
  )
    return "selection_toggle";
  if (element.matches("[aria-pressed]")) return "favorite_toggle";
  if (element.matches("a[href]")) return "navigation";
  if (element.matches("[aria-expanded], summary")) return "disclosure_toggle";
  if (element.matches("button")) return "button_action";
  return "control_action";
}

function onClick(event: MouseEvent) {
  if (!(event.target instanceof Element)) return;
  const control = event.target.closest(
    'button, a[href], input, select, summary, [role="button"], [role="tab"], [role="option"], [role="switch"], [role="combobox"], [role="checkbox"], [role="radio"], [role="menuitem"], [aria-expanded], [data-rmp-card], .course-card',
  );
  if (!control) return;
  const properties: EventProperties = {
    action: actionFor(control),
    area: areaFor(control),
    control:
      control.getAttribute("data-analytics-label") ??
      control.tagName.toLowerCase(),
    path: analyticsPath(window.location.pathname),
  };
  const selection = control.getAttribute("data-analytics-value");
  if (
    selection !== null &&
    !control.closest("[data-telemetry-private], .rr-block")
  )
    properties.selection = selection;
  trackUmamiEvent("ui_interaction", properties);
}

function onChange(event: Event) {
  const target = event.target;
  if (!(
    target instanceof HTMLInputElement || target instanceof HTMLSelectElement
  ))
    return;
  const action = actionFor(target);
  const properties: EventProperties = {
    action: `${action}_change`,
    area: areaFor(target),
    control:
      target.getAttribute("data-analytics-label") ??
      (target.type === "checkbox" || target.type === "radio"
        ? target.type
        : target.tagName.toLowerCase()),
    path: analyticsPath(window.location.pathname),
  };
  if (
    target instanceof HTMLInputElement &&
    ["checkbox", "radio"].includes(target.type)
  )
    properties.checked = target.checked;
  trackUmamiEvent("ui_interaction", properties);
}

function onSubmit(event: SubmitEvent) {
  if (!(event.target instanceof HTMLFormElement)) return;
  const search =
    event.target.matches(".search-bar") &&
    !event.target.closest("[data-telemetry-private], .rr-block");
  const field = event.target.elements.namedItem("q");
  const normalizedSearch =
    search && field instanceof HTMLInputElement
      ? normalizeCourseSearch(field.value)
      : null;
  if (normalizedSearch) {
    trackUmamiEvent("course_search", {
      search_term: safeSearchTerm(normalizedSearch.searchTerm),
      search_type: normalizedSearch.searchType,
      path: analyticsPath(window.location.pathname),
    });
  }
  trackUmamiEvent("form_submit", {
    form: search ? "course_search" : "form",
    fields: event.target.elements.length,
    path: analyticsPath(window.location.pathname),
  });
}

function onScroll(event: Event) {
  const target = event.target;
  const scroller =
    target instanceof Element
      ? target
      : (document.scrollingElement ?? document.documentElement);
  const range = scroller.scrollHeight - scroller.clientHeight;
  if (range < 80) return;
  const depth = Math.min(100, Math.floor((scroller.scrollTop / range) * 100));
  const reported = scrollDepths.get(scroller) ?? new Set<number>();
  for (const threshold of [25, 50, 75, 100]) {
    if (depth < threshold || reported.has(threshold)) continue;
    reported.add(threshold);
    trackUmamiEvent("scroll_depth", {
      depth: threshold,
      area: areaFor(scroller),
      path: analyticsPath(window.location.pathname),
    });
  }
  scrollDepths.set(scroller, reported);
}

export function UmamiAnalytics({
  websiteId,
  trackerUrl,
  recorderUrl,
  release,
  environment,
}: {
  websiteId: string;
  trackerUrl: string;
  recorderUrl: string;
  release: string;
  environment: string;
}) {
  // Read persisted opt-outs before mounting either collector on hydration.
  const clientReady = useSyncExternalStore(
    subscribeClient,
    () => true,
    () => false,
  );
  const recorderLoaded = useRef(false);
  const [sessionReady, setSessionReady] = useState(false);
  const preference = useSyncExternalStore(
    (callback) => {
      window.addEventListener(ANALYTICS_EVENT, callback);
      window.addEventListener("storage", callback);
      return () => {
        window.removeEventListener(ANALYTICS_EVENT, callback);
        window.removeEventListener("storage", callback);
      };
    },
    () => {
      try {
        return localStorage.getItem(ANALYTICS_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const settings = parseAnalyticsPreference(preference);
  const skip = useSyncExternalStore(
    (callback) => {
      window.addEventListener(DEBUG_EVENT, callback);
      return () => window.removeEventListener(DEBUG_EVENT, callback);
    },
    () => debugFlag("skipAnalytics"),
    () => false,
  );
  const disabled = privateStudentTool(usePathname()) || skip;
  useEffect(() => {
    if (!websiteId || !trackerUrl || disabled || !settings.enabled) return;
    document.addEventListener("click", onClick, true);
    document.addEventListener("change", onChange, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("change", onChange, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [trackerUrl, websiteId, disabled, settings.enabled]);
  useEffect(() => {
    if (
      recorderLoaded.current &&
      (disabled || !settings.enabled || !settings.replay)
    ) {
      window.location.reload();
    }
  }, [disabled, settings.enabled, settings.replay]);
  useEffect(() => {
    if (
      !clientReady ||
      !websiteId ||
      !trackerUrl ||
      disabled ||
      !settings.enabled ||
      !settings.replay
    )
      return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      if (window.umami?.getSession?.()?.cache) {
        setSessionReady(true);
        return;
      }
      timer = setTimeout(check, 250);
    };
    timer = setTimeout(check, 0);
    return () => clearTimeout(timer);
  }, [
    clientReady,
    websiteId,
    trackerUrl,
    disabled,
    settings.enabled,
    settings.replay,
  ]);

  if (
    !clientReady ||
    !websiteId ||
    !trackerUrl ||
    disabled ||
    !settings.enabled ||
    !analyticsEnabled()
  )
    return null;
  return (
    <>
      <Analytics
        beforeSend={(event) =>
          analyticsEnabled() ? { ...event, url: analyticsUrl(event.url) } : null
        }
      />
      <Script
        id="umami-tracker"
        src={trackerUrl}
        strategy="afterInteractive"
        data-website-id={websiteId}
        data-do-not-track="true"
        data-performance="true"
        data-errors="true"
        data-release={release.slice(0, 100)}
        data-environment={environment.slice(0, 50)}
        data-exclude-hash="true"
        data-before-send="umamiBeforeSend"
        onReady={flushPendingEvents}
      />
      {recorderUrl && settings.replay && sessionReady ? (
        <Script
          id="umami-recorder"
          src={recorderUrl}
          strategy="afterInteractive"
          data-website-id={websiteId}
          onReady={() => {
            recorderLoaded.current = true;
          }}
        />
      ) : null}
    </>
  );
}
