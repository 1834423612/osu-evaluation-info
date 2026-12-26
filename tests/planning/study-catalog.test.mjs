import assert from "node:assert/strict";
import test from "node:test";
import { fixture, clause, course } from "./reference-fixtures.mjs";
import { readReference } from "../../src/lib/planning/reference-http.ts";
import {
  loadStudyCatalog,
  loadStudyHistory,
} from "../../src/lib/planning/study-catalog.ts";
import { campusIndex } from "../../src/lib/planning/study-campus.ts";
import { referenceEdition } from "../../src/lib/planning/reference-model.ts";

const major = "CSE 2123";
const support = "CSE 1223";
const theme = "WRITING 3300";
const terms = ["1268", "1272"];
function example() {
  const f = fixture(
    { children: [major] },
    {
      terms,
      [major]: { rules: [clause(course(support))], tags: [] },
    },
  );
  f.tree.program.title = "Unpublished local label";
  return f;
}

function row(campus, term, code = major) {
  return {
    campus,
    term,
    code,
    courseId: code,
    offering: "1",
    career: "Undergraduate",
    title: code + " title",
    status: "fixed",
    verifiedRules: true,
    credits: 3,
    min: 3,
    max: 3,
    fetchedAt: "2026-12-12T12:00:00Z",
    rules: code === major ? [clause(course(support))] : [],
    tags: code === theme ? ["T1", "H3"] : [],
  };
}

// Route every request through the actual public allowlist. Only the database
// and transport are synthetic, so an extra parameter fails the request.
function service(t, f, change = (data) => data) {
  const calls = [];
  const reader = {
    offerings: async (programId, versionId, campus) =>
      change({
        ...f.catalog,
        programId,
        versionId,
        campus,
        offerings: terms.map((term) => row(campus, term)),
      }),
    workload: async (campus, term, career) =>
      change({
        campus,
        term,
        career,
        edition: referenceEdition,
        publication: f.catalog.publication,
        offerings: [
          row(campus, term),
          row(campus, term, support),
          row(campus, term, theme),
        ],
      }),
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return readReference(
      new Request("https://example.invalid" + url, init),
      () => reader,
    );
  });
  return calls;
}
const signal = () => new AbortController().signal;

