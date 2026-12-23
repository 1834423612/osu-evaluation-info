import assert from "node:assert/strict";
import test from "node:test";
import { recoverSubject } from "../../scripts/catalog/reconcile-pages.mjs";
import {
  officialRequestContext,
  officialSearchPath,
} from "../../scripts/catalog/upstream.mjs";

const query = { term: "1264", subject: "animsci" };
const partition = {
  query,
  partition_key: "subject=animsci&term=1264",
  expected_sections: 3,
};
const base = {
  term_code: "1264",
  course_id: "11",
  offering_number: "1",
  subject: "ANIMSCI",
  catalog_number: "4999",
  campus_code: "COL",
};
const old = ["10", "11"].map((id) => ({
  ...base,
  class_number: id,
  data: { sessionCode: "1S" },
}));

function page(
  ids,
  { campus, pages = 1, total = ids.length, facets = true } = {},
) {
  return {
    totalItems: total,
    totalPages: pages,
    filters: facets
      ? [
          {
            slug: "campus",
            items: ["col", "wst"].map((key) => ({
              term: key,
              count: key === "col" ? 2 : 1,
              selected: campus === key,
            })),
          },
        ]
      : [],
    courses: [
      {
        course: {
          courseId: "11",
          offeringNumber: "1",
          subject: "ANIMSCI",
          catalogNumber: "4999",
          title: "Demo",
        },
        sections: ids.map((id) => ({
          termCode: "1264",
          classNumber: id,
          secCampus: id === "12" ? "WST" : "COL",
          enrollmentTotal: 3,
        })),
      },
    ],
  };
}
function repeated({ p, campus }) {
  if (campus) return page(campus === "col" ? ["10", "11"] : ["12"], { campus });
  return page(p === "1" ? ["10", "11"] : ["10"], { total: 3, pages: 2 });
}

// A single campus, one unclassified component and two complete sessions.
const graduate = {
  ...partition,
  query: { ...query, "academic-career": "grad", "catalog-number": "4xxx" },
};
function sessionPage(q) {
  const session = q["class-session"];
  const ids =
    session === "4ws" ? ["12"] : session || q.p === "1" ? ["10", "11"] : ["10"];
  const total = session ? ids.length : 3;
  const data = page(ids, { pages: session ? 1 : 2, total, facets: false });
  data.filters = [
    {
      slug: "academic-career",
      items: [{ term: "grad", count: total, selected: true }],
    },
    {
      slug: "catalog-number",
      items: [{ term: "4xxx", count: total, selected: true }],
    },
    { slug: "campus", items: [{ term: "col", count: total }] },
    {
      slug: "component",
      items: [
        { term: "ind", count: 1 },
        { term: "sem", count: 1 },
      ],
    },
    {
      slug: "class-session",
      items: [
        { term: "1s", count: 2, selected: session === "1s" },
        { term: "4ws", count: 1, selected: session === "4ws" },
      ],
    },
  ];
  for (const s of data.courses[0].sections) {
    s.secCampus = "COL";
    s.sessionCode = s.classNumber === "12" ? "4WS" : "1S";
  }
  return data;
}

test("complete sessions recover an overlap when the component breakdown omits a class", async () => {
  const calls = [];
  const out = await recoverSubject([graduate], old, async (q) => {
    calls.push(q);
    return sessionPage(q);
  });
  assert.deepEqual(calls, [
    { ...graduate.query, p: "1" },
    { ...graduate.query, p: "2" },
    { ...graduate.query, "class-session": "1s", p: "1" },
    { ...graduate.query, "class-session": "4ws", p: "1" },
  ]);
  assert.deepEqual(
    out.sections.map((s) => [s.class_number, s.data.sessionCode]),
    [["12", "4WS"]],
  );
  assert.equal(out.duplicates, 0);
});

test("incomplete or inflated session totals cannot prove coverage", async () => {
  for (const count of [1, 3]) {
    await assert.rejects(
      recoverSubject([graduate], old, async (q) => {
        const data = sessionPage(q);
        data.filters.at(-1).items[0].count = count;
        return data;
      }),
      /without a complete disjoint facet/,
    );
  }
});

const leaf = {
  ...graduate,
  query: { ...graduate.query, "class-session": "1s" },
};
function leafPage(ids) {
  const data = sessionPage({ p: "1" });
  data.filters.at(-1).items = [{ term: "1s", count: 3, selected: true }];
  const group = data.courses[0];
  group.sections = ids.map((classNumber) => ({
    ...group.sections[0],
    classNumber,
  }));
  return data;
}

