import assert from "node:assert/strict";
import { test } from "node:test";
import {
  historyHref,
  historyReplayHref,
  searchHistorySnapshot,
  parseHistory,
  mergeHistory,
} from "../../src/lib/history/model.ts";
import { facetLabels } from "../../src/lib/i18n.ts";
import { historyDescription } from "../../src/lib/history/presentation.ts";
const now = Date.parse("2026-11-14T12:00:00Z");
const item = {
  id: "search:math",
  kind: "search",
  title: "MATH 1151",
  context: "2026 col",
  href: "/?q=MATH+1151&term=1268",
  at: new Date(now).toISOString(),
};
test("sample activity has replayable searches and courses, an isolated recording preference and a fresh reset", async () => {
  const { createSampleHistory } =
    await import("../../src/lib/development/history.ts");
  const { HISTORY_KEY, HISTORY_ENABLED_KEY } =
    await import("../../src/lib/history/model.ts");
  const demo = createSampleHistory(now);
  const entries = parseHistory(demo.getItem(HISTORY_KEY), now);
  assert.ok(entries.length >= 6);
  assert.ok(new Set(entries.map((entry) => entry.at.slice(0, 10))).size >= 3);
  assert.ok(
    entries.some(
      (entry) => entry.kind === "search" && entry.href.includes("subject="),
    ),
  );
  const courses = entries.filter(({ kind }) => kind === "course");
  assert.ok(courses.length >= 3);
  assert.ok(courses.some(({ href }) => href.includes("campus=mns")));
  for (const entry of entries) {
    assert.equal(historyHref(entry.href), entry.href);
    assert.equal(historyReplayHref(entry).includes("filters=1"), true);
  }
  demo.setItem(HISTORY_ENABLED_KEY, "false");
  demo.removeItem(HISTORY_KEY);
  assert.equal(demo.getItem(HISTORY_KEY), null);
  const fresh = createSampleHistory(now);
  assert.notEqual(fresh.getItem(HISTORY_ENABLED_KEY), "false");
  assert.deepEqual(parseHistory(fresh.getItem(HISTORY_KEY), now), entries);
});

test("history removes credentials, fragments, foreign origins and unsupported routes", () => {
  assert.equal(historyHref("https://evil.example/?q=math"), null);
  assert.equal(historyHref("/account?token=secret"), null);
  assert.equal(historyHref("/?q=test@example.com"), null);
  assert.equal(historyHref("/?q=math&token=secret#recovery=123"), "/?q=math");
});
test("repeated searches move to top, expire after 90 days and have bounded distinct capacity", () => {
  const old = {
    ...item,
    id: "old",
    at: new Date(now - 91 * 86400000).toISOString(),
  };
  assert.deepEqual(parseHistory(JSON.stringify([old, item, item]), now), [
    item,
  ]);
  assert.equal(
    mergeHistory([item], { ...item, title: "new" }, now)[0].title,
    "new",
  );
  assert.equal(
    parseHistory(
      JSON.stringify(
        Array.from({ length: 130 }, (_, i) => ({ ...item, id: String(i) })),
      ),
      now,
    ).length,
    100,
  );
});

test("history round-trips complete catalog searches and details without collecting other URL state", () => {
  const query = 'software prereq:"MATH 1151" instructor:"Amy Miller"';
  const input = new URLSearchParams({
    q: query,
    term: "1272",
    campus: "all",
    subject: "cse",
    "instruction-mode": "dl",
    component: "lec",
    "class-attribute-value": "Honors",
    "meeting-days": "mon",
    "enrollment-status": "open",
    sort: "-catalogNumber",
    searchMode: "index",
    filters: "1",
    course: "case-123",
    detailTab: "ratings",
    focusSection: "0010",
    ratingSource: "rmp",
    ratingInstructor: "12345",
  });
  const raw =
    "/?" +
    input +
    "&cursor=private&pageHistory=private&token=private&sharedItem=private#private";
  assert.deepEqual(
    Object.fromEntries(
      new URL(historyHref(raw), "https://local.invalid").searchParams,
    ),
    Object.fromEntries(input),
  );
  const long = new URLSearchParams({ q: "a ".repeat(92) + "calculus" });
  assert.equal(historyHref("/?" + long), "/?" + long);
  assert.equal(historyHref("/?q=calculus&subject=reader@example.com"), null);
  assert.equal(historyHref("/?q=calculus&component=recovery%3Dprivate"), null);
});

test("search replay freezes empty filters and captures effective term and campus", () => {
  const result = searchHistorySnapshot(
    new URLSearchParams(
      "q=math&course=old&focusSection=123&ratingInstructor=someone.1&cursor=private",
    ),
    "1268",
  );
  assert.deepEqual(result, {
    kind: "search",
    title: "math",
    context: "1268 · col",
    href: "/?q=math&term=1268&campus=col&filters=1",
  });
  assert.equal(historyReplayHref(item), item.href + "&filters=1");
  assert.equal(
    searchHistorySnapshot(new URLSearchParams("filters=1"), "1268"),
    null,
  );
  assert.equal(
    searchHistorySnapshot(
      new URLSearchParams("q=test%40example.test&term=1268"),
    ),
    null,
  );
  assert.equal(
    searchHistorySnapshot(new URLSearchParams("component=lab"), "1268").href,
    "/?term=1268&campus=col&component=lab&filters=1",
  );
});

test("localized activity distinguishes terms, campuses, field clauses, daytime and sort", () => {
  const q = 'calculus instructor:"Sam Field"';
  const entry = {
    ...item,
    title: q,
    href:
      "/?" +
      new URLSearchParams({
        q,
        term: "1272",
        campus: "mns",
        evening: "Daytime",
        sort: "-catalogNumber",
      }),
  };
  assert.deepEqual(historyDescription(entry, "en"), {
    title: "calculus",
    context: "Spring 2027 · Mansfield",
    details:
      "Instructor Sam Field · " +
      facetLabels.evening[0] +
      " Daytime · Course number ↓",
  });
  assert.deepEqual(historyDescription(entry, "zh"), {
    title: "calculus",
    context: "2027 春季 · 曼斯菲尔德",
    details:
      "教师 Sam Field · " + facetLabels.evening[1] + " Daytime · 课程编号降序",
  });
});

test("a search without a resolved term cannot become a replayable history entry", () => {
  const filters = new URLSearchParams("component=lab&filters=1");
  assert.equal(searchHistorySnapshot(filters), null);
  assert.equal(searchHistorySnapshot(new URLSearchParams("q=calculus")), null);
  assert.equal(
    searchHistorySnapshot(filters, "1268").href,
    "/?term=1268&campus=col&component=lab&filters=1",
  );
});
