import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./reference-fixtures.mjs";
import {
  solveReference,
  studySnapshot,
  completionImpact,
} from "../../src/lib/planning/reference-solver.ts";
import * as client from "../../src/components/planning/study-worker-client.ts";
import { studyStamp } from "../../src/lib/planning/study-session.ts";
import { probeRisks } from "../../src/lib/planning/study-risk.ts";
import {
  studyJobKey,
  readStudyJob,
  readStudyReply,
} from "../../src/lib/planning/study-job.ts";

const inputFor = () => fixture({ children: ["MATH 1151"] });
function control(t) {
  const workers = [];
  const saved = globalThis.Worker;
  t.after(() => {
    if (saved) globalThis.Worker = saved;
    else delete globalThis.Worker;
  });
  globalThis.Worker = class {
    stops = 0;
    constructor() {
      workers.push(this);
    }
    postMessage(data) {
      this.input = structuredClone(data);
    }
    terminate() {
      this.stops++;
    }
    send(result, fields = {}) {
      const { type, key, publication, jobId } = this.input;
      this.onmessage({
        data: { type, key, publication, jobId, ok: true, result, ...fields },
      });
    }
  };
  return workers;
}

test("same-input retry rejects an earlier job's reply even if the catalog and snapshot match", async (t) => {
  const workers = control(t),
    input = inputFor();
  const first = new AbortController();
  const a = client.runStudyWorker(input, first.signal);
  const old = workers[0];
  const late = old.onmessage;
  first.abort();
  await assert.rejects(a, /^Error: aborted$/);
  assert.equal(old.stops, 1);
  const b = client.runStudyWorker(input, new AbortController().signal);
  const result = solveReference(input);
  const w = workers[1];
  w.send(result, { jobId: old.input.jobId });
  await assert.rejects(b, /^Error: invalid$/);
  assert.equal(w.stops, 1);
  late({ data: { ok: false, error: "stack and private detail" } });
  assert.equal(old.stops, 1);
  assert.ok(w.input.jobId > old.input.jobId);
  assert.equal(w.input.key, studySnapshot(input));
});

test("only a valid typed solve result can replace the last preview", async (t) => {
  const workers = control(t),
    input = inputFor();
  const execute = () =>
    client.runStudyWorker(input, new AbortController().signal);
  const result = solveReference(input);
  for (const wrong of [
    { type: "timing" },
    { publication: "stale" },
    { key: "stale" },
    { jobId: 0 },
    { ok: 1 },
    { ok: false, error: "private stack" },
    { result: { ...result, picks: null } },
    { result: { ...result, terms: [{}] } },
    { result: { ...result, report: null } },
    { result: { ...result, publication: "wrong" } },
  ]) {
    const task = execute();
    const w = workers.at(-1);
    w.send(result, wrong);
    await assert.rejects(task, /^Error: invalid$/);
    assert.equal(w.stops, 1);
  }
  const task = execute();
  workers.at(-1).send(result);
  assert.deepEqual(await task, result);
  assert.equal(workers.at(-1).stops, 1);
});

test("changed edits during a job and replies from an old worker protocol are rejected", async (t) => {
  const workers = control(t),
    input = inputFor();
  const result = solveReference(input);
  const execute = () =>
    client.runStudyWorker(input, new AbortController().signal);
  const old = execute();
  workers.at(-1).onmessage({ data: { ok: true, result } });
  await assert.rejects(old, /^Error: invalid$/);
  const task = execute();
  input.options.adjustments = [
    { kind: "draft", code: "MATH 1151", term: "1278" },
  ];
  workers.at(-1).send(result);
  await assert.rejects(task, /^Error: invalid$/);
});

test("zero budget and pre-cancelled jobs start no workers, errors are bounded and listeners detach", async (t) => {
  const workers = control(t),
    input = inputFor(),
    c = new AbortController();
  const task = client.runStudyWorker(input, c.signal);
  const w = workers[0];
  w.onerror({ message: "personal plan" });
  await assert.rejects(task, /^Error: worker$/);
  c.abort();
  assert.equal(w.stops, 1);
  await assert.rejects(
    client.runStudyWorker(input, c.signal),
    /^Error: aborted$/,
  );
  await assert.rejects(
    client.runStudyWorker(input, new AbortController().signal, 0),
    /^Error: timeout$/,
  );
  assert.equal(workers.length, 1);
});

