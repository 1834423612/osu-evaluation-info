import test from "node:test";
import assert from "node:assert/strict";
import { readReference } from "../../src/lib/planning/reference-http.ts";
const get = (query, reader) =>
  readReference(
    new Request("https://example.test/api/planning/reference?" + query),
    () => reader,
  );
test("the public reference API validates view, context and cardinality before touching the pool", async () => {
  let calls = 0;
  const reader = new Proxy(
    {},
    {
      get() {
        calls++;
        throw Error("touched");
      },
    },
  );
  for (const q of [
    "",
    "view=tree&program=1",
    "view=tree&program=-1&version=8",
    "view=tree&program=3&version=4&version=2",
    "view=sample&example=Abc",
    "view=sample&example=abcdefabcdefabcdefabcdef&program=0",
    "view=index&account=0",
    "view=catalog&program=1&version=1&campus=unknown",
    "view=examples&progress=none",
    "view=index&view=index",
    "view=tree&version=9999999999999999&program=1",
  ]) {
    assert.equal((await get(q, reader)).status, 400, q);
  }
  assert.equal(calls, 0);
});
test("the public reference API caches generic content only and conceals internal failures", async () => {
  const key = "111222333444555666777888";
  const stub = {
    index: async () => ({ edition: "test" }),
    tree: async (...args) => args,
    offerings: async (...args) => args,
    sample: async (...args) => args,
    examples: async () => [],
  };
  for (const [q, data] of [
    ["view=index", { edition: "test" }],
    ["view=examples", []],
    ["view=tree&program=5&version=9", [5, 9]],
    ["view=sample&example=" + key, [key, null]],
    ["view=sample&example=" + key + "&program=5", [key, 5]],
    ["view=catalog&campus=MNS&program=5&version=9", [5, 9, "MNS"]],
  ]) {
    const response = await get(q, stub);
    assert.equal(response.status, 200, q);
    assert.deepEqual(await response.json(), data);
    assert.match(
      response.headers.get("cache-control"),
      q.includes("catalog") ? /no-store/ : /public/,
    );
  }
  for (const [error, status] of [
    ["not_found", 404],
    ["choose_program", 409],
    ["unresolved_version", 409],
    ["private host", 503],
  ]) {
    const res = await get("view=index", {
      index: async () => {
        throw Error(error);
      },
    });
    assert.equal(res.status, status);
    assert.match(res.headers.get("cache-control"), /no-store/);
    assert.doesNotMatch(await res.text(), /private host/);
  }
});