function historyInput() {
  const input = example();
  input.catalog.offerings.push(row("COL", "1268", "CSE 2221.01H"));
  input.options.forecast = true;
  input.options.start = "1272";
  input.options.count = 3;
  return input;
}
function historyPage(campus = "COL", page = 0, version = "a".repeat(64)) {
  return {
    campus,
    career: "UGRD",
    publication: "test-1",
    asOf: "2026-12-12T12:00:00Z",
    version,
    page,
    nextPage: null,
    terms: [
      { term: "1248", complete: false, publishedAt: null },
      { term: "1258", complete: true, publishedAt: "2025-09-21T00:00:00Z" },
    ],
    entries: [
      {
        code: "CSE 2221.01H",
        courseId: "9",
        offering: "1",
        title: "Software",
        state: "offered",
        credits: 3,
        term: "1258",
      },
    ],
  };
}
const pageOf = (url) => new URL(url, "https://example.test").searchParams;
function fullPage(campus = "COL", version) {
  const p = historyPage(campus, 0, version);
  p.nextPage = 1;
  p.entries = Array.from({ length: 2048 }, (_, i) => ({
    ...p.entries[0],
    code: "CSE " + (1000 + i),
    courseId: String(1000 + i),
  }));
  return p;
}
test("worker projection retains complete page metadata while filtering only by the public catalog of each campus", async () => {
  const input = historyInput();
  input.catalogs = [
    {
      ...input.catalog,
      campus: "MNS",
      offerings: [row("MNS", "1268", "MATH 1151")],
    },
  ];
  const calls = [];
  const result = await loadStudyHistory(input, signal(), async (url) => {
    const q = pageOf(url);
    calls.push([...q.keys()]);
    const campus = q.get("campus");
    const page = Number(q.get("page"));
    if (!page) return Response.json(fullPage(campus));
    const data = historyPage(campus, page);
    data.entries[0].code = "MATH 1151";
    return Response.json(data);
  });
  assert.ok(calls.every((keys) => keys.join() === "view,campus,career,page"));
  assert.equal(result.state, "ready");
  assert.deepEqual(
    result.pages.map((p) => [
      p.campus,
      p.page,
      p.nextPage,
      p.entries.map((e) => e.code),
    ]),
    [
      ["COL", 0, 1, ["CSE 2123"]],
      ["COL", 1, null, []],
      ["MNS", 0, 1, []],
      ["MNS", 1, null, ["MATH 1151"]],
    ],
  );
  for (const page of result.pages)
    assert.deepEqual(page.terms, historyPage().terms);
  assert.ok(
    JSON.stringify(result).length < JSON.stringify(fullPage()).length / 50,
  );
});
test("discarding irrelevant entries never conceals a repeated identity or a reversed cross-page boundary", async () => {
  for (const [code, courseId] of [
    ["MATH 2100", "1000"],
    ["CSE 1001", "999999"],
  ]) {
    const result = await loadStudyHistory(
      historyInput(),
      signal(),
      async (url) => {
        if (pageOf(url).get("page") === "0") return Response.json(fullPage());
        const next = historyPage("COL", 1);
        Object.assign(next.entries[0], { code, courseId });
        return Response.json(next);
      },
    );
    assert.deepEqual(result, { state: "unavailable", version: "", pages: [] });
  }
});
test("optional history has one time limit and aborts sibling fetches without cancelling the base preview", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const input = historyInput();
  input.catalogs = [{ ...input.catalog, campus: "MNS" }];
  const controller = new AbortController();
  let stopped = 0;
  const pending = loadStudyHistory(
    input,
    controller.signal,
    (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener(
          "abort",
          () => {
            stopped++;
            reject(init.signal.reason);
          },
          { once: true },
        );
      }),
  );
  t.mock.timers.tick(8000);
  assert.deepEqual(await pending, {
    state: "unavailable",
    version: "",
    pages: [],
  });
  assert.equal(stopped, 2);
  assert.ok(!controller.signal.aborted);
});
test("history fetches only for future forecast windows and sends only public campus, career and page", async () => {
  const input = historyInput();
  let calls = 0;
  const transport = async (url, init) => {
    calls++;
    assert.equal(
      url,
      "/api/planning/reference?view=history&campus=COL&career=UGRD&page=0",
    );
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.method, "GET");
    assert.equal(init.body, undefined);
    return readReference(
      new Request("https://example.test" + url, init),
      () => ({
        history: async (campus, career, page) => historyPage(campus, page),
      }),
    );
  };
  input.options.forecast = false;
  assert.equal(await loadStudyHistory(input, signal(), transport), undefined);
  input.options.forecast = true;
  input.options.count = 1;
  assert.equal(await loadStudyHistory(input, signal(), transport), undefined);
  assert.equal(calls, 0);
  input.options.count = 3;
  const before = structuredClone(input);
  assert.deepEqual(await loadStudyHistory(input, signal(), transport), {
    state: "ready",
    version: "a".repeat(64),
    pages: [historyPage()],
  });
  assert.equal(calls, 1);
  assert.deepEqual(input, before);
});