test("two same-input requests resolve in reverse order without leaking a delayed error or closing the wrong worker", async (t) => {
  const workers = control(t),
    input = inputFor(),
    preview = solveReference(input);
  const first = client.runStudyWorker(input, new AbortController().signal);
  const second = client.runStudyWorker(input, new AbortController().signal);
  const [older, newer] = workers;
  newer.send(preview);
  assert.deepEqual(await second, preview);
  assert.equal(older.stops, 0);
  const { type, jobId, publication, key } = newer.input;
  older.onmessage({
    data: { type, jobId, publication, key, ok: false, error: "timeout" },
  });
  await assert.rejects(first, /^Error: invalid$/);
  assert.equal(newer.stops, 1);
  assert.equal(older.stops, 1);
});

test("risk messages bind the assignment and event, reject stale or malformed results, and retain the caller's budget", async (t) => {
  const workers = control(t),
    input = inputFor(),
    preview = solveReference(input);
  const request = {
    event: { kind: "missed", code: "MATH 1151", term: "1272" },
  };
  const execute = () =>
    client.runStudyRisk(
      input,
      preview,
      new AbortController().signal,
      750,
      request,
    );
  const rows = probeRisks(input, preview, { request });
  assert.equal(rows.length, 1);
  const good = execute();
  const w = workers.at(-1);
  w.send(rows);
  assert.deepEqual(await good, rows);
  const conditional = execute();
  const branch = [{ ...rows[0], conditionalChain: true }];
  workers.at(-1).send(branch);
  assert.deepEqual(await conditional, branch);
  assert.equal(w.input.type, "risk");
  assert.equal(w.input.remainingMs, 750);
  assert.equal("deadline" in w.input, false);
  assert.equal(w.input.key, studyJobKey(w.input));
  assert.ok(readStudyJob(w.input));
  for (const mutate of [
    (x) => (x.request.extend = true),
    (x) => (x.request.event.term = "1278"),
    (x) => (x.preview.picks[0].term = "1278"),
    (x) => (x.input.options.heavyLimit = 6),
    (x) => (x.input.catalog.publication = "revoked"),
  ]) {
    const copy = structuredClone(w.input);
    mutate(copy);
    assert.notEqual(studyJobKey(copy), w.input.key);
    assert.equal(readStudyJob(copy), undefined);
  }
  for (const bad of [
    [],
    [...rows, ...rows],
    ...[
      { course: "MATH 2153" },
      { conditionalChain: "yes" },
      { event: "forceTerm" },
      { key: "stale" },
      { latestCandidate: "2027" },
      { reason: "private error: text" },
      { validatedTerms: [null] },
      { outcome: "fake" },
      { provenDelayTerms: -1 },
      { extra: 1 },
    ].map((patch) => [{ ...rows[0], ...patch }]),
  ]) {
    const task = execute();
    workers.at(-1).send(bad);
    await assert.rejects(task, /^Error: invalid$/);
  }
});

test("forceTerm replies must identify both the scheduled occurrence and the requested destination", async (t) => {
  const workers = control(t),
    input = inputFor(),
    preview = solveReference(input);
  const request = {
    event: { kind: "forceTerm", code: "MATH 1151", term: "1278", to: "1278" },
  };
  const execute = (row) => {
    const task = client.runStudyRisk(
      input,
      preview,
      new AbortController().signal,
      750,
      request,
    );
    workers.at(-1).send([row]);
    return task;
  };
  const [row] = probeRisks(input, preview, { request });
  assert.equal(row.term, "1272");
  assert.equal(row.destinationTerm, "1278");
  assert.deepEqual(await execute(row), [row]);
  for (const patch of [
    { term: "1278" },
    { destinationTerm: "1282" },
    { destinationTerm: undefined },
  ])
    await assert.rejects(execute({ ...row, ...patch }), /^Error: invalid$/);
});

