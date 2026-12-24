import { test } from "node:test";
import assert from "node:assert/strict";
import { course, preferences } from "./oracle/sections.mjs";
import { simulateSchedule } from "../../src/lib/planning/simulation.ts";
import { runSimulation } from "../../src/lib/planning/simulation-client.ts";
import { readSimulation } from "../../src/lib/planning/simulation-protocol.ts";

test("repeated meeting numbers can be normalized during a worker round trip", () => {
  const courses = [course(1, [[0]])];
  const rows = courses[0].sections[0].meetings;
  rows.push(structuredClone(rows[0]));
  const input = {
    generation: 1,
    fingerprint: "roundtrip",
    courses,
    fixed: {},
    preferences,
    context: {},
  };
  assert.ok(
    readSimulation(
      { ...input, result: simulateSchedule(courses, {}, preferences) },
      input,
    ),
  );
});
test("worker reply includes workload, evidence, and unchanged class contents", () => {
  const courses = [course(1, [[0]]), course(2, [[1]])];
  const input = {
    generation: 1,
    fingerprint: "test",
    courses,
    fixed: {},
    context: {},
    preferences,
  };
  const good = { ...input, result: simulateSchedule(courses, {}, preferences) };
  assert.ok(readSimulation(good, input));
  for (const change of [
    (r) => delete r.metrics,
    (r) => delete r.alternatives[0].metrics,
    (r) => delete r.alternatives[0].evidence,
    (r) => (r.choices[0].sections[0].campusCode = "WST"),
    (r) => (r.choices[0].sections[0].meetings[0].days = [1]),
    (r) => (r.alternatives[0].metrics.daily = []),
  ]) {
    const bad = structuredClone(good);
    change(bad.result);
    assert.equal(readSimulation(bad, input), null);
  }
});

test("stale generations, edits and publications cannot replace the active preview, cancellation terminates", async (t) => {
  const workers = [];
  class Worker {
    constructor() {
      workers.push(this);
    }
    postMessage(input) {
      this.input = input;
    }
    terminate() {
      this.stopped = true;
    }
  }
  const saved = globalThis.Worker;
  t.after(() => {
    if (saved) globalThis.Worker = saved;
    else delete globalThis.Worker;
  });
  globalThis.Worker = Worker;
  const cs = [course(1, [[0]])],
    controller = new AbortController();
  const execute = () =>
    runSimulation(cs, {}, preferences, controller.signal, "release-1");
  const first = execute();
  controller.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.ok(workers[0].stopped);
  for (const field of ["generation", "fingerprint", "publication", "result"]) {
    const pending = runSimulation(
      cs,
      {},
      preferences,
      new AbortController().signal,
      "release-1",
    );
    const w = workers.at(-1);
    w.onmessage({
      data: {
        ...w.input,
        result: simulateSchedule(cs, {}, preferences),
        [field]: "stale",
      },
    });
    await assert.rejects(pending);
    assert.ok(w.stopped);
  }
});