test("version drift restarts at page zero once, with no stale rows and no retry loop", async () => {
  for (const persistent of [false, true]) {
    const calls = [];
    const result = await loadStudyHistory(
      historyInput(),
      signal(),
      async (url) => {
        const page = Number(pageOf(url).get("page"));
        calls.push(page);
        const version = (
          calls.length === 1 || (persistent && page === 0) ? "a" : "b"
        ).repeat(64);
        const data = page
          ? historyPage("COL", page, version)
          : fullPage("COL", version);
        if (page) data.entries[0].code = "MATH 1151";
        return Response.json(data);
      },
    );
    assert.deepEqual(calls, [0, 1, 0, 1]);
    assert.equal(result.state, persistent ? "unavailable" : "ready");
    assert.equal(result.pages.length, persistent ? 0 : 2);
    assert.ok(result.pages.every((p) => p.version === "b".repeat(64)));
  }
});
test("campus responses may arrive in reverse order, but they cannot mix versions or reorder public scope", async () => {
  for (const mixed of [true, false]) {
    const input = historyInput();
    input.catalogs = [{ ...input.catalog, campus: "MNS" }];
    let calls = 0;
    const result = await loadStudyHistory(input, signal(), async (url) => {
      calls++;
      const campus = pageOf(url).get("campus");
      if (campus === "COL")
        await new Promise((resolve) => setImmediate(resolve));
      return Response.json(
        historyPage(
          campus,
          0,
          (campus === "MNS" && mixed ? "c" : "a").repeat(64),
        ),
      );
    });
    assert.deepEqual(
      result.pages.map((p) => p.campus),
      mixed ? [] : ["COL", "MNS"],
    );
    assert.equal(result.state, mixed ? "unavailable" : "ready");
    assert.equal(calls, mixed ? 4 : 2);
  }
});
test("invalid scopes, historical identities, time cutoffs, partial pages and duplicates fail the entire batch", async () => {
  for (const mutate of [
    (p) => (p.page = 2),
    (p) => (p.career = "LAW"),
    (p) => (p.campus = "MNS"),
    (p) => (p.publication = "old"),
    (p) => (p.version = "bad"),
    (p) => (p.asOf = "2026-12-11T00:00:00Z"),
    (p) => (p.nextPage = 0),
    (p) => (p.nextPage = 2),
    (p) => (p.nextPage = 1),
    (p) => (p.terms[1].publishedAt = "2026-12-12T12:00:01Z"),
    (p) => (p.terms[1].publishedAt = null),
    (p) => (p.terms[0].term = "1242"),
    (p) => p.terms.push({ term: "1278", complete: false, publishedAt: null }),
    (p) => p.terms.push(p.terms[1]),
    (p) => p.terms.reverse(),
    (p) => (p.entries[0].term = "1248"),
    (p) => (p.entries[0].term = "1238"),
    (p) => (p.entries[0].state = "invented"),
    (p) => (p.entries[0].credits = -1),
    (p) => (p.entries[0].credits = null),
    (p) => (p.entries[0].code = "bad"),
    (p) => (p.entries[0].private = "private"),
    (p) => p.entries.push({ ...p.entries[0], code: "MATH 1151" }),
    (p) => p.entries.push({ ...p.entries[0], courseId: "7" }),
    (p) => (p.entries = Array(2049).fill(p.entries[0])),
  ]) {
    const page = historyPage();
    mutate(page);
    const result = await loadStudyHistory(historyInput(), signal(), async () =>
      Response.json(page),
    );
    assert.equal(result.state, "unavailable", String(mutate));
    assert.deepEqual(result.pages, []);
  }
});