test("a newly keyed risk request cannot reuse a witness from a different assignment", () => {
  const input = inputFor();
  const preview = solveReference(input);
  preview.picks[0].term = "1278";
  const task = { type: "risk", input, preview };
  const job = {
    ...task,
    key: studyJobKey(task),
    jobId: 2,
    publication: input.catalog.publication,
    remainingMs: 100,
  };
  assert.equal(readStudyJob(job), undefined);
});

test("comparison is bound to its base assignment and catalog, validates each option and never accepts duplicate or malformed representatives", async (t) => {
  const workers = control(t),
    input = inputFor(),
    preview = solveReference(input);
  const start = () =>
    client.runStudyComparison(
      input,
      preview,
      new AbortController().signal,
      1765,
    );
  const option = {
    scenarioId: studyStamp(
      preview.picks
        .map((p) => [
          p.code,
          p.term,
          p.campus ?? null,
          p.credits,
          p.estimatedHours ?? null,
        ])
        .sort(),
    ),
    preview,
    objectives: ["timing", "regional", "work"],
    declaredChanges: [],
    metrics: { visits: 0, lastWindows: 0, peak: 3, unknown: 0, workdays: 3 },
  };
  const result = { options: [option], limited: false, reason: "same" };
  const task = start();
  const w = workers[0];
  w.send(result);
  assert.deepEqual(await task, result);
  assert.equal(w.input.type, "compare");
  assert.equal(w.input.remainingMs, 1765);
  assert.equal(w.input.key, studyJobKey(w.input));
  const preferred = client.runStudyComparison(
    input,
    preview,
    new AbortController().signal,
    1500,
    option.scenarioId,
  );
  const second = workers.at(-1);
  const noLabel = {
    ...option,
    objectives: [],
    metrics: {
      ...option.metrics,
      workdays: null,
      lastWindows: null,
      missing: 1,
      approvals: 1,
      deviation: 2.17,
    },
  };
  second.send({
    ...result,
    reason: "incomplete",
    limited: true,
    options: [noLabel],
  });
  assert.deepEqual((await preferred).options, [noLabel]);
  assert.equal(second.input.preferred, option.scenarioId);
  assert.notEqual(second.input.key, w.input.key);
  const partial = start();
  workers.at(-1).send({ options: [], reason: "incomplete", limited: true });
  assert.deepEqual((await partial).options, []);
  const stale = structuredClone(w.input);
  stale.preview.picks[0].term = "1278";
  assert.notEqual(studyJobKey(stale), w.input.key);
  assert.equal(readStudyJob(stale), undefined);
  for (const change of [
    (o) => (o.scenarioId = studyStamp("other")),
    (o) => (o.preview.key = "stale"),
    (o) => (o.preview.publication = "stale"),
    (o) => (o.preview.picks[0].credits = 12),
    (o) => (o.objectives = ["timing", "timing"]),
    (o) => (o.objectives = ["unknown"]),
    (o) => (o.metrics.unknown = -1),
    (o) => (o.metrics.workdays = 7),
    (o) => (o.metrics.workdays = null),
    (o) => (o.metrics.lastWindows = null),
    (o) => (o.metrics.deviation = -1),
    (o) => (o.metrics.approvals = 0.5),
    (o) => (o.preview.blockedByExisting = true),
    (o) => (o.declaredChanges = [1]),
  ]) {
    const bad = structuredClone(result);
    change(bad.options[0]);
    const next = start();
    workers.at(-1).send(bad);
    await assert.rejects(next, /^Error: invalid$/);
  }
  for (const bad of [
    { ...result, options: [option, option], reason: "distinct" },
    { ...result, options: [] },
    { ...result, reason: "private" },
  ]) {
    const next = start();
    workers.at(-1).send(bad);
    await assert.rejects(next, /^Error: invalid$/);
  }
});
test("timing responses are checked against their requested course and term index", async (t) => {
  const workers = control(t),
    input = inputFor();
  const timing = { code: "MATH 1151", at: 0 };
  const result = completionImpact(input, timing.code, timing.at);
  const execute = () =>
    client.runTimingWorker(input, timing, new AbortController().signal);
  for (const wrong of [
    { at: 1 },
    { code: "other" },
    { changed: [1] },
    { current: {} },
    { later: null },
  ]) {
    const task = execute();
    workers.at(-1).send({ ...result, ...wrong });
    await assert.rejects(task, /^Error: invalid$/);
  }
  const task = execute();
  workers.at(-1).send(result);
  assert.deepEqual(await task, result);
});

