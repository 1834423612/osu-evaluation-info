import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { clause, course, fixture, rule } from "./reference-fixtures.mjs";

const script = fileURLToPath(
  new URL("../../scripts/planning/check-gallery-paths.mjs", import.meta.url),
);
const intro = "MATH 1151";
const next = "MATH 1152";
const alternate = "STAT 1450";

async function gallery(t, reference) {
  const { tree, catalog } =
    reference ??
    fixture(
      {
        children: [
          intro,
          {
            concentration: true,
            rules: [rule("anyxof", 1)],
            children: [next, alternate],
          },
        ],
      },
      {
        terms: ["1264", "1268", "1272"],
        [intro]: { tags: ["F2"] },
        [next]: { terms: ["1264"], tags: [], rules: [clause(course(intro))] },
        [alternate]: { terms: ["1272"], tags: [] },
      },
    );
  const dir = await mkdtemp(join(tmpdir(), "gallery-paths-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  Object.assign(tree.program, {
    category: "major",
    college: tree.program.college ?? "Synthetic",
    degree: "Bachelor of Science",
  });
  const { edition, publication, publishedAt, campus } = catalog;
  const save = (file, data) => writeFile(join(dir, file), JSON.stringify(data));
  await save("tree-44-102.json", tree);
  await save("catalog-44-102-COL.json", catalog);
  for (const term of catalog.terms)
    await save(`workload-COL-${term}-UGRD.json`, {
      edition,
      publication,
      term,
      campus,
      career: "UGRD",
      offerings: (reference?.workload ?? catalog.offerings).filter(
        (r) => r.term === term,
      ),
    });
  const item = {
    id: 44,
    code: tree.program.code,
    title: tree.program.title,
    college: tree.program.college,
    version: 102,
    versionLabel: tree.version.label,
    path: "summer",
    scenario: { tracks: { ["0.000002"]: "0.000002.000001" } },
    codes: ["1268", "1274"],
    terms: [[intro], [next]],
    units: [[3], [3]],
    minimum: 6,
    milestones: [],
    edges: [],
  };
  async function run(cases, status = 0, extra = {}) {
    await save("input.json", {
      edition,
      publication,
      publishedAt,
      cases,
      ...extra,
    });
    const result = spawnSync(
      process.execPath,
      [script, join(dir, "input.json"), "--snapshot-dir", dir, "--json"],
      { encoding: "utf8" },
    );
    assert.equal(result.status, status, result.stderr || result.stdout);
    return status === 2 ? result.stderr : JSON.parse(result.stdout);
  }
  return { run, item };
}

test("an external summer slot stays pending outside both OSU totals and conditions the audit", async (t) => {
  const { item, run } = await gallery(t);
  const transfer = { target: next, fallback: "1268" };
  const [r] = (
    await run([{ ...item, design: { transfer, moves: { [next]: "1274" } } }])
  ).cases;
  assert.equal(r.estimatedHours, 0);
  assert.equal(r.pendingHours, 3);
  assert.equal(r.transfer.target, next);
  assert.equal(r.transfer.term, "1274");
  assert.equal(r.transfer.status, "pending");
  assert.ok(
    r.findings.some((f) => f.kind === "transfer_approval" && f.code === next),
  );
  assert.match(
    await run(
      [{ ...item, design: { transfer: { ...transfer, target: alternate } } }],
      2,
    ),
    /Invalid transfer/,
  );
});

