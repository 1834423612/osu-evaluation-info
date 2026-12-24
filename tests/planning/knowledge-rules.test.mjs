import {
  inspectLayout,
  extractHtmlBlocks,
} from "../../scripts/planning/knowledge/layout.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRule,
  evaluateRule,
  compileDecision,
  bindKnowledge,
} from "../../src/lib/planning/knowledge.ts";
const subjects = ["TEST", "CSE"];
const context = {
  span: "fixture-p2-row4",
  scope: {
    program: "TEST-BS",
    version: "V1",
    career: "UGRD",
    campus: "MNS",
    track: "all",
    population: "all",
    requirementTerm: "AU2026",
  },
};
const parse = (text) => parseRule(text, subjects, context);
test("K06 explicit precedence, decimal suffixes and all eight completion states", () => {
  const rule = parse("TEST 1001 OR (TEST 1002.01 AND TEST 1002.02)");
  const grouped = parse("(TEST 1001 OR TEST 1002.01) AND TEST 1002.02");
  for (let i = 0; i < 8; i++) {
    const done = {
      "TEST 1001": Boolean(i & 4),
      "TEST 1002.01": Boolean(i & 2),
      "TEST 1002.02": Boolean(i & 1),
    };
    assert.equal(
      evaluateRule(rule, done),
      [false, false, false, true, true, true, true, true][i],
    );
    assert.equal(
      evaluateRule(grouped, done),
      [false, false, false, true, false, true, false, true][i],
    );
  }
  assert.equal(
    evaluateRule(rule, { "TEST 1002.01": true, "TEST 1002.02": true }),
    true,
  );
  assert.equal(
    evaluateRule(rule, { "TEST 1001": false, "TEST 1002.02": true }),
    null,
  );
  assert.equal(rule.args[1].args[0].span, context.span);
  assert.equal(
    evaluateRule(parse("2 OF (TEST 2001H, TEST 2002, TEST 2003)"), {
      "TEST 2001H": false,
      "TEST 2002": false,
    }),
    false,
  );
  assert.equal(
    evaluateRule(parse("EXACT 1 OF (TEST 2001H, TEST 2002)"), {
      "TEST 2001H": true,
    }),
    null,
  );
  for (const text of [
    "TEST 1001.012",
    "TEST 1002 OR",
    "TEST 1001 and 1003",
    "CSE 1444*",
    "not TEST 1001",
    "UNKNOWN 1234",
    "See TEST 1234",
    "TEST 2001, grade C",
    "TEST 1001 OR TEST 1001",
  ])
    assert.throws(() => parse(text), text);
});
test("K04 and K14 layout ambiguity, unsafe bodies and truncation require review", () => {
  const blocks = extractHtmlBlocks(
    '<h2>Course list</h2><script>secret</script><table><tr><th colspan="2">Year</th></tr><tr><td>TEST 1010</td><td><sup>*</sup> except 2026</td></tr></table>',
  );
  assert.ok(!JSON.stringify(blocks).includes("secret"));
  assert.equal(blocks[1].colspan, 2);
  assert.equal(blocks[2].column, 1);
  assert.equal(blocks[3].headings[0], "Course list");
  assert.ok(inspectLayout({ blocks }).includes("exception"));
  const page = {
    page: 1,
    text: "TEST 1234",
    cells: [
      { x: 90, text: "TEST" },
      { x: 12, text: "1234" },
    ],
  };
  assert.ok(
    inspectLayout({ pageCount: 2, blocks: [page] }).includes("missing-page"),
  );
  assert.ok(inspectLayout({ blocks: [page] }).includes("column-order"));
  assert.ok(inspectLayout({ blocks: [] }).includes("unreadable"));
  assert.ok(
    inspectLayout({ blocks: [page], courseReferencesTruncated: true }).includes(
      "truncated",
    ),
  );
});
test("K06 K10 hard decisions require explicit version, authority, time and approval", () => {
  const item = {
    ...context,
    kind: "degree_requirement",
    state: "approved",
    from: "AU2026",
    until: "AU2027",
    rule: parse("TEST 1001"),
  };
  const target = { ...context.scope, term: "SP2027" };
  const done = { "TEST 1001": true };
  assert.equal(compileDecision(item, target, done), null);
  const active = (record, scope = target) =>
    compileDecision(record, scope, done, ["degree_requirement"]);
  assert.equal(active(item), true);
  for (const state of [
    "pending",
    "revoked",
    "expired",
    "conflict",
    "unavailable",
  ])
    assert.equal(active({ ...item, state }), null);
  for (const delta of [
    { term: "AU2027" },
    { term: "SU2026" },
    { version: "V2" },
    { campus: "COL" },
    { career: "GRAD" },
    { requirementTerm: "AU2025" },
  ])
    assert.equal(active(item, { ...target, ...delta }), null);
  assert.equal(active({ ...item, kind: "example_sequence" }), null);
});
test("mixed releases retry once and outages preserve only base evidence", async () => {
  const version = {
    referenceEdition: "R1",
    catalogPublication: "C1",
    knowledgeRelease: "K1",
  };
  let calls = 0;
  const mixed = () => [version, { ...version, knowledgeRelease: "K2" }];
  const fallback = await bindKnowledge(version, async () => {
    calls++;
    return mixed();
  });
  assert.equal(calls, 2);
  assert.equal(fallback.status, "review");
  assert.deepEqual(fallback.items, []);
  assert.equal(
    (
      await bindKnowledge(version, async () => {
        throw Error();
      })
    ).status,
    "review",
  );
  assert.equal(
    (await bindKnowledge(version, async () => [version])).status,
    "ready",
  );
});

