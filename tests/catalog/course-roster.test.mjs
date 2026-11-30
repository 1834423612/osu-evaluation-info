import assert from "node:assert/strict";
import test from "node:test";
import {
  createCourseRosterStore,
  COURSE_ROSTER_TTL,
} from "../../src/lib/catalog/course-roster-store.ts";
import { course } from "../ui-review/catalog-fixtures.mjs";

const url =
  "/api/catalog/course?subject=MATH&catalog=1151&term=1268&campus=col";
const memory = () => {
  const records = new Map();
  return {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  };
};
const response = (value = course) =>
  Response.json({
    course: value,
    sourceMode: "mirror",
    snapshotAt: "2026-11-23T16:00:00Z",
  });

test("a roster survives reload with every meeting, independent of scores and live seats", async () => {
  const storage = memory();
  let at = Date.now();
  const store = () =>
    createCourseRosterStore(
      async () => response(),
      () => storage,
      () => at,
    );
  const result = await store().read(url, new AbortController().signal);
  assert.equal(result.course.evaluation.status, "available");
  const hit = store().get(url);
  assert.equal(hit.source.mode, "mirror");
  assert.deepEqual(
    hit.course.sections[0].meetings,
    course.sections[0].meetings,
  );
  assert.equal(hit.course.sections[0].enrollmentTotal, null);
  assert.equal(hit.course.evaluation, undefined);
  assert.equal(store().get(url.replace("1268", "1272")), null);
  at += COURSE_ROSTER_TTL;
  assert.equal(store().get(url), null);
});

test("concurrent subscribers share the live lookup, and abandoning one leaves the other intact", async () => {
  const storage = memory();
  let resolve, began;
  const started = new Promise((done) => {
    began = done;
  });
  let calls = 0;
  const store = createCourseRosterStore(
    async (_, { signal }) => {
      calls++;
      began(signal);
      return new Promise((done) => {
        resolve = done;
      });
    },
    () => storage,
  );
  const reader = new AbortController();
  const first = store.read(url, reader.signal);
  const second = store.read(url, new AbortController().signal);
  const upstream = await started;
  reader.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(upstream.aborted, false);
  resolve(response());
  await second;
  assert.equal(calls, 1);
  assert.equal(store.get(url).course.sections.length, course.sections.length);
});

test("a failed or partial lookup never displaces a complete preview", async () => {
  const storage = memory();
  const outcomes = [
    response(),
    new Response(null, { status: 503 }),
    response({ ...course, sections: [], sectionsPartial: true }),
  ];
  const store = createCourseRosterStore(
    async () => outcomes.shift(),
    () => storage,
  );
  const read = () => store.read(url, new AbortController().signal);
  await read();
  await assert.rejects(read());
  assert.equal((await read()).course.sectionsPartial, true);
  assert.equal(store.get(url).course.sections.length, course.sections.length);
});
