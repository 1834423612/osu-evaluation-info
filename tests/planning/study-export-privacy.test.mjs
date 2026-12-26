import assert from "node:assert/strict";
import test from "node:test";
import { studySample } from "./reference-fixtures.mjs";
import { studyExport } from "../../src/lib/planning/study-export.ts";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import { parseStudyExport } from "../../src/lib/planning/study-export-schema.ts";

// Exercise synthetic data only. Use a different marker at each boundary,
// including object keys, nested arrays and doubly encoded query payloads.
const marker = (field) => "CANARY_" + field;
const hidden = (field) => "%2543ANARY_" + field;
const link = "https://fisher.osu.edu/undergraduate/admissions/current-buckeyes";
const formats = [
  [1, studyExport],
  [2, studyExportV2],
];
const locales = ["en", "zh"];
function synthetic() {
  const [input, preview] = studySample();
  Object.assign(input.tree.program, {
    category: "major",
    college: "Business",
    code: "INFOSYS-BS",
    degree: "Bachelor of Science",
    url: link + "?payload=" + hidden("programURL"),
  });
  input.tree.nodes[0].title = marker("branch");
  const entry = input.plan.semesters[1].courses[0];
  Object.assign(entry, {
    id: marker("privateId"),
    documentId: marker("documentId"),
    title: marker("privateTitle"),
    grade: marker("grade"),
    notes: marker("notes"),
    section: marker("section"),
    instructors: [marker("instructor")],
    source: marker("transfer"),
    [marker("unknownKey")]: [hidden("nestedValue")],
  });
  input.plan.documents.push({
    id: entry.documentId,
    name: marker("documentName"),
    metadata: { [hidden("metadataKey")]: [marker("metadataValue")] },
  });
  input.plan.profile = {
    email: marker("email") + "@example.test",
    studentId: marker("studentId"),
    gpa: marker("gpa"),
    workHours: marker("work"),
    cookie: marker("cookie"),
  };
  input.options.sensitive = [marker("preference")];
  const official = input.catalog.offerings.find(
    (o) => o.code === "TEST 1100" && o.term === "1272",
  );
  official.title = "Public Catalog Title";
  official.sections = [
    {
      classNumber: marker("classNumber"),
      source: link + "?extra=" + hidden("classUrl"),
    },
  ];
  input.catalogs[0].offerings.find(
    (o) => o.code === "TEST 1100" && o.term === "1272",
  ).title = marker("wrongCampus");
  preview.key = marker("draftKey");
  preview.checks[0].detail = marker("check");
  preview.gaps.push({
    kind: "manual",
    title: marker("gapTitle"),
    detail: marker("gapDetail"),
    path: marker("gapPath"),
  });
  preview.search = {
    rejected: [{ code: marker("rejected") }],
    error: { message: marker("workerError"), cause: [marker("workerCause")] },
  };
  preview.report.reasons.push({
    code: marker("reason"),
    scope: marker("reasonScope"),
    evidenceRefs: [hidden("evidence")],
  });
  preview.report.limitedBy.push("beam");
  const pick = preview.picks[0];
  Object.assign(pick, {
    path: marker("pickPath"),
    review: [marker("pickReview")],
    title: marker("pickTitle"),
    sections: [
      {
        id: marker("sectionId"),
        url: link + "?tracking=" + hidden("sectionUrl"),
      },
    ],
  });
  preview.reservations[0].alternatives.push(marker("alternative"));
  preview.risks = [
    {
      course: pick.code,
      term: pick.term,
      event: "missed",
      outcome: "incomplete",
      provenDelayTerms: null,
      reason: marker("riskReason"),
      key: marker("riskKey"),
      affected: ["CSE 3241", marker("notInSchedule")],
    },
  ];
  return [input, preview];
}
function assertClean(value) {
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      assertClean(key);
      assertClean(nested);
    }
    return;
  }
  if (typeof value !== "string") return;
  let text = value;
  for (let depth = 0; depth <= 3; depth++) {
    assert.doesNotMatch(text, /CANARY_|PAST 1100/);
    // Decode byte escapes even if an unrelated '%' elsewhere is malformed.
    const next = text.replace(/%([0-9a-f]{2})/gi, (_, byte) =>
      String.fromCharCode(Number.parseInt(byte, 16)),
    );
    if (next === text) break;
    text = next;
  }
}
function rejected(run) {
  assert.throws(run, (error) => {
    assertClean(error.message);
    assertClean(error);
    return true;
  });
}

