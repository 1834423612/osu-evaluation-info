import assert from "node:assert/strict";
import test from "node:test";
import { recoverSubject } from "../../scripts/catalog/reconcile-pages.mjs";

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
const old = ["10", "11"].map((id) => ({ ...base, class_number: id }));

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
