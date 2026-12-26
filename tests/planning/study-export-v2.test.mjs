import assert from "node:assert/strict";
import test from "node:test";
import { fixture, studySample } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { probeRisks } from "../../src/lib/planning/study-risk.ts";
import { studyExport } from "../../src/lib/planning/study-export.ts";
import { assessStudy } from "../../src/lib/planning/study-assessment.ts";

import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import { parseStudyExport } from "../../src/lib/planning/study-export-schema.ts";

function sample() {
  const [input, preview] = studySample();
  Object.assign(input.tree.program, {
    category: "major",
    college: "Business",
    code: "INFOSYS-BS",
    degree: "Bachelor of Science",
  });
  return [input, preview];
}

test("forceTerm exports keep the destination separate from the scheduled occurrence, even on timeout", () => {
  const code = "TEST 1101";
  const input = fixture(code);
  const preview = solveReference(input);
  for (const destinationTerm of ["1278", "1282"]) {
    const request = {
      event: { kind: "forceTerm", code, term: destinationTerm },
    };
    const risks = probeRisks(input, preview, { request, deadline: 0 });
    const doc = studyExportV2(input, { ...preview, risks }, "en");
    const [risk] = doc.risks;
    assert.equal(risk.outcome, "incomplete");
    assert.equal(risk.term, "1272");
    assert.equal(risk.destinationTerm, destinationTerm);
    assert.deepEqual(parseStudyExport(doc), doc);
    for (const patch of [
      { destinationTerm: undefined },
      { destinationTerm: "1302" },
      { destinationTerm: "PRIVATE" },
      { event: "missed" },
    ])
      assert.throws(
        () => parseStudyExport({ ...doc, risks: [{ ...risk, ...patch }] }),
        /invalid_study_export/,
      );
  }
});

test("deadline and node exhaustion remain distinct even without scheduled semesters", () => {
  const input = fixture({ children: ["TEST 1210", "TEST 2210"] });
  for (const [budget, reason] of [
    [{ deadline: 0 }, "time"],
    [{ nodes: 0 }, "nodes"],
  ]) {
    const result = solveReference(input, budget);
    const doc = studyExportV2(input, result, "en");
    assert.equal(doc.schema, "waho.study-plan.v2");
    assert.deepEqual(doc.review.search.limitedBy.sort(), [
      "missing_evidence",
      reason,
    ]);
    assert.equal(doc.review.search.result, "unknown");
    assert.equal(doc.review.targetTerm, null);
    assert.equal(doc.review.witnessEndTerm, null);
    assert.equal(doc.terms.length, 0);
    assert.ok(doc.findings.some((f) => f.code === "search_incomplete"));
    assert.deepEqual(parseStudyExport(structuredClone(doc)), doc);
  }
});

test("v2 uses public local references and the same assessments in either language", () => {
  const [input, preview] = sample();
  preview.report.limitedBy.push("beam");
  preview.report.outputTruncated = true;
  const before = structuredClone([input, preview]);
  const assessment = assessStudy(input, preview);
  const en = studyExportV2(input, preview, "en");
  const zh = studyExportV2(input, preview, "zh");
  assert.deepEqual(en.review, zh.review);
  assert.deepEqual(en.findings, zh.findings);
  assert.deepEqual(en.review.search, {
    ...assessment.search,
    limitedBy: assessment.limits,
  });
  for (const field of [
    "coverage",
    "certainty",
    "apply",
    "targetTerm",
    "witnessEndTerm",
  ])
    assert.equal(en.review[field], assessment[field]);
  assert.equal(en.review.flaggedCourses, 29);
  assert.equal(en.review.checks, 23);
  assert.equal(en.review.distinctIssues, en.findings.length);
  assert.ok(en.findings.some((f) => f.code === "forecast_only"));
  assert.ok(en.sources.length > 0);
  assert.ok(en.assumptions.includes("forecast_hours"));
  assert.deepEqual(en.risks, []);
  const courses = en.terms.flatMap((t) => t.courses);
  assert.equal(courses.length, 35);
  assert.equal(
    courses.filter((c) => c.origin === "existing_unknown").length,
    9,
  );
  assert.equal(new Set(courses.map((c) => c.id)).size, 35);
  assert.equal(courses.find((c) => c.code === "CSE 1223").campus, "COL");
  assert.equal(en.terms[3].totalLoad, 13.5);
  const pick = courses.find((c) => c.code === "MATH 2366");
  assert.ok(
    pick.reviewIds.some((id) =>
      en.findings.some((f) => f.id === id && f.code === "forecast_only"),
    ),
  );
  assert.ok(en.findings.every((f) => /^r\d+$/.test(f.id)));
  assert.ok(en.findings.some((f) => f.sourceIds.length));
  assert.ok(
    en.findings.every((f) =>
      f.sourceIds.every((id) => en.sources.some((s) => s.id === id)),
    ),
  );
  assert.deepEqual([input, preview], before);
});

