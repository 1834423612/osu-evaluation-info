import test from "node:test";
import assert from "node:assert/strict";
import { readReference } from "../../src/lib/planning/reference-http.ts";
const get = (query, reader) =>
  readReference(
    new Request("https://example.test/api/planning/reference?" + query),
    () => reader,
  );
test("history accepts only bounded public dimensions and rejects extra or duplicate keys before opening the pool", async () => {
  const query = "view=history&campus=COL&career=UGRD&page=0";
  let opened = 0;
  for (const bad of [
    ...[
      "program=44",
      "version=1",
      "term=1278",
      "code=CSE",
      "grade=A",
      "forecast=1",
      "page=0",
      "campus=COL",
      "view=history",
      "asOf=2026",
      "years=40",
    ].map((s) => query + "&" + s),
    ...["-1", "+1", "00", "1.5", "%201", "128", "9999999999", ""].map(
      (s) => query.slice(0, -1) + s,
    ),
    query.replace("&page=0", ""),
    query.replace("COL", "col"),
    query.replace("UGRD", "constructor"),
    query.replace("UGRD", "ALL"),
  ]) {
    const response = await readReference(
      new Request("https://example.test/?" + bad),
      () => {
        opened++;
        throw Error("opened");
      },
    );
    assert.equal(response.status, 400, bad);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal(opened, 0);
  for (const page of [0, 127]) {
    const args = [];
    const response = await get(query.slice(0, -1) + page, {
      history: async (...scope) => {
        args.push(scope);
        return {
          campus: "COL",
          career: "UGRD",
          publication: "run-1",
          asOf: "2026-09-20T00:00:00Z",
          version: "a".repeat(64),
          page,
          nextPage: null,
          terms: [
            {
              term: "1268",
              complete: true,
              publishedAt: "2026-09-01T00:00:00Z",
            },
          ],
          entries: [
            {
              term: "1268",
              code: "CSE 2221",
              courseId: "1",
              offering: "1",
              title: "Software",
              state: "offered",
              credits: 3,
            },
          ],
        };
      },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(args, [["COL", "UGRD", page]]);
    assert.equal((await response.json()).page, page);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});
test("history never echoes private error details or fields added by a reader", async () => {
  for (const history of [
    async () => {
      throw Error("private database host");
    },
    async () => ({
      campus: "COL",
      career: "UGRD",
      publication: "run",
      asOf: "2026-09-20T00:00:00Z",
      version: "a".repeat(64),
      page: 0,
      nextPage: null,
      terms: [
        { term: "1268", complete: true, publishedAt: "2026-09-01T00:00:00Z" },
      ],
      entries: [],
      private: "private account",
    }),
  ]) {
    const response = await get("view=history&campus=COL&career=UGRD&page=0", {
      history,
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { error: "reference_unavailable" });
  }
});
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
