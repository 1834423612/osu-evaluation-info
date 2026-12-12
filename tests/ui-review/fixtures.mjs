import { aggregateRmpInsights } from "../../src/lib/rmp/insights.ts";
import { instructorPhotoPlan } from "../../src/lib/people/photo.ts";
import { snapshot } from "../user-data/fixtures.mjs";

import {
  emptyPlan,
  serializePlan,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";

import {
  course,
  date,
  evaluation,
  facets,
  insight,
  profile,
  reviews,
  rmpSummary,
  syllabusResponse,
} from "./catalog-fixtures.mjs";
export { date };
const expiry = "2027-01-01T00:00:00Z";
const user = {
  id: "review-user",
  name: "Alex Morgan",
  email: "alex@example.test",
  emailVerified: true,
  createdAt: date,
  updatedAt: date,
};
const session = {
  id: "review-session",
  token: "fixture",
  userId: user.id,
  createdAt: date,
  updatedAt: date,
  expiresAt: expiry,
};
const term = { code: "1268", label: "Autumn 2026", sourceStatus: "listed" };
const catalog = {
  courses: [course],
  page: 1,
  nextCursor: null,
  hasMore: false,
  totalItems: 1,
  matchedSections: course.sections.length,
  totalCourses: 1,
  totalPages: 1,
  capped: false,
  filters: facets,
  terms: [term],
  source: "fixture",
  fetchedAt: date,
  evaluationStatus: "available",
};
const sharePlan = {
  version: 1,
  title: "Autumn study plan",
  semesters: [
    {
      term: "Autumn2026",
      campus: "COL",
      courses: [
        { subject: "MATH", number: "1151", title: "Calculus I", credits: 5 },
      ],
    },
  ],
};
const calendar = {
  id: "review-calendar",
  title: "Study group",
  events: [
    {
      id: "math",
      title: "Calculus workshop",
      start: "2026-11-23T15:00:00Z",
      end: "2026-11-23T16:00:00Z",
      allDay: false,
      category: "class",
    },
  ],
};
const plan = emptyPlan();
plan.schedule.calendars = [{ ...calendar, kind: "personal", updatedAt: date }];
plan.semesters = [
  {
    term: "Autumn2026",
    campus: "COL",
    reportedCredits: 5,
    courses: [
      {
        id: "calculus",
        kind: "course",
        subject: "MATH",
        number: "1151",
        title: "Calculus I",
        credits: 5,
        page: null,
        status: "planned",
      },
    ],
  },
];
const adminRow = {
  professorId: profile.id,
  name: profile.name,
  department: profile.department,
  campus: "COL",
  token: "1131",
  courseKey: null,
  state: "ambiguous",
  reason: "ambiguous_subject",
  candidates: ["MATH1131", "STAT1131"],
  evidence: { raw_values: ["1131"] },
  version: 0,
  manualReason: null,
  evidenceUrls: [],
  updatedAt: date,
  username: "field.1",
  identityState: "accepted",
  reviewCount: 4,
};
const routes = {
  "/api/build-info": { version: 1, build: "ui-review" },
  "/api/debug/session": { enabled: false, flags: {} },
  "/api/telemetry": {},
  "/api/diagnostics/context": {},
  "/api/community": {
    votes: { up: 0, down: 0, mine: 0 },
    total: 0,
    items: [],
    next: null,
    access: "guest",
  },
  "/api/account/status": {
    enabled: true,
    email: true,
    passkey: true,
    profile: true,
  },
  "/api/account/institution": {
    institution: {
      verified: true,
      email: "alex.1@osu.edu",
      primary: false,
      verifiedAt: date,
    },
    profile: {
      display_name: user.name,
      show_name: false,
      show_nickname: true,
      show_email: false,
    },
  },
  "/api/calendar/academic": {
    days: [
      {
        id: "thanksgiving",
        date: "2026-11-26",
        end: "2026-11-27",
        title: "Thanksgiving — no classes",
        categories: ["Autumn"],
        noClasses: true,
        kind: "holiday",
      },
    ],
    fetchedAt: date,
  },
  "/api/catalog": catalog,
  // The dev sandbox serves initial listings and facets from the local search index.
  "/api/catalog/search": { ...catalog, sourceMode: "index" },
  "/api/ssle/roster": [],
  "/api/catalog/facets": { filters: facets },
  "/api/catalog/course": { course, sourceMode: "official", fetchedAt: date },
  "/api/catalog/sections": {
    course,
    sections: course.sections,
    totalItems: course.sections.length,
  },

  "/api/rmp/professors": { profiles: [profile], total: 1, nextOffset: null },
  "/api/rmp/professors/123": {
    profile,
    courses: [
      {
        code: "MATH1151",
        count: 5,
        activeCount: 5,
        quality: profile.quality,
        difficulty: profile.difficulty,
      },
    ],
    reviews,
    supplements: [],
    total: reviews.length,
    nextOffset: null,
  },
  "/api/planning/shares/read": { snapshot: sharePlan, expiresAt: expiry },
  "/api/calendar/public": {
    calendars: [calendar],
    author: { nickname: user.name },
  },
  "/api/shares/read": { snapshot, visibility: "public", expiresAt: expiry },
  "/api/user-data/session": { ok: true },
  "/api/transfers": { transfers: [] },
  "/api/admin/users": {
    items: [{ ...user, verified: true, admin: true }],
    page: 1,
    total: 1,
    pageSize: 25,
    audit: [],
    development: false,
  },
  "/api/admin/analytics": {
    asOf: date,
    totals: [{ type: "page_view", count: "123" }],
    searches: [],
    outcomes: [],
    paths: [],
    contexts: [],
    pageLinks: { links: "2", previews: "3", opens: "4" },
  },
  "/api/admin/diagnostics": { items: [], next: null },
  "/api/admin/rmp/assistance": { jobs: [], development: false },
  "/api/auth/list-sessions": [session],
  "/api/auth/passkey/list-user-passkeys": [],
  "/api/account/development": { development: false, linked: false, grants: [] },
  "/api/instructors/photo": instructorPhotoPlan(),
  "/api/account/devices": {
    devices: [
      {
        id: session.id,
        agent: "Mozilla/5.0 Chrome/130",
        ip: "192.0.2.10",
        createdAt: date,
        updatedAt: date,
        expiresAt: expiry,
        context: { model: "Review laptop" },
        location: null,
      },
    ],
  },
  "/api/popular": {
    asOf: date,
    items: [
      {
        key: "course:" + course.id,
        kind: "course",
        label: "MATH 1151 · Calculus I",
        context: "Autumn 2026 · Columbus",
        href: "/",
        course,
      },
    ],
  },
  "/api/catalog/changes": {
    term: term.code,
    terms: [term],
    counts: { added: 1, changed: 0, restored: 0, removed: 0 },
    items: [
      {
        id: "1",
        term: term.code,
        courseId: course.courseId,
        offering: "1",
        campus: "COL",
        subject: "MATH",
        catalog: "1151",
        title: course.title,
        kind: "added",
        current: true,
        fields: ["sections"],
        observedAt: date,
        beforeSections: 0,
        afterSections: 1,
      },
    ],
    nextCursor: null,
    latestCheck: date,
    comparisonSince: date,
    baselineSince: date,
    archived: false,
    pendingBatches: 0,
  },
};
export function seedBrowser({ locale, snapshot, planKey, planValue, guest }) {
  localStorage.setItem("course-atlas:locale:v1", locale);
  localStorage.setItem("course-atlas:translation-guide:v1", "done");
  if (!guest) return;
  if (!localStorage.getItem(planKey)) localStorage.setItem(planKey, planValue);
  localStorage.setItem(
    "course-atlas:history:v1",
    JSON.stringify([
      {
        id: "math-search",
        kind: "search",
        title: "MATH 1151",
        context: "Autumn 2026",
        href: "/?q=MATH+1151",
        at: "2026-11-23T16:00:00.000Z",
      },
    ]),
  );
  for (const [index, key] of [
    "saved",
    "saved-sections",
    "saved-instructors",
    "saved-syllabi",
  ].entries())
    localStorage.setItem(
      "course-atlas:" + key + ":v1",
      JSON.stringify([snapshot.items[index].payload]),
    );
}
export function seedData(locale, scenario) {
  return {
    locale,
    guest: !(scenario === "account" || scenario.startsWith("admin-")),
    snapshot,
    planKey: PLAN_STORAGE_KEY,
    planValue: serializePlan(plan),
  };
}
export function fixtureResponse(url, scenario, input) {
  const path = url.pathname;
  const signed = scenario === "account" || scenario.startsWith("admin-");
  if (scenario === "plan-denied" && path === "/api/planning/shares/read")
    return { status: 403, json: { error: "forbidden" } };
  const expiredPath = {
    "plan-expired": "/api/planning/shares/read",
    "calendar-expired": "/api/calendar/public",
    "collection-expired": "/api/shares/read",
  };
  if (
    path === expiredPath[scenario] ||
    (scenario === "transfer-expired" && path.startsWith("/api/transfers/"))
  )
    return { status: 410, json: { error: "expired" } };
  if (
    scenario === "transfer-claimed" &&
    path.startsWith("/api/transfers/") &&
    input?.action === "claim"
  )
    return { status: 409, json: { error: "claimed" } };
  if (scenario === "permission-denied" && path === "/api/admin/users")
    return { status: 403, json: { error: "forbidden" } };
  if (scenario === "rmp-error" && path === "/api/rmp/professors")
    return { status: 502, json: { error: "fixture_unavailable" } };
  let body = routes[path];
  if (scenario === "rmp-empty" && path === "/api/rmp/professors")
    body = { profiles: [], total: 0, nextOffset: null };
  if (/^\/api\/shares\/[^/]+\/events$/.test(path)) body = { ok: true };
  if (
    path === "/api/sync" &&
    Array.isArray(input?.operations) &&
    input.operations.length === 0
  )
    body = {
      accountId: user.id,
      cursor: 0,
      floor: 0,
      reset: false,
      records: [],
      receipts: [],
    };
  if (path === "/api/planning/backup" && signed)
    body = {
      accountId: user.id,
      version: input?.plan ? 1 : 0,
      plan: input?.plan ?? null,
    };
  if (path === "/api/syllabus")
    body = syllabusResponse(url.searchParams.get("resource"));
  const isFixtureCourse = (subject, catalog, campus) =>
    subject === course.subject &&
    catalog === course.catalogNumber &&
    (!campus || campus === "COL");
  const detailMatch = isFixtureCourse(
    url.searchParams.get("subject"),
    url.searchParams.get("catalog"),
    url.searchParams.get("campus"),
  );
  const emptyOfficial = {
    ...evaluation,
    status: "no-data",
    primary: null,
    metrics: [],
    instructors: [],
  };
  const emptyRmp = {
    ...rmpSummary,
    status: "no-data",
    requestedInstructorCount: 0,
    matchedInstructorCount: 0,
    instructors: [],
  };
  const emptyInsight = aggregateRmpInsights(emptyRmp);
  if (path === "/api/evaluations") {
    const official = (matched) =>
      scenario === "official-unavailable"
        ? { ...emptyOfficial, status: "unavailable" }
        : matched
          ? evaluation
          : emptyOfficial;
    if (!input?.courses && scenario === "official-unavailable")
      return { status: 503, json: official(detailMatch) };
    body = input?.courses
      ? {
          summaries: Object.fromEntries(
            input.courses.map((c) => [
              c.id,
              official(
                isFixtureCourse(c.subject, c.catalogNumber, c.campusCode),
              ),
            ]),
          ),
        }
      : official(detailMatch);
  }
  if (path === "/api/rmp/summaries")
    body = {
      summaries: Object.fromEntries(
        (input?.courses ?? []).map((c) => [
          c.id,
          scenario === "rmp-unavailable"
            ? { ...emptyInsight, status: "unavailable" }
            : isFixtureCourse(c.subject, c.catalogNumber, c.campus)
              ? insight
              : emptyInsight,
        ]),
      ),
    };
  if (path === "/api/rmp/course")
    body =
      scenario === "rmp-unavailable"
        ? { ...emptyRmp, status: "unavailable" }
        : detailMatch
          ? rmpSummary
          : emptyRmp;
  if (path === "/api/rmp/course/leads")
    body = { profiles: [], total: 0, nextOffset: null };
  if (path === "/api/rmp/course/reviews") {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const items =
      detailMatch && url.searchParams.get("professor") === profile.id
        ? reviews
        : [];
    body = {
      reviews: items.slice(offset, offset + 6),
      total: items.length,
      nextOffset: offset + 6 < items.length ? offset + 6 : null,
    };
  }
  if (scenario === "calendar-empty" && path === "/api/calendar/public")
    body = { calendars: [], author: { nickname: user.name } };
  if (path === "/api/auth/get-session")
    body = signed ? { user, session } : null;
  if (path === "/api/account/access")
    body = {
      admin: scenario.startsWith("admin-"),
      development: false,
      accountId: signed ? user.id : null,
      expiresAt: null,
    };
  if (path === "/api/admin/rmp")
    body = url.searchParams.has("access")
      ? { authorized: true, development: false, developmentCourseView: false }
      : {
          items: [adminRow],
          total: 1,
          page: 1,
          pageSize: 30,
          development: false,
        };
  if (path.startsWith("/api/transfers/"))
    body =
      input?.action === "claim"
        ? { claim: "fixture-claim", snapshot }
        : { available: true, approved: true };

  return body === undefined
    ? { status: 503, json: { error: "Unconfigured review fixture" } }
    : { status: 200, json: body };
}
export async function isolate(context, origin, scenario, locale, unhandled) {
  await context.addInitScript(seedBrowser, seedData(locale, scenario));
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname;
    if (url.origin !== origin || path.startsWith("/_vercel/"))
      return route.abort();
    if (!path.startsWith("/api/"))
      return ["GET", "HEAD"].includes(request.method())
        ? route.continue()
        : route.abort();
    const response = fixtureResponse(
      url,
      scenario,
      request.headers()["content-type"]?.includes("application/json") &&
        request.postData()
        ? request.postDataJSON()
        : null,
    );
    if (response.status === 503) unhandled.add(path);
    return route.fulfill(response);
  });
}
