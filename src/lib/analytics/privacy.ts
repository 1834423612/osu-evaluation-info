export const ANALYTICS_KEY = "course-atlas:analytics:v1";
export function analyticsUrl(value: string) {
  if (value.startsWith("/")) return analyticsPath(value);
  try {
    const url = new URL(value);
    return url.origin + analyticsPath(url.pathname);
  } catch {
    return "/";
  }
}
export function privateStudentTool(pathname: string) {
  return /^\/(?:gpa|timetable)(?:\/|$)/.test(pathname);
}
export function analyticsPath(path: string) {
  return path
    .split(/[?#]/)[0]
    .replace(/^\/(gpa|timetable)(?:\/.*)?$/, "/$1")
    .replace(/^\/planning\/share\/[^/]+/, "/planning/share/[id]")
    .replace(/^\/(share|transfer|lists)\/[^/]+/, "/$1/[id]");
}
/** Runs before collectors; capability fragments never become replay navigation URLs. */
export function captureLinkCapability() {
  const match = location.pathname.match(
    /^\/(share|transfer)\/([a-f0-9-]{36})\/?$/i,
  );
  const calendarId = /^\/calendar\/shared\/?$/.test(location.pathname)
    ? new URLSearchParams(location.search).get("id")
    : null;
  const planningId = /^\/planning\/share\/([a-f0-9-]{36})\/?$/i.exec(
    location.pathname,
  )?.[1];
  const family = planningId ? "planning" : calendarId ? "calendar" : match?.[1];
  const id = planningId ?? calendarId ?? match?.[2];
  if (!family || !id || !/^[a-f0-9-]{36}$/i.test(id) || !location.hash) return;
  const capability = new URLSearchParams(location.hash.slice(1)).get("k");
  if (!capability || !/^[A-Za-z0-9_-]{43}$/.test(capability)) return;
  (
    window as Window & {
      __WAHO_LINK_CAPABILITY__?: {
        family: string;
        id: string;
        capability: string;
      };
    }
  ).__WAHO_LINK_CAPABILITY__ = { family, id, capability };
  try {
    sessionStorage.setItem(
      "course-atlas:capability:" + family + ":" + id,
      capability,
    );
  } catch {}
  history.replaceState(history.state, "", location.pathname + location.search);
}
export const ANALYTICS_EVENT = "course-atlas:analytics-change";
export type AnalyticsPreference = { enabled: boolean; replay: boolean };
export const DEFAULT_ANALYTICS: AnalyticsPreference = {
  enabled: true,
  replay: true,
};
export function parseAnalyticsPreference(
  raw: string | null,
): AnalyticsPreference {
  try {
    const v = JSON.parse(raw ?? "null");
    return { enabled: v?.enabled !== false, replay: v?.replay !== false };
  } catch {
    return DEFAULT_ANALYTICS;
  }
}
export function analyticsAssetUrl(value: string, version = "3.5.0") {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol)) return "";
    url.searchParams.set("v", version);
    return url.href;
  } catch {
    return "";
  }
}
export function safeSearchTerm(value: string) {
  const text = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (
    /@|(?:token|password|secret|recovery|authorization)\s*[:=]|[A-Za-z0-9_-]{32,}/i.test(
      text,
    )
  )
    return "[redacted]";
  return text.slice(0, 80);
}
/** Self-contained: serialized into the beforeInteractive bootstrap. */
export function analyticsBeforeSend(
  type: string,
  payload: Record<string, unknown>,
) {
  // Keep this guard self-contained for the beforeInteractive bootstrap.
  if (/^\/(?:gpa|timetable)(?:\/|$)/.test(location.pathname)) return false;
  const planning = /^\/(?:planning|calendar|lists|feedback)(?:\/|$)/.test(
    location.pathname,
  );
  if (planning && type === "error") return false;
  const w = window as Window & {
    __COURSE_ATLAS_DEBUG__?: { skipAnalytics?: boolean };
    __COURSE_ATLAS_UMAMI_STARTING__?: { waiting: number };
  };
  if (w.__COURSE_ATLAS_DEBUG__?.skipAnalytics) return false;
  try {
    const setting = JSON.parse(
      localStorage.getItem("course-atlas:analytics:v1") || "null",
    );
    if (
      setting?.enabled === false ||
      navigator.doNotTrack === "1" ||
      (navigator as Navigator & { globalPrivacyControl?: boolean })
        .globalPrivacyControl
    )
      return false;
  } catch {
    /* Restricted storage does not break the application. */
  }
  if (!payload || typeof payload !== "object") return payload;
  // Workspace titles, file names, tags and solver reports can contain imported
  // records. Keep only transport fields and the static action data below.
  if (planning) {
    const transport = new Set([
      "website",
      "hostname",
      "language",
      "screen",
      "url",
      "referrer",
      "name",
      "path",
    ]);
    payload = Object.fromEntries(
      Object.entries(payload).filter(([key, value]) =>
        key === "data"
          ? value && typeof value === "object" && !Array.isArray(value)
          : transport.has(key) &&
            typeof value === "string" &&
            (key !== "name" || /^[a-z][a-z0-9_-]{0,79}$/.test(value)),
      ),
    );
  }
  // Academic workspace events contain only static UI metadata, never imported data.
  if (planning && payload.data && typeof payload.data === "object") {
    const fields = new Set([
      "action",
      "area",
      "control",
      "path",
      "form",
      "fields",
      "depth",
      "checked",
      "view",
      "operation",
      "status",
      "count",
    ]);
    payload = {
      ...payload,
      data: Object.fromEntries(
        Object.entries(payload.data).filter(
          ([key, value]) =>
            fields.has(key) &&
            (typeof value === "number" ||
              typeof value === "boolean" ||
              (typeof value === "string" &&
                (key === "path"
                  ? /^\/(?:planning|calendar)(?:\/[a-z-]+)*$/.test(value)
                  : /^[a-z][a-z0-9_-]{0,79}$/.test(value)))),
        ),
      ),
    };
  }
  const clean = (v: unknown, key = "", depth = 0): unknown => {
    if (
      depth > 5 ||
      /password|token|cookie|authorization|email|secret|recovery/i.test(key)
    )
      return undefined;
    if (typeof v === "string") {
      if (["url", "referrer", "filename"].includes(key)) {
        try {
          const u = new URL(v, location.origin);
          u.pathname = u.pathname
            .replace(/^\/(gpa|timetable)(?:\/.*)?$/, "/$1")
            .replace(/^\/planning\/share\/[^/]+/, "/planning/share/[id]")
            .replace(/^\/(share|transfer|lists)\/[^/]+/, "/$1/[id]");
          if (/^\/(?:gpa|timetable)$/.test(u.pathname))
            return u.origin + u.pathname;
          const params = new URLSearchParams();
          for (const [k, x] of u.searchParams)
            if (
              !planning &&
              !/^\/(planning|calendar)(?:\/|$)/.test(u.pathname) &&
              /^utm_(source|medium|campaign|term|content)$/i.test(k)
            )
              params.set(k, x.slice(0, 80));
          u.search = params.toString();
          u.hash = "";
          return u.href;
        } catch {
          return "";
        }
      }
      if (key === "path")
        return v
          .split(/[?#]/)[0]
          .replace(/^\/(gpa|timetable)(?:\/.*)?$/, "/$1")
          .replace(/^\/planning\/share\/[^/]+/, "/planning/share/[id]")
          .replace(/^\/(share|transfer|lists)\/[^/]+/, "/$1/[id]");
      return v
        .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[email]")
        .replace(
          /([?&#](?:token|code|key|secret|password|capability)=)[^\s&#)]+/gi,
          "$1[redacted]",
        )
        .slice(0, type === "error" ? 6000 : 160);
    }
    if (Array.isArray(v))
      return v.slice(0, 30).map((x) => clean(x, key, depth + 1));
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v)
          .map(([k, x]) => [k, clean(x, k, depth + 1)])
          .filter(([, x]) => x !== undefined),
      );
    return v;
  };
  const value = clean(payload);
  // Umami returns its visit token asynchronously. Parallel startup events without
  // that token can create different visits, splitting the full snapshot from its mutations.
  const tracker = w.umami;
  if (!tracker?.getSession || tracker.getSession()?.cache) return value;
  if (!w.__COURSE_ATLAS_UMAMI_STARTING__) {
    w.__COURSE_ATLAS_UMAMI_STARTING__ = { waiting: 0 };
    return value;
  }
  const state = w.__COURSE_ATLAS_UMAMI_STARTING__;
  if (state.waiting >= 100) return false;
  state.waiting++;
  return new Promise((resolve) => {
    const deadline = Date.now() + 30000;
    const finish = (result: unknown) => {
      state.waiting--;
      resolve(result);
    };
    const check = () => {
      let optedOut = false;
      try {
        optedOut =
          JSON.parse(
            localStorage.getItem("course-atlas:analytics:v1") || "null",
          )?.enabled === false;
      } catch {
        /* Storage may be unavailable. */
      }
      if (
        optedOut ||
        w.__COURSE_ATLAS_DEBUG__?.skipAnalytics ||
        navigator.doNotTrack === "1" ||
        (navigator as Navigator & { globalPrivacyControl?: boolean })
          .globalPrivacyControl ||
        Date.now() >= deadline
      )
        return finish(false);
      if (tracker.getSession?.()?.cache) return finish(value);
      setTimeout(check, 100);
    };
    check();
  });
}