test("the public projection drops private keys, raw rules, local references and encoded link payloads", () => {
  const [input, preview] = sample();
  const first = input.plan.semesters[1].courses[0];
  Object.assign(first, {
    title: "SECRET-title",
    grade: "SECRET-grade",
    id: "SECRET-course",
    notes: "SECRET-notes",
  });
  input.plan.documents.push({
    id: "SECRET-doc",
    name: "SECRET-name",
    metadata: { nested: "SECRET-meta" },
  });
  input.tree.program.url = "https://osu.edu/entry?hidden=%2553ECRET-link";
  input.tree.nodes[0].title = "SECRET-node";
  preview.key = "SECRET-fingerprint";
  preview.checks[0].detail = "SECRET-detail";
  preview.gaps.push({
    kind: "manual",
    path: "SECRET-path",
    title: "SECRET-gap",
    detail: "SECRET-gap-detail",
  });
  preview.report.reasons.push({
    code: "SECRET-reason",
    scope: "SECRET-scope",
    evidenceRefs: ["SECRET-ref"],
  });
  preview.picks[0].review = ["SECRET-condition"];
  preview.search = {
    rejected: [{ code: "SECRET-rejected" }],
    error: "SECRET-error",
  };
  const doc = studyExportV2(input, preview, "en");
  const serialized = JSON.stringify(doc);
  assert.doesNotMatch(
    serialized,
    /SECRET|%2553|PAST 1100|course-1|priorCredits|evidenceRefs|publication|treeId|ledger|occurrences/,
  );
  assert.match(serialized, /CSE 1223/);
  assert.ok(
    doc.entryGuidance.some(
      (n) =>
        n.source ===
        "https://fisher.osu.edu/undergraduate/admissions/current-buckeyes",
    ),
  );
  assert.deepEqual(parseStudyExport(JSON.parse(serialized)), doc);
});

test("strict version dispatch never promotes unknown v1 facts or downgrades malformed v2", () => {
  const [input, preview] = sample();
  const old = studyExport(input, preview, "en");
  assert.deepEqual(parseStudyExport(structuredClone(old)), old);
  assert.equal(Object.hasOwn(old.review, "search"), false);
  assert.throws(() =>
    parseStudyExport({ ...old, schema: "waho.study-plan.v3" }),
  );
  assert.throws(() =>
    parseStudyExport({ ...old, schema: "waho.study-plan.v2" }),
  );
  assert.throws(() => parseStudyExport({ ...old, grade: "oops" }));
  const v2 = studyExportV2(input, preview, "en");
  assert.deepEqual(parseStudyExport(JSON.parse(JSON.stringify(v2))), v2);
  for (const mutate of [
    (d) => (d.schema = "waho.study-plan.v1"),
    (d) => (d.review.search.raw = "private"),
    (d) => d.review.search.limitedBy.push("bad"),
    (d) => d.review.search.limitedBy.push("beam"),
    (d) => (d.review.targetTerm = "1998"),
    (d) => (d.terms[1].term = d.terms[0].term),
    (d) => (d.terms[1].knownCredits = -1),
    (d) => (d.terms[0].courses[0].credits = 0.1234567),
    (d) => d.terms[0].courses[0].reviewIds.push("r999"),
    (d) => (d.terms[0].courses[1].id = d.terms[0].courses[0].id),
    (d) => d.findings[0].sourceIds.push("s999"),
    (d) => d.findings[0].terms.push("1992"),
    (d) => (d.findings[1].id = d.findings[0].id),
    (d) => d.sources.push(d.sources[0]),
    (d) => (d.entryGuidance[0].source += "?hidden=%2553ECRET"),
    (d) => (d.entryGuidance[0].source = "https://osu.edu.example.org/fake"),
    (d) =>
      d.risks.push({
        event: "missed",
        term: "1992",
        course: "TEST 1222",
        outcome: "incomplete",
        affected: [],
        provenDelayTerms: null,
      }),
  ]) {
    const corrupted = structuredClone(v2);
    mutate(corrupted);
    assert.throws(() => parseStudyExport(corrupted), String(mutate));
  }
});

test("B07 | provenance and effective user locks remain independent without leaking identifiers", () => {
  const [input, p] = sample();
  const rows = input.plan.semesters.flatMap((s) => s.courses);
  input.plan.documents.push(
    { id: "user-private", source: "manual" },
    { id: "import-private", source: "student-plan" },
  );
  rows.find((c) => c.subject === "TEST" && c.number === "1100").documentId =
    "user-private";
  rows.find((c) => c.subject === "TEST" && c.number === "1101").documentId =
    "import-private";
  const java = rows.find((r) => r.subject === "CSE" && r.number === "1223");
  java.studySuggestion = {
    kind: "season",
    term: "Autumn2027",
    observedTerm: "1268",
  };
  input.options.adjustments = [
    { kind: "term", code: "MATH 2366", term: "1292" },
  ];
  const doc = studyExportV2(input, p, "zh"),
    all = doc.terms.flatMap((r) => r.courses);
  const get = (code) => all.find((r) => r.code === code);
  assert.equal(get("CSE 1223").origin, "accepted_suggestion");
  assert.equal(get("TEST 1100").origin, "manual");
  assert.equal(get("TEST 1101").origin, "imported");
  assert.equal(get("TEST 1102").origin, "existing_unknown");
  assert.ok(all.filter((c) => c.source === "existing").every((c) => c.locked));
  assert.equal(get("MATH 2366").origin, "suggested");
  assert.equal(get("MATH 2366").locked, true);
  assert.equal(get("CSE 3232").locked, false);
  assert.doesNotMatch(JSON.stringify(doc), /user-private|import-private/);
  const v1 = studyExport(input, p, "zh");
  assert.ok(!("locked" in v1.terms[0].courses[0]));
  get("CSE 3232").origin = "manual";
  assert.throws(() => parseStudyExport(doc));
});