test("an unsplittable session retries once from page one and never merges two incomplete passes", async () => {
  for (const last of ["11", "10"]) {
    const calls = [];
    const pages = [["10", "11"], ["10"], ["12", "10"], [last]];
    const result = recoverSubject([leaf], old, async (q) => {
      calls.push(q);
      return leafPage(pages.shift());
    });
    if (last === "11") {
      const out = await result;
      assert.deepEqual(
        out.sections.map((s) => s.class_number),
        ["12"],
      );
      assert.equal(out.duplicates, 0);
    } else {
      await assert.rejects(result, /without a complete disjoint facet/);
    }
    assert.deepEqual(
      calls,
      ["1", "2", "1", "2"].map((p) => ({ ...leaf.query, p })),
    );
  }
});

test("leaf retry keeps earlier campus evidence and rejects changed pages, filters and identities", async () => {
  for (const [alter, expected] of [
    [
      (d) => {
        d.courses[0].sections[0].secCampus = "WST";
      },
      /campus counts/,
    ],
    [
      (d) => {
        d.totalPages = 1;
      },
      /Page count changed/,
    ],
    [
      (d) => {
        d.filters.at(-1).items[0].selected = false;
      },
      /facet scope/,
    ],
    [
      (d) => {
        d.filters.at(-1).items[0].count = 4;
      },
      /session count/,
    ],
    [
      (d) => {
        d.courses[0].sections[0].classNumber = "99";
      },
      /Conflicting official/,
    ],
  ]) {
    const pages = [["10", "11"], ["10"], ["10", "12"], ["11"]];
    await assert.rejects(
      recoverSubject([leaf], old, async () => {
        const data = leafPage(pages.shift());
        if (pages.length <= 1) data.filters.splice(2, 1); // No new campus evidence.
        if (pages.length === 1) alter(data);
        return data;
      }),
      expected,
    );
  }
});

test("a leaf retry cannot reset or exceed the subject's 128-request budget", async () => {
  let calls = 0;
  const many = Array(33).fill(partition);
  await assert.rejects(
    recoverSubject(many, [], async ({ p }) => {
      const n = Math.floor(calls++ / 4) * 3 + 100;
      const ids =
        p === "1"
          ? [String(n), String(n + 1)]
          : [String(calls % 4 ? n : n + 2)];
      return page(ids, { total: 3, pages: 2, facets: false });
    }),
    /request budget/,
  );
  assert.equal(calls, 128);
});

test("drift in either direction triggers the bounded index rebuild even when other counts mask it", async () => {
  for (const count of [1, 3]) {
    await assert.rejects(
      recoverSubject([graduate], old, async (q) => {
        const data = sessionPage(q);
        if (q["class-session"] === "1s")
          data.filters.at(-1).items[0].count = count;
        return data;
      }),
      {
        code: "CATALOG_INDEX_CHANGED",
        details: {
          path: "filters[class-session].count",
          expected: 2,
          actual: count,
        },
      },
    );
  }
});

test("session replay rejects ambiguous selections and contradictory section codes", async () => {
  for (const change of [
    ([first]) => {
      first.selected = false;
    },
    ([first, second]) => {
      first.selected = false;
      second.selected = true;
    },
    ([, second]) => {
      second.selected = true;
    },
    ([first]) => {
      first.selected = "false";
    },
    ...[undefined, "4WS", ["1S"]].map((code) => (_, row) => {
      row.sessionCode = code;
    }),
  ]) {
    await assert.rejects(
      recoverSubject([graduate], old, async (q) => {
        const data = sessionPage(q);
        if (q["class-session"] === "1s")
          change(data.filters.at(-1).items, data.courses[0].sections[1]);
        return data;
      }),
      /scope changed/i,
    );
  }
});

test("a complete split must agree with the session already stored for each staged class", async () => {
  for (const sessionCode of ["4WS", null, ["1S"]]) {
    const staged = [old[0], { ...old[1], data: { sessionCode } }];
    await assert.rejects(recoverSubject([graduate], staged, sessionPage), {
      code: "CATALOG_IDENTITY_CONFLICT",
    });
  }
});

test("case variants of the same session cannot form disjoint buckets", async () => {
  await assert.rejects(
    recoverSubject([graduate], old, async (q) => {
      const data = sessionPage(q);
      data.filters.at(-1).items[1].term = "1S";
      return data;
    }),
    /without a complete disjoint facet/,
  );
});

