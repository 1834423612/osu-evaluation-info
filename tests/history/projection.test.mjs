import test from "node:test";
import assert from "node:assert/strict";
import { readOfferingHistory as read } from "../../src/lib/history/reader.ts";

const q = { campus: "COL", codes: ["TEST 1100"] };
function fixture({ size = 1, hook = async () => {} } = {}) {
  const state = { active: 0, facts: 0, connects: 0, version: 1 };
  const pool = {
    async connect() {
      state.connects++;
      await hook("connect");
      state.active++;
      return {
        release() {
          state.active--;
        },
        async query(sql, args) {
          if (sql.includes("BEGIN ISOLATION")) {
            await hook("metadata");
            return [
              {
                rows: [
                  {
                    revision: state.version,
                    cache_ok: true,
                    cache_role: "fixture",
                  },
                ],
              },
            ];
          }
          if (sql.includes(".snapshot_versions"))
            return { rows: [{ complete: true, run_id: "publish" }] };
          if (sql.includes(".catalog_heads")) {
            await hook("stock");
            return {
              rows: [
                {
                  code: "TEST 1100",
                  kind: "catalog",
                  term: "1268",
                  course_id: "4",
                  offering: "1",
                  career: "UGRD",
                  n: 1,
                },
              ],
            };
          }
          if (sql.includes(".enrollment")) {
            state.facts++;
            await hook("facts");
            return {
              rows: Array.from({ length: size }, () => ({
                code: args[0][0],
                term: "1268",
                pos: 1,
              })),
            };
          }
          if (sql === "COMMIT" || sql === "ROLLBACK") {
            await hook(sql);
            return { rows: [] };
          }
          throw Error("unexpected SQL");
        },
      };
    },
  };
  return { pool, state };
}

test("empty projections: 31/32 retained, oldest insertion evicted on 33", async () => {
  const { pool, state } = fixture({ size: 0 });
  const load = (i) => read(pool, { ...q, codes: ["TEST " + (1100 + i)] });
  for (let i = 0; i < 31; i++) await load(i);
  await load(0);
  assert.equal(state.facts, 31);
  await load(31);
  await load(0);
  assert.equal(state.facts, 32);
  await load(32);
  await load(1);
  assert.equal(state.facts, 33);
  await load(0);
  assert.equal(state.facts, 34);
});
for (const size of [23999, 24000, 24001])
  test("projection budget " + size, async () => {
    const { pool, state } = fixture({ size });
    await read(pool, q);
    await read(pool, q);
    assert.equal(state.facts, size > 24000 ? 2 : 1);
    await read(pool, { ...q, codes: ["TEST 2111"] });
    await read(pool, q);
    assert.equal(state.facts, size > 24000 ? 4 : 3);
  });
test("key dimensions, publication updates and identity are checked on every request", async () => {
  const { pool, state } = fixture();
  const variants = [
    {},
    { campus: "MRN" },
    { from: "1208" },
    { through: "1268" },
    { detail: true },
    { latestBefore: "1272" },
    { career: "UGRD" },
    { excludeInferred: true },
    { asOf: "2099-01-01T00:00:00Z" },
    { publication: "publish" },
  ];
  for (const [i, variant] of variants.entries()) {
    const req = { ...q, ...variant };
    assert.deepEqual(await read(pool, req), await read(pool, req));
    assert.equal(state.facts, i + 1);
  }
  const match = (courseId, offering) =>
    read(pool, {
      ...q,
      career: "UGRD",
      through: "1268",
      identities: [{ code: q.codes[0], courseId, offering }],
    }).then((r) => r.courses[0].identity);
  assert.equal(await match("4", "1"), "matched");
  assert.equal(await match("4", "2"), "conflict");
  assert.equal(await match("5", "1"), "conflict");
  assert.equal(await match("4", "1"), "matched");
  const before = await read(pool, q);
  state.version++;
  assert.notEqual((await read(pool, q)).version, before.version);
  assert.equal(state.facts, variants.length + 2);
});
test("equivalent permutations reuse facts without reordering the public response", async () => {
  const { pool, state } = fixture();
  const a = "TEST 1100",
    b = "TEST 2111";
  for (const codes of [
    [b, a, b],
    [a, b],
    [b, a],
  ]) {
    const response = await read(pool, { ...q, codes });
    assert.deepEqual(
      response.courses.map((c) => c.code),
      [...new Set(codes)],
    );
  }
  assert.equal(state.facts, 1);
});
for (const same of [false, true])
  test(
    "concurrent cold commits retain each distinct projection, same=" + same,
    async () => {
      const gate = Promise.withResolvers();
      let arrivals = 0;
      const { pool, state } = fixture({
        hook: async (stage) => {
          if (stage === "facts") {
            if (++arrivals === 2) gate.resolve();
            await gate.promise;
          }
        },
      });
      const b = same ? q : { ...q, campus: "LMA" };
      await Promise.all([read(pool, q), read(pool, b)]);
      assert.equal(
        state.facts,
        2,
        "each initial snapshot must decide independently",
      );
      await read(pool, q);
      await read(pool, b);
      assert.equal(state.facts, 2);
      assert.equal(state.active, 0);
    },
  );
for (const phase of [
  "before",
  "connect",
  "metadata",
  "stock",
  "facts",
  "COMMIT",
  "past",
])
  test("abort at " + phase + " leaves no cached projection", async () => {
    const controller = new AbortController();
    const trace = [];
    const { pool, state } = fixture({
      hook: async (step) => {
        trace.push(step);
        if (step === phase || (phase === "past" && step === "COMMIT"))
          controller.abort();
      },
    });
    if (phase === "before") controller.abort();
    await assert.rejects(
      read(
        pool,
        phase === "past" ? { ...q, asOf: "2001-01-01T00:00:00Z" } : q,
        controller.signal,
      ),
      { name: "AbortError" },
    );
    if (phase === "before") assert.equal(state.connects, 0);
    if (phase === "metadata" || phase === "stock") assert.equal(state.facts, 0);
    if (phase === "facts") assert(!trace.includes("COMMIT"));
    if (phase === "COMMIT" || phase === "past")
      assert(!trace.includes("ROLLBACK"));
    const n = state.facts;
    await read(pool, q);
    assert.equal(state.facts, n + 1);
    assert.equal(state.active, 0);
  });
test("failed commit cannot publish data or strand a connection", async () => {
  let fail = true;
  const { pool, state } = fixture({
    hook: async (stage) => {
      if (stage === "COMMIT" && fail) throw Error("connection lost");
    },
  });
  await assert.rejects(read(pool, q), /connection lost/);
  fail = false;
  await read(pool, q);
  assert.equal(state.active, 0);
  assert.equal(state.facts, 2);
});
