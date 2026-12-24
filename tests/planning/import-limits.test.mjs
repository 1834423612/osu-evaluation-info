import test from "node:test";
import assert from "node:assert/strict";
import { importPlanningFiles } from "../../src/lib/planning/batch-import.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { readPlanBackup } from "../../src/lib/planning/backup.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";

const MB = 1024 * 1024;
const pdf = (size = 100) => ({ name: "sensitive-name.pdf", size });
const report = () =>
  parsePlanLines(
    ["Student Plan", "Autumn 2026", "CSE 2221 3h Registered"].map((text) => ({
      text,
      page: 1,
    })),
    "student-plan",
  ).plan;
const opts = (extract = async () => report()) => ({
  existing: emptyPlan(),
  replace: false,
  extract,
  signal: new AbortController().signal,
});

test("PDF limits are isolated, reported by file number and measured without logging filenames", async () => {
  const errors = [
    "size:20971521",
    "pages:203",
    "content:60111",
    "courses:1001",
    "format",
    "layout",
    "private exception",
  ];
  const files = Array.from({ length: errors.length + 1 }, () => pdf());
  const result = await importPlanningFiles(
    files,
    opts(async (file) => {
      const err = errors[files.indexOf(file)];
      if (err) throw Error(err);
      return report();
    }),
  );
  assert.equal(result.imported, 1);
  assert.equal(result.failed, 7);
  assert.equal(result.plan.documents.length, 1);
  assert.deepEqual(
    result.issues.map((i) => i.file),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.deepEqual(
    result.issues.flatMap((i) =>
      i.limits.map(({ key, actual, maximum }) => [key, actual, maximum]),
    ),
    [
      ["size", 20 * MB + 1, 20 * MB],
      ["pages", 203, 200],
      ["content", 60111, 60000],
      ["courses", 1001, 1000],
    ],
  );
  assert.deepEqual(
    result.issues.slice(4).map((i) => i.kind),
    ["format", "layout", "invalid"],
  );
  assert.doesNotMatch(
    JSON.stringify(result),
    /private exception|sensitive-name/,
  );
});

test("opt-in automatic batching respects count and byte limits, continues after individual failures and keeps global positions", async () => {
  const { batchLimits, planningBatches } =
    await import("../../src/lib/planning/import-limits.ts");
  const files = Array.from({ length: 17 }, (_, i) =>
    pdf(i < 4 ? 20 * MB : 100),
  );
  assert.deepEqual(batchLimits(files), [
    { key: "files", actual: 17, maximum: 12 },
    { key: "bytes", actual: 80 * MB + 1300, maximum: 60 * MB },
  ]);
  assert.deepEqual(
    planningBatches(files).map((b) => b.length),
    [3, 12, 2],
  );
  await assert.rejects(importPlanningFiles(files, opts()), /batch-size/);
  const calls = [];
  const result = await importPlanningFiles(files, {
    ...opts(async (file) => {
      const i = files.indexOf(file);
      calls.push(i);
      if (i === 13) throw Error("pages:201");
      return report();
    }),
    autoSplit: true,
  });
  assert.deepEqual(
    calls,
    files.map((_, i) => i),
  );
  assert.equal(result.imported, 1);
  assert.equal(result.unchanged, 15);
  assert.equal(result.failed, 1);
  assert.equal(result.issues[0].file, 14);
});

test("single oversized files never enter the parser and do not block other reports", async () => {
  let extracted = 0;
  const result = await importPlanningFiles(
    [
      pdf(70 * MB),
      pdf(),
      {
        name: "draft.json",
        size: 4 * MB + 1,
        text: async () => {
          throw Error("private");
        },
      },
    ],
    {
      ...opts(async () => {
        extracted++;
        return report();
      }),
      autoSplit: true,
    },
  );
  assert.equal(extracted, 1);
  assert.equal(result.imported, 1);
  assert.deepEqual(
    result.issues.map((i) => i.limits[0].key),
    ["size", "json"],
  );
});

test("a single report over capacity identifies the bucket and the option count directly from Zod paths", async () => {
  const invalid = report();
  const c = invalid.semesters[0].courses[0];
  invalid.semesters[0].courses = Array.from({ length: 1001 }, (_, i) => ({
    ...c,
    id: "row-" + i,
  }));
  const p = parsePlanLines(
    ["Program: TEST-BA", "Requirement 1: Choose 1 course", "CSE 2221"].map(
      (text) => ({ text, page: 1 }),
    ),
    "expanded-audit",
  ).plan;
  p.requirements[0].alternatives = Array.from({ length: 3004 }, () => ({
    subject: "CSE",
    number: "2221",
    evidenceRole: "option",
  }));
  const files = [pdf(), pdf(), pdf()];
  const result = await importPlanningFiles(
    files,
    opts(async (file) => [invalid, p, report()][files.indexOf(file)]),
  );
  assert.equal(result.imported, 1);
  assert.deepEqual(
    result.issues.map((i) => i.limits[0]),
    [
      { key: "courses", actual: 1001, maximum: 1000, position: 1 },
      { key: "alternatives", actual: 3004, maximum: 3000, position: 1 },
    ],
  );
});

test("valid reports that exceed combined capacity remain a separate, reimportable private backup", async () => {
  const current = emptyPlan();
  current.documents = Array.from({ length: 40 }, (_, i) => ({
    id: "doc-" + i,
    source: "manual",
    auditMode: "unknown",
    pdfOrigin: "export",
    catalogTerm: null,
  }));
  const recovered = [];
  const result = await importPlanningFiles([pdf()], {
    ...opts(),
    existing: current,
    recover: (position, plan) => recovered.push({ position, plan }),
  });
  assert.equal(result.plan, current);
  assert.equal(result.failed, 1);
  assert.equal(result.issues[0].kind, "capacity");
  assert.deepEqual(result.issues[0].limits, [
    { key: "documents", actual: 41, maximum: 40 },
  ]);
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].position, 1);
  const next = createScenario(
    current,
    "Separate",
    "scenario",
    recovered[0].plan,
  );
  assert.equal(next.documents.length, 40);
  assert.equal(next.scenarios[0].plan.documents.length, 1);
  const { standaloneBackup } =
    await import("../../src/lib/planning/import-limits.ts");
  const blob = standaloneBackup(recovered[0].plan);
  const restored = await readPlanBackup(blob, new AbortController().signal);
  assert.deepEqual(
    restored,
    planSchema.parse(JSON.parse(JSON.stringify(report()))),
  );
  assert.equal(
    standaloneBackup({
      ...report(),
      semesters: Array.from({ length: 6 }, () => ({
        term: "Autumn2026",
        reportedCredits: null,
        courses: Array.from({ length: 1000 }, () => ({
          title: "例".repeat(350),
          subject: "CSE",
          number: "2221",
          kind: "course",
          credits: 3,
          page: 1,
          status: "planned",
        })),
      })),
    }),
    null,
  );
  assert.doesNotMatch(
    JSON.stringify(result.issues),
    /2221|Autumn|sensitive-name/,
  );
});