test("P01 | independent scan detects raw and encoded markers in values and field names", () => {
  for (const value of [
    { [hidden("field")]: 0 },
    { rows: [marker("value")] },
    "% " + hidden("encoded"),
  ]) {
    assert.throws(() => assertClean(value), { code: "ERR_ASSERTION" });
  }
});

for (const [version, project] of formats)
  for (const locale of locales) {
    test(
      "P02 | v" +
        version +
        " " +
        locale +
        " emits only scoped public data and every actionable finding",
      () => {
        const [input, preview] = synthetic();
        const before = structuredClone([input, preview]);
        let doc;
        assert.doesNotThrow(() => {
          doc = project(input, preview, locale);
        });
        const raw = JSON.stringify(doc);
        assertClean(doc);
        assertClean(raw);
        assert.deepEqual([input, preview], before);
        assert.deepEqual(parseStudyExport(JSON.parse(raw)), doc);
        assert.equal(doc.schema, "waho.study-plan.v" + version);
        const courses = doc.terms.flatMap((t) => t.courses);
        assert.equal(courses.length, 35);
        assert.equal(courses.filter((c) => c.source === "existing").length, 9);
        assert.equal(
          courses.find((c) => c.code === "TEST 1100").title,
          "Public Catalog Title",
        );
        assert.equal(courses.find((c) => c.code === "CSE 1223").campus, "COL");
        assert.ok(doc.entryGuidance.length > 1);
        assert.ok(doc.entryGuidance.some((n) => n.source === link));
        assert.ok(doc.entryGuidance.some((n) => n.source !== link));
        assert.equal(doc.terms[3].totalLoad, 13.5);
        if (version === 2) {
          assert.deepEqual(doc.review.search.limitedBy, [
            "beam",
            "missing_evidence",
          ]);
          assert.ok(doc.findings.length > 1);
          const issues = new Map(doc.findings.map((f) => [f.id, f]));
          const sources = new Map(doc.sources.map((s) => [s.id, s]));
          assert.equal(issues.size, doc.review.distinctIssues);
          assert.ok(
            doc.findings.some(
              (f) => f.code === "forecast_only" && f.sourceIds.length,
            ),
          );
          assert.ok(doc.findings.some((f) => f.code !== "forecast_only"));
          for (const f of doc.findings)
            for (const id of f.sourceIds) assert.ok(sources.has(id));
          for (const c of courses) {
            if (c.sourceId) {
              assert.equal(sources.get(c.sourceId).campus, c.campus);
              assert.equal(sources.get(c.sourceId).term, c.observedTerm);
            }
            for (const id of c.reviewIds)
              assert.ok(issues.get(id).courses.includes(c.code));
          }
          assert.deepEqual(doc.risks[0].affected, ["CSE 3241"]);
        }
      },
    );
    test(
      "P03 | v" +
        version +
        " " +
        locale +
        " rejects nested values and arbitrary text in structural fields without echoing them",
      () => {
        for (const corrupt of [
          (i, p) => (p.picks[0].code = marker("untrustedCourse")),
          (i, p) => (p.picks[0].campus = marker("untrustedCampus")),
          (i, p) => (p.picks[0].estimatedHours = { meta: [hidden("hours")] }),
          (i) =>
            (i.catalog.offerings.find(
              (o) => o.code === "TEST 1100" && o.term === "1272",
            ).title = { extra: [marker("title")] }),
          (i) =>
            (i.plan.semesters[1].courses[0].number = hidden("courseNumber")),
        ]) {
          const [i, p] = synthetic();
          corrupt(i, p);
          rejected(() => project(i, p, locale));
        }
      },
    );
    test(
      "P04 | v" +
        version +
        " " +
        locale +
        " rejects tracking URLs and unknown keys without reflected diagnostics",
      () => {
        const doc = project(...synthetic(), locale);
        for (const suffix of [
          "?token=" + hidden("query"),
          "#" + marker("hash"),
        ]) {
          const invalid = structuredClone(doc);
          invalid.entryGuidance[0].source = link + suffix;
          rejected(() => parseStudyExport(invalid));
        }
        const extra = structuredClone(doc);
        extra.terms[0].courses[0][hidden("foreignKey")] =
          marker("foreignValue");
        rejected(() => parseStudyExport(extra));
      },
    );
  }