test("sessions cannot share a class number or replace a staged class", async () => {
  for (const [id, expected] of [
    ["12", /duplicate class/i],
    ["99", /conflicting official/i],
  ]) {
    await assert.rejects(
      recoverSubject([graduate], old, async (q) => {
        const data = sessionPage(q);
        if (q["class-session"] === "1s")
          data.courses[0].sections[1].classNumber = id;
        return data;
      }),
      expected,
    );
  }
});

test("official diagnostics retain the class session without copying unrelated parameters", () => {
  const ctx = officialRequestContext(
    officialSearchPath({
      ...graduate.query,
      "class-session": "4ws",
      p: "1",
      token: "private",
    }),
  );
  assert.equal(ctx["class-session"], "4ws");
  assert.equal(
    new URL(ctx.requestUrl).searchParams.get("class-session"),
    "4ws",
  );
  assert.doesNotMatch(JSON.stringify(ctx), /private/);
});

test("an overlapping subject page recovers only the missing campus section, keeping source counts", async () => {
  const calls = [];
  const out = await recoverSubject([partition], old, async (q) => {
    calls.push(q);
    return repeated(q);
  });
  assert.deepEqual(
    out.sections.map((s) => s.class_number),
    ["12"],
  );
  assert.deepEqual(
    out.courses.map((c) => c.campus_code),
    ["WST"],
  );
  assert(!("enrollmentTotal" in out.sections[0].data));
  assert.equal(out.duplicates, 0);
  assert.deepEqual(
    calls
      .filter((q) => q.campus)
      .map((q) => q.campus)
      .sort(),
    ["col", "wst"],
  );
  assert(
    calls.every((q) => q.term === query.term && q.subject === query.subject),
  );
});

test("a fresh complete reread needs no subdivision and can never erase a staged identity", async () => {
  const fetch = async () => page(["12", "10", "11"]);
  assert.equal(
    (await recoverSubject([partition], old, fetch)).sections.length,
    1,
  );
  for (const diff of [
    { class_number: "98" },
    { course_id: "19" },
    { campus_code: "WST" },
    { catalog_number: "4999.01" },
    { offering_number: "2" },
  ]) {
    await assert.rejects(
      recoverSubject([partition], [{ ...old[0], ...diff }, old[1]], fetch),
      { code: "CATALOG_IDENTITY_CONFLICT" },
    );
  }
});

test("equal hit totals cannot hide a contradiction with complete campus counts", async () => {
  for (const ids of [
    ["10", "11", "11"],
    ["10", "11", "13"],
  ]) {
    await assert.rejects(
      recoverSubject([partition], old, async () => page(ids)),
      /campus/i,
    );
  }
  const noCampus = page(["10", "11", "13"], { facets: false });
  await assert.rejects(
    recoverSubject(
      [
        {
          ...partition,
          campusEvidence: new Map([
            ["COL", 2],
            ["WST", 1],
          ]),
        },
      ],
      old,
      async () => noCampus,
    ),
    /campus/i,
  );
});
test("a one-page repeated hit is counted only after the page itself accounts for every hit", async () => {
  const out = await recoverSubject([partition], old, async () =>
    page(["10", "11", "11"], { facets: false }),
  );
  assert.equal(out.duplicates, 1);
  assert.equal(out.sections.length, 0);
  await assert.rejects(
    recoverSubject([partition], old, async () =>
      page(["10", "11"], { total: 3 }),
    ),
    /incomplete|count/i,
  );
});

test("ambiguous overlap, changed filters and false splits cannot fill an official gap", async () => {
  for (const read of [
    (q) =>
      page(q.p === "1" ? ["10", "11"] : ["10"], {
        total: 3,
        pages: 2,
        facets: false,
      }),
    (q) => (q.campus === "wst" ? page(["10"], { campus: "wst" }) : repeated(q)),
    (q) => (q.campus === "wst" ? page(["12"], { facets: false }) : repeated(q)),
    (q) => (q.p === "2" ? page(["12"], { total: 3, pages: 3 }) : repeated(q)),
    (q) => {
      const d = repeated(q);
      d.filters[0].items[0].count = 4;
      return d;
    },
  ]) {
    await assert.rejects(
      recoverSubject([partition], old, read),
      /coverage|overlap|facet|count|changed|duplicate|conflict|scope|incomplete/i,
    );
  }
});