test("K10 unpublished, mixed-version, mismatched or incomplete evidence never supplies hints", async () => {
  const { knowledgeHints } =
    await import("../../src/lib/planning/knowledge.ts");
  const expected = {
    referenceEdition: "edition-r1",
    catalogPublication: "catalog-c1",
    knowledgeRelease: "a".repeat(64),
    scope: context.scope,
    term: "SP2027",
  };
  const hint = {
    claim: "b".repeat(64),
    course: "TEST 1001",
    kind: "example_sequence",
    before: "TEST 1002",
    status: "approved",
    source: "https://example.osu.edu/course",
    from: "AU2026",
    untilExclusive: "AU2027",
  };
  const input = { ...expected, items: [hint] };
  assert.deepEqual(knowledgeHints(input, expected), [hint]);
  for (const mutation of [
    { status: "pending" },
    { source: "https://evil.example/" },
    { untilExclusive: "SP2027" },
    { before: hint.course },
  ]) {
    assert.deepEqual(
      knowledgeHints({ ...input, items: [{ ...hint, ...mutation }] }, expected),
      [],
    );
  }
  assert.deepEqual(
    knowledgeHints(
      { ...input, scope: { ...context.scope, campus: "COL" } },
      expected,
    ),
    [],
  );
  assert.deepEqual(
    knowledgeHints({ ...input, knowledgeRelease: "c".repeat(64) }, expected),
    [],
  );
});
test("K13 a mixed page or mismatched row cannot contribute partial ranking evidence", async () => {
  const { knowledgeHints } =
    await import("../../src/lib/planning/knowledge.ts");
  const expected = {
    referenceEdition: "edition-r1",
    catalogPublication: "catalog-c1",
    knowledgeRelease: "a".repeat(64),
    scope: context.scope,
    term: "SP2027",
  };
  const hint = {
    claim: "b".repeat(64),
    course: "TEST 1001",
    kind: "example_sequence",
    before: "TEST 1002",
    status: "approved",
    source: "https://example.osu.edu/course",
    from: "AU2026",
    untilExclusive: "AU2027",
  };
  for (const mutation of [
    { scope: { ...context.scope, version: "old" } },
    { knowledgeRelease: "b".repeat(64) },
    { catalogPublication: "old" },
  ]) {
    assert.deepEqual(
      knowledgeHints(
        { ...expected, items: [hint, { ...hint, ...mutation }] },
        expected,
      ),
      [],
    );
  }
});
test("K06 K11 public inventory honors manual boundaries and never approves inferred matches", async () => {
  const { coverage } =
    await import("../../scripts/planning/knowledge/directory.mjs");
  const index = await coverage({ sourceId: "fisher-core" });
  assert.equal(index.ledger.length, 1);
  assert.equal(index.ledger[0].policy.fetch, false);
  assert.equal(index.approved, 0);
  assert.ok(
    index.matrix.some(
      (entry) =>
        entry.bdp === 918 &&
        entry.name === "Information Systems" &&
        entry.campus === "MNS",
    ),
  );
  assert.ok(index.matrix.every((entry) => entry.campusVerified === false));
  await assert.rejects(coverage({ sourceId: "unknown-source-id" }));
});
test("K04 PDF table headers that disappear at a page boundary require review", () => {
  const cells = [
    { x: 10, text: "Course" },
    { x: 100, text: "Credit" },
  ];
  const first = { page: 1, text: "Course Credit", cells };
  const line = {
    page: 2,
    text: "TEST 1002 3",
    cells: [
      { x: 10, text: "TEST 1002" },
      { x: 100, text: "3" },
    ],
  };
  assert.ok(
    inspectLayout({ pageCount: 2, blocks: [first, line] }).includes(
      "continuation-header",
    ),
  );
  assert.deepEqual(
    inspectLayout({
      pageCount: 2,
      blocks: [first, { ...first, page: 2 }, line],
    }),
    [],
  );
});
test("K06 all six campuses have explicit review gaps and Columbus goes first", async () => {
  const { coverage } =
    await import("../../scripts/planning/knowledge/directory.mjs");
  const { knowledgeScope } =
    await import("../../src/lib/planning/knowledge.ts");
  const campuses = ["COL", "LMA", "MNS", "MRN", "NWK", "WST"];
  const directory = await coverage();
  assert.equal(directory.matrix.length, directory.programCount * 6);
  assert.deepEqual(
    [...new Set(directory.matrix.map((item) => item.campus))],
    campuses,
  );
  assert.equal(
    directory.matrix
      .slice(0, directory.programCount)
      .every((item) => item.campus === "COL"),
    true,
  );
  assert.equal(directory.officialColleges.length, 15);
  assert.equal(directory.collegeMatrix.length, 90);
  for (const campus of campuses) {
    const lead = directory.campuses.find((row) => row.code === campus);
    assert.equal(lead.state, "pending");
    assert.equal(
      knowledgeScope.safeParse({ ...context.scope, campus }).success,
      true,
    );
    const entry = directory.ledger.find((item) => item.canonical === lead.url);
    assert.deepEqual(entry.campuses, [campus]);
    assert.equal(entry.policy.fetch, false);
    assert.equal(entry.policy.display, false);
    const scope = directory.matrix.filter((item) => item.campus === campus);
    assert.equal(scope.length, directory.programCount);
    assert.ok(
      scope.every(
        (item) => !item.campusVerified && item.campusStatus === "unverified",
      ),
    );
    assert.ok(
      scope.every((item) =>
        Object.values(item.leads).every((category) => category.approved === 0),
      ),
    );
  }
  assert.equal(
    knowledgeScope.safeParse({ ...context.scope, campus: "UNKNOWN" }).success,
    false,
  );
});