test("an external-only summer may reference the regular OSU target but never assert its availability", async (t) => {
  const { item, run } = await gallery(t);
  const external = {
    ...item,
    codes: ["1268", "1272", "1274"],
    terms: [[intro], [], [alternate]],
    units: [[3], [], [3]],
  };
  const [without] = (await run([external], 1)).cases;
  assert.ok(without.counts.error);
  const transfer = {
    target: alternate,
    fallback: "1272",
    referenceTerm: "1272",
  };
  const [r] = (
    await run([
      { ...external, design: { moves: { [alternate]: "1274" }, transfer } },
    ])
  ).cases;
  assert.equal(r.transfer.referenceTerm, "1272");
  assert.equal(r.pendingHours, 3);
  assert.equal(r.forecast, 0);
  assert.equal(r.published, 1);
});
test("one program can have distinct paths, matching only selected options and published seasons", async (t) => {
  const { item, run } = await gallery(t);
  const result = await run([
    item,
    {
      ...item,
      path: "spring",
      codes: ["1268", "1272"],
      terms: [[intro], [alternate]],
    },
  ]);
  assert.match(result.corpusSha256, /^[0-9a-f]{64}$/);
  const [summer, spring] = result.cases;
  assert.equal(summer.path, "summer");
  assert.equal(summer.published, 1);
  assert.equal(summer.forecast, 1);
  assert.equal(summer.publishedHours, 3);
  assert.equal(summer.estimatedHours, 3);
  assert.equal(summer.tree.gaps.length, 0);
  assert.deepEqual(
    summer.tree.matches.map((m) => m.code),
    [intro, next],
  );
  assert.deepEqual(summer.degree.find((d) => d.tag === "F2").codes, [intro]);
  assert.equal(spring.forecast, 0);
  assert.equal(spring.published, 2);
  assert.deepEqual(
    spring.tree.matches.map((m) => m.code),
    [intro],
  );
  assert.ok(spring.tree.gaps.length);
  assert.equal(result.counts.error, 0);
});

test("a missing seasonal listing, unsupported credit and a late prerequisite fail the audit", async (t) => {
  const { item, run } = await gallery(t);
  const invalid = [
    { ...item, path: "wrong-season", codes: ["1268", "1278"] },
    { ...item, path: "wrong-hours", units: [[3], [4]] },
    {
      ...item,
      path: "late",
      codes: ["1274", "1278"],
      terms: [[next], [intro]],
    },
    { ...item, path: "repeat", terms: [[intro], [intro]] },
  ];
  const result = await run(invalid, 1);
  for (const [i, kind] of [
    "forecast_unavailable",
    "credit_mismatch",
    "prerequisite",
    "repeat",
  ].entries())
    assert.ok(
      result.cases[i].findings.some(
        (f) => f.severity === "error" && f.kind === kind,
      ),
      kind,
    );
  assert.equal(result.cases[0].forecast, 0);
  assert.equal(result.cases[1].estimatedHours, 0);
});

test("an ASC first-term survey requires a matching section and a positive BDP attribute, with permission still pending", async (t) => {
  const section = "ARTSSCI 1100.15";
  const attribute = {
    title: "College Survey",
    rules: [
      rule("xfromcourseset", 1, "courses", {
        wording:
          "Take at least 1.0 course that matches the following:\nCourse with an attribute University Survey Course - University Survey Course",
      }),
    ],
  };
  const reference = fixture({ children: [attribute] }, { terms: ["1268"] });
  Object.assign(reference.tree.program, {
    code: "PSYCH-BS",
    college: "Arts and Sciences",
  });
  const explicit = fixture(section, {
    terms: ["1268"],
    [section]: {
      credits: 1,
      tags: [],
      courseId: "160194",
      title: "Arts and Sciences Survey: Social and Behavioral Sciences BA/BS",
      rules: [
        clause({ op: "permission" }, "prerequisite", {
          text: "Prereq: Permission of department or instructor.",
          parse: "conditional_expression",
        }),
      ],
    },
  });
  // An attribute-only BDP node has no literal course in its catalog header.
  reference.workload = explicit.catalog.offerings;
  async function review() {
    const { item, run } = await gallery(t, reference);
    return (
      await run([
        {
          ...item,
          minimum: 1,
          scenario: { tracks: {} },
          terms: [[section]],
          codes: ["1268"],
          units: [[1]],
        },
      ])
    ).cases[0];
  }
  const result = await review();
  assert.deepEqual(
    result.tree.matches.map((m) => m.code),
    [section],
  );
  assert.equal(result.tree.gaps.length, 0);
  assert.ok(result.tree.checks.some((g) => g.kind === "condition"));
  const survey = result.degree.find((d) => d.key === "survey");
  assert.deepEqual(survey.codes, [section]);
  assert.ok(survey.conditional);
  assert.ok(
    result.findings.some((f) => f.code === section && f.severity === "manual"),
  );
  const row = reference.workload[0];
  for (const [obj, field, wrong] of [
    [row, "title", "Arts and Sciences Survey: Transfer"],
    [row, "courseId", "160188"],
    [reference.tree.program, "code", "MATH-BS"],
    [attribute.rules[0], "comparison", "exclude_matches"],
    [attribute.rules[0], "metric", "credits"],
  ]) {
    const before = obj[field];
    obj[field] = wrong;
    assert.equal((await review()).tree.matches.length, 0);
    obj[field] = before;
  }
});