test("only locally valid scopes can reach public history, with explicit LAW and empty terms preserved", async () => {
  const input = historyInput();
  let calls = 0;
  const load = async () => {
    return loadStudyHistory(input, signal(), async (url) => {
      calls++;
      const p = historyPage();
      p.career = pageOf(url).get("career");
      p.entries = [];
      return Response.json(p);
    });
  };
  const other = { ...input.catalog, campus: "MNS", publication: "old" };
  input.catalogs = [other];
  assert.equal((await load()).state, "unavailable");
  input.catalogs = [input.catalog];
  assert.equal((await load()).state, "unavailable");
  input.catalogs = [];
  input.tree.program.career = "private";
  assert.equal((await load()).state, "unavailable");
  assert.equal(calls, 0);
  Object.assign(input.tree.program, {
    career: "PROF",
    id: 1004,
    code: "LAW-JD",
  });
  input.catalog.programId = 1004;
  const valid = await load();
  assert.equal(valid.pages[0].career, "LAW");
  assert.equal(valid.pages[0].terms[0].complete, false);
  assert.equal(calls, 1);
});
test("offline, interrupted and cancelled history reads never change the current catalog or expose a partial batch", async () => {
  const input = historyInput(),
    before = structuredClone(input);
  for (const transport of [
    async () => {
      throw Error("offline");
    },
    async () => new Response("partial", { status: 206 }),
    async () => new Response("{"),
    async () => new Response(null, { status: 503 }),
  ])
    assert.deepEqual(await loadStudyHistory(input, signal(), transport), {
      state: "unavailable",
      version: "",
      pages: [],
    });
  const c = new AbortController();
  let calls = 0;
  const abort = async () => {
    calls++;
    c.abort();
    return Response.json(fullPage());
  };
  await assert.rejects(loadStudyHistory(input, c.signal, abort), {
    name: "AbortError",
  });
  await assert.rejects(loadStudyHistory(input, c.signal, abort), {
    name: "AbortError",
  });
  assert.equal(calls, 1);
  assert.deepEqual(input, before);
});

test("a fresh degree catalog joins whole public terms without duplicating a major offering or exposing personal context", async (t) => {
  const f = example();
  const calls = service(t, f);
  const loaded = await loadStudyCatalog(
    f.tree,
    "COL",
    ["MNS", "MNS", "COL"],
    signal(),
  );
  assert.deepEqual(
    loaded.catalogs.map((x) => x.campus),
    ["MNS"],
  );
  assert.equal(loaded.catalog.campus, "COL");
  const index = campusIndex({ ...f, ...loaded });
  for (const campus of ["COL", "MNS"]) {
    assert.equal(index.catalogs.get(campus).offerings.length, 6);
    for (const term of terms) {
      assert.deepEqual(index.at(major, term, campus).rules, [
        clause(course(support)),
      ]);
      assert.equal(index.at(support, term, campus).verifiedRules, true);
      assert.deepEqual(index.at(theme, term, campus).tags, ["T1", "H3"]);
    }
  }
  assert.deepEqual(
    calls.map((c) => c.url).sort(),
    [
      "/api/planning/reference?view=catalog&program=44&version=102&campus=COL",
      "/api/planning/reference?view=catalog&program=44&version=102&campus=MNS",
      ...["COL", "MNS"].flatMap((campus) =>
        terms.map(
          (term) =>
            "/api/planning/reference?view=workload&campus=" +
            campus +
            "&term=" +
            term +
            "&career=UGRD",
        ),
      ),
    ].sort(),
  );
  for (const { init } of calls) {
    assert.equal(init.method, "GET");
    assert.equal(init.body, undefined);
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.cache, "no-store");
    assert.equal(init.mode, "same-origin");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers, undefined);
  }
  f.catalog.publication = "next-run";
  const fresh = await loadStudyCatalog(f.tree, "COL", ["MNS"], signal());
  assert.equal(calls.length, 12);
  assert.equal(loaded.catalog.publication, "test-1");
  assert.equal(fresh.catalog.publication, "next-run");
});

test("invalid input cannot leak into public parameters", async (t) => {
  const f = example();
  const calls = service(t, f);
  for (const edit of [
    (tree) => {
      tree.edition = "stale";
    },
    (tree) => {
      tree.program.id = "private-note";
    },
    (tree) => {
      tree.version.id = 0;
    },
    (tree) => {
      tree.version.treeId = null;
    },
    (tree) => {
      tree.program.versions = [];
    },
    (tree) => {
      tree.program.career = "unsupported";
    },
  ]) {
    const tree = structuredClone(f.tree);
    edit(tree);
    await assert.rejects(
      loadStudyCatalog(tree, "COL", [], signal()),
      /catalog/,
    );
  }
  await assert.rejects(
    loadStudyCatalog(f.tree, "COL", ["personal-id"], signal()),
    /catalog/,
  );
  assert.equal(calls.length, 0);
});