test("the actual worker honors old calls and echoes the typed identity without carrying private exceptions", async (t) => {
  const previous = globalThis.self;
  const replies = [];
  globalThis.self = {
    postMessage: (reply) => replies.push(structuredClone(reply)),
  };
  t.after(() => {
    if (previous) globalThis.self = previous;
    else delete globalThis.self;
  });
  await import("../../src/components/planning/study.worker.ts");
  const input = inputFor(),
    preview = solveReference(input),
    timing = { code: "MATH 1151", at: 0 };
  const send = (data) => {
    self.onmessage({ data: structuredClone(data) });
    assert.equal(replies.length, 1);
    return replies.pop();
  };
  assert.deepEqual(send(input), { ok: true, result: preview });
  assert.deepEqual(send({ input, timing }), {
    ok: true,
    key: studySnapshot(input),
    result: completionImpact(input, timing.code, timing.at),
  });
  for (const task of [
    { type: "solve", input },
    { type: "timing", input, timing },
    { type: "risk", input, preview },
    { type: "compare", input, preview },
  ]) {
    const job = {
      ...task,
      jobId: 24,
      key: studyJobKey(task),
      publication: input.catalog.publication,
      remainingMs: 1500,
    };
    const reply = send(job);
    assert.equal(readStudyReply(job, reply)?.ok, true, job.type);
    if (job.type === "risk") {
      // This worker starts late under load. Module startup and decoding have
      // already consumed the entire automatic analysis budget.
      const clock = t.mock.method(performance, "now", () => 1550);
      try {
        const late = send(job);
        assert.equal(readStudyReply(job, late)?.ok, true);
        assert.ok(late.result.length);
        assert.equal(late.result[0].outcome, "incomplete");
        assert.equal(late.result[0].provenDelayTerms, null);
        assert.equal(late.result[0].reason, "budget");
      } finally {
        clock.mock.restore();
      }
    }
    for (const bad of [
      { remainingMs: Infinity },
      { remainingMs: -1 },
      { remainingMs: 40001 },
      { type: task.type === "compare" ? "risk" : "compare" },
      { key: "other" },
      { publication: "old" },
      { stray: 1 },
    ]) {
      const failure = send({ ...job, ...bad });
      assert.equal(failure.ok, false);
      assert.equal(failure.error, "invalid");
      assert.equal(failure.jobId, job.jobId);
    }
  }
  const task = {
    type: "timing",
    input,
    timing: { code: "private unmatched", at: 0 },
  };
  const identity = {
    jobId: 74,
    key: studyJobKey(task),
    publication: input.catalog.publication,
    type: "timing",
  };
  const error = send({ ...task, ...identity, remainingMs: 500 });
  assert.deepEqual(error, { ...identity, ok: false, error: "worker" });
});

test("client timeout, broken message channel and postMessage exceptions always release the worker", async (t) => {
  const workers = control(t),
    input = inputFor();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const execute = () =>
    client.runStudyWorker(input, new AbortController().signal, 90000);
  const task = execute();
  assert.equal(workers[0].input.remainingMs, 40000);
  t.mock.timers.tick(45000);
  await assert.rejects(task, /^Error: timeout$/);
  const broken = execute();
  workers[1].onmessageerror({ data: "private" });
  await assert.rejects(broken, /^Error: worker$/);
  globalThis.Worker.prototype.postMessage = () => {
    throw Error("private stack");
  };
  await assert.rejects(execute(), /^Error: worker$/);
  assert.deepEqual(
    workers.map((w) => w.stops),
    [1, 1, 1],
  );
});