test("an optional pool supplies a joint credit floor only from the submitted courses", async (t) => {
  const reference = fixture(
    {
      children: [
        {
          title: "Major coursework",
          rules: [
            rule("anyxof", 2, "children", { comparison: "all" }),
            rule("minxunits", 6, "credits"),
          ],
          children: [
            intro,
            {
              title: "Additional electives",
              rules: [
                rule("anyxof", null, "children", { comparison: "if_needed" }),
              ],
              children: [
                {
                  title: "Approved electives",
                  options: [next, alternate],
                  rules: [
                    rule("xfromcourseset", null, "credits", {
                      comparison: "only_matches",
                    }),
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      terms: ["1268", "1272"],
      [intro]: { tags: [] },
      [next]: { tags: [] },
      [alternate]: { tags: [] },
    },
  );
  const { item, run } = await gallery(t, reference);
  const withCourse = {
    ...item,
    codes: ["1268", "1272"],
    scenario: { tracks: {} },
  };
  const without = {
    ...withCourse,
    path: "without",
    terms: [[intro], []],
    units: [[3], []],
    minimum: 3,
  };
  const [a, b] = (await run([withCourse, without])).cases;
  assert.deepEqual(
    a.tree.matches.map((m) => m.code),
    [intro, next],
  );
  assert.equal(a.tree.gaps.length, 0);
  assert.deepEqual(
    b.tree.matches.map((m) => m.code),
    [intro],
  );
  assert.ok(b.tree.gaps.length);
});

test("a duplicate path, stale publication or unknown branch cannot silently change the evidence", async (t) => {
  const { item, run } = await gallery(t);
  assert.match(await run([item, item], 2), /path/i);
  assert.match(await run([item], 2, { publication: "stale" }), /publication/i);
  item.scenario.tracks = [];
  assert.match(await run([item], 2), /track/i);
  item.scenario.tracks = { ["0.000009"]: "0.000009.000001" };
  assert.match(await run([item], 2), /track/i);
});

test("a supported BSSW practicum reserves workload without adding published or estimated hours", async (t) => {
  const seminar = "SOCWORK 4188.01";
  const field = "SOCWORK 4189";
  const reference = fixture(
    { title: "Autumn Year 4", children: [seminar, field] },
    {
      terms: ["1268"],
      [seminar]: { tags: [], rules: [clause(course(field), "concurrent")] },
      [field]: {
        tags: [],
        status: "variable",
        credits: null,
        min: 1,
        max: 10,
        rules: [clause(course(seminar), "concurrent")],
      },
    },
  );
  reference.tree.version.label = "AU2024";
  reference.tree.program.code = "SOCWORK-BS";
  const { item, run } = await gallery(t, reference);
  const practicum = {
    ...item,
    scenario: { tracks: {} },
    codes: ["1298"],
    units: [[3, 5]],
    terms: [[seminar, "@SOCWORK 4189 concurrent practicum I|5"]],
  };
  const [result] = (await run([practicum])).cases;
  assert.equal(result.hours, 8);
  assert.equal(result.reservedHours, 5);
  assert.equal(result.estimatedHours, 3);
  assert.equal(result.publishedHours, 0);
  assert.ok(!result.tree.matches.some((m) => m.code === field));
  practicum.terms[0][1] = "@SOCWORK 4189 concurrent practicum I|6";
  practicum.units[0][1] = 6;
  assert.equal((await run([practicum], 1)).cases[0].reservedHours, 0);
});