test("a changed or incomplete publication fails the entire comparison", async (t) => {
  const f = example();
  let mutate;
  service(t, f, (data) => {
    if (data.campus === "MNS") mutate(data);
    return data;
  });
  const catalog = (edit) => (data) => {
    if (!data.term) edit(data);
  };
  const workload = (edit) => (data) => {
    if (data.term === "1272") edit(data);
  };
  for (const [reason, edit] of Object.entries({
    "catalog program": catalog((d) => {
      d.programId++;
    }),
    "catalog version": catalog((d) => {
      d.versionId++;
    }),
    "catalog campus": catalog((d) => {
      d.campus = "COL";
    }),
    "catalog edition": catalog((d) => {
      d.edition = "old";
    }),
    "catalog publication": catalog((d) => {
      d.publication = "another-run";
    }),
    "catalog published time": catalog((d) => {
      d.publishedAt = "2025-01-01T00:00:00Z";
    }),
    "catalog unavailable": catalog((d) => {
      d.status = "unavailable";
    }),
    "catalog term subset": catalog((d) => {
      d.terms = ["1268"];
      d.offerings = d.offerings.slice(0, 1);
    }),
    "catalog empty terms": catalog((d) => {
      d.terms = [];
    }),
    "catalog duplicate terms": catalog((d) => {
      d.terms = ["1268", "1268", "1272"];
    }),
    "catalog missing offering": catalog((d) => {
      d.offerings.pop();
    }),
    "catalog foreign row": catalog((d) => {
      d.offerings.push(row("MNS", "1268", support));
    }),
    "term publication": workload((d) => {
      d.publication = null;
    }),
    "term edition": workload((d) => {
      d.edition = "old";
    }),
    "term campus": workload((d) => {
      d.campus = "COL";
    }),
    "term ID": workload((d) => {
      d.term = "1268";
    }),
    "term career": workload((d) => {
      d.career = "PROF";
    }),
    "term missing rows": workload((d) => {
      delete d.offerings;
    }),
    "term missing major": workload((d) => {
      d.offerings.shift();
    }),
    "term wrong identity": workload((d) => {
      d.offerings[0].courseId = "other";
    }),
    "term divergent tags": workload((d) => {
      d.offerings[0].tags = ["CIV"];
    }),
    "term divergent prerequisites": workload((d) => {
      d.offerings[0].rules = [];
    }),
    "term duplicate row": workload((d) => {
      d.offerings.push(d.offerings[1]);
    }),
    "row campus": workload((d) => {
      d.offerings[1].campus = "COL";
    }),
    "row term": workload((d) => {
      d.offerings[1].term = "1268";
    }),
    "row career": workload((d) => {
      d.offerings[1].career = "Graduate";
    }),
    "row tag projection missing": workload((d) => {
      delete d.offerings[1].tags;
    }),
    "row malformed tags": workload((d) => {
      d.offerings[1].tags = ["T0"];
    }),
    "row malformed credits": workload((d) => {
      d.offerings[1].credits = "3";
    }),
    "row missing verification": workload((d) => {
      delete d.offerings[1].verifiedRules;
    }),
    "row missing rules": workload((d) => {
      delete d.offerings[1].rules;
    }),
    "row malformed rules": workload((d) => {
      d.offerings[1].rules = [{}];
    }),
    "row unverified prerequisites": workload((d) => {
      d.offerings[1].rules = [clause(course(major))];
      d.offerings[1].verifiedRules = false;
    }),
  })) {
    mutate = edit;
    await assert.rejects(
      loadStudyCatalog(f.tree, "COL", ["MNS"], signal()),
      /catalog/,
      reason,
    );
  }
});