test("P05 | reviewed links survive unchanged and a trusted host does not authorize arbitrary paths or queries", () => {
  const approved = [
    "https://gpadmissions.osu.edu/programs/program.aspx?prog=0356",
    "https://csw.osu.edu/wp-content/uploads/2024/10/BSSW-Handbook-25.pdf#page=37",
    "https://ati.osu.edu/sites/ati/files/site-library/site-documents/Academic_Affairs/Campus%20Change%20Request%20Form%20-%20ATI%20Updated%20July%2020.pdf",
  ];
  for (const [version, project] of formats)
    for (const locale of locales) {
      const doc = project(...synthetic(), locale);
      for (const source of approved) {
        const copy = structuredClone(doc);
        copy.entryGuidance[0].source = source;
        assert.equal(parseStudyExport(copy).entryGuidance[0].source, source);
      }
      for (const source of [
        link + "/" + hidden("path"),
        link.replace("https://", "https://" + marker("account") + "@"),
        approved[0] + "&return=" + hidden("return"),
        approved[1] + "&name=" + hidden("pdf"),
        "https://osu.edu/user/" + marker("name"),
      ]) {
        const copy = structuredClone(doc);
        copy.entryGuidance[0].source = source;
        rejected(() => parseStudyExport(copy));
      }
      if (version === 2) {
        assert.equal(doc.locale, locale);
        assert.ok(
          doc.sources.length > 1 &&
            doc.sources.every((s) => s.url === "https://classes.osu.edu/"),
        );
        doc.sources[0].url += "?term=" + hidden("catalog");
        rejected(() => parseStudyExport(doc));
      }
    }
});

test("P06 | the history source keeps only observation terms and states, never section identifiers, notes or error bodies", () => {
  for (const locale of locales) {
    const [input, p] = synthetic();
    const item = p.picks.find((c) => c.code === "MATH 2366");
    item.observedTerm = "1262";
    item.history = {
      known: 2,
      observed: 2,
      reason: "limited",
      simulationOnly: true,
      error: marker("historyError"),
      evidenceRefs: [hidden("historyRef")],
      observations: ["1242", "1252", "1262"].map((term, j) => ({
        term,
        state: j === 0 ? "unknown" : "offered",
        note: marker("historyNote" + j),
        sectionId: marker("historySection" + j),
      })),
    };
    const doc = studyExportV2(input, p, locale);
    assertClean(doc);
    const exported = doc.terms
      .flatMap((t) => t.courses)
      .find((c) => c.code === item.code);
    assert.deepEqual(exported.history.observations, [
      { term: "1242", state: "unknown" },
      { term: "1252", state: "offered" },
      { term: "1262", state: "offered" },
    ]);
    const source = doc.sources.find((s) => s.id === exported.sourceId);
    assert.equal(source.kind, "history");
    assert.equal(source.term, item.observedTerm);
    assert.equal(source.campus, item.campus);
  }
});
test("P07 | unknown search limits cannot become links or free text", () => {
  const [input, p] = synthetic();
  p.report.limitedBy.push(link + "?state=" + hidden("limit"));
  const doc = studyExportV2(input, p, "zh");
  assertClean(doc);
  assert.ok(doc.review.search.limitedBy.every((v) => !v.includes("://")));
  assert.equal(doc.review.apply, "blocked");
});