test("all published terms must be safe, present and unique before any workload request", async (t) => {
  const f = example();
  const calls = service(t, f, (data) => ({ ...data, offerings: [] }));
  for (const bad of [
    ["private-id"],
    ["1268", "1268"],
    [],
    null,
    ["1276"],
    [1268],
  ]) {
    f.catalog.terms = bad;
    await assert.rejects(
      loadStudyCatalog(f.tree, "COL", [], signal()),
      /catalog/,
    );
  }
  assert.ok(calls.every((c) => c.url.includes("view=catalog")));
});

test("an empty published campus stays empty and an empty major subset keeps GE and ambiguous or unverified rows", async (t) => {
  const f = example();
  const calls = service(t, f, (d) => {
    if (d.campus === "MNS" || !d.term) return { ...d, offerings: [] };
    const variable = {
      ...row(d.campus, d.term, support),
      status: "variable",
      credits: null,
      max: 5,
      verifiedRules: false,
    };
    const ambiguous = {
      ...row(d.campus, d.term, theme),
      status: "ambiguous",
      credits: null,
    };
    return {
      ...d,
      offerings: [variable, ambiguous, { ...ambiguous, offering: "2" }],
    };
  });
  const loaded = await loadStudyCatalog(f.tree, "COL", ["MNS"], signal());
  assert.equal(calls.length, 6);
  assert.deepEqual(loaded.catalogs[0].offerings, []);
  assert.equal(loaded.catalog.offerings.length, 6);
  const index = campusIndex({ ...f, ...loaded });
  assert.equal(index.at(support, "1268", "COL").verifiedRules, false);
  assert.equal(index.at(theme, "1268", "COL"), null);
  assert.equal(index.at(theme, "1268", "MNS"), undefined);
});

test("a law program requests and accepts only its exact career", async (t) => {
  const f = example();
  Object.assign(f.tree.program, { id: 1004, code: "LAW-JD", career: "PROF" });
  const calls = service(t, f, (d) => ({
    ...d,
    offerings: d.offerings.map((r) => ({ ...r, career: "Law" })),
  }));
  const { catalog } = await loadStudyCatalog(f.tree, "COL", [], signal());
  assert.equal(catalog.offerings.length, 6);
  assert.equal(calls.filter((c) => c.url.includes("career=LAW")).length, 2);
});

test("failed transport, a partial HTTP body or a redirect never yields a partial result", async (t) => {
  const f = example();
  let response;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("view=catalog"))
      return Response.json({
        ...f.catalog,
        offerings: terms.map((term) => row("COL", term)),
      });
    if (url.includes("1268"))
      return Response.json({
        edition: referenceEdition,
        campus: "COL",
        career: "UGRD",
        term: "1268",
        publication: f.catalog.publication,
        offerings: [row("COL", "1268")],
      });
    return response();
  });
  for (const bad of [
    () => new Response(null, { status: 503 }),
    () => Response.json({}, { status: 206 }),
    () => Response.redirect("https://example.invalid/"),
    () => new Response("bad json"),
    () => {
      throw Error("network");
    },
  ]) {
    response = bad;
    await assert.rejects(loadStudyCatalog(f.tree, "COL", [], signal()));
  }
});

test("a cancellation stops pending reads without starting a later batch", async (t) => {
  const f = example();
  const controller = new AbortController();
  let started = 0;
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    started++;
    setImmediate(() => controller.abort());
    return new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      }),
    );
  });
  const compare = ["LMA", "MNS", "MRN", "NWK", "WST"];
  await assert.rejects(
    loadStudyCatalog(f.tree, "COL", compare, controller.signal),
    { name: "AbortError" },
  );
  assert.ok(started > 0 && started <= 3);
  const last = started;
  await assert.rejects(
    loadStudyCatalog(f.tree, "COL", compare, controller.signal),
    { name: "AbortError" },
  );
  assert.equal(started, last);
});
