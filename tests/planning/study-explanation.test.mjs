import test from "node:test";
import assert from "node:assert/strict";
import { fixture, studySample } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { probeRisks } from "../../src/lib/planning/study-risk.ts";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import { studySourceUrl } from "../../src/lib/planning/study-source-url.ts";
import { reasons } from "../../src/lib/planning/study-finding-copy.ts";
import {
  explainFinding,
  explainStudy,
} from "../../src/lib/planning/study-explanation.ts";

function sample() {
  const [input, p] = studySample();
  Object.assign(input.tree.program, {
    category: "major",
    college: "Business",
    code: "INFOSYS-BS",
    degree: "Bachelor of Science",
  });
  return [input, p];
}
function risk(outcome = "incomplete") {
  return {
    course: "MATH 2366",
    term: "1292",
    affected: ["CSE 3241", "CSE 3232"],
    event: "missed",
    outcome,
    provenDelayTerms: null,
    validatedTerms: ["1272", "1292"],
    candidateTerms: ["1272", "1282", "1292"],
    latestCandidate: "1292",
    unexploredTerms: ["1282"],
    key: "PRIVATE",
    reason: "PRIVATE",
  };
}
test("same roots merge without inventing course-term joins, sources stay registered", () => {
  const [input, p] = sample(),
    raw = studyExportV2(input, p, "en");
  const rows = explainStudy(input, p, "en"),
    zh = explainStudy(input, p, "zh");
  assert.ok(raw.findings.filter((f) => f.code === "forecast_only").length > 1);
  assert.equal(rows.filter((r) => r.code === "forecast_only").length, 1);
  assert.deepEqual(
    rows.map((r) => [r.code, r.pairs, r.sources]),
    zh.map((r) => [r.code, r.pairs, r.sources]),
  );
  assert.ok(
    rows.flatMap((r) => r.sources).every((s) => s === studySourceUrl(s)),
  );
  assert.ok(
    rows.flatMap((r) => r.sources).some((s) => s.includes("fisher.osu.edu/")),
  );
  const visit = rows.find((r) => r.code === "visit_review");
  assert.match(visit.question, /CSE 1223/);
  assert.match(visit.question, /2027/);
  assert.match(visit.question, /Mansfield.*Columbus/);
  assert.match(
    zh.find((r) => r.code === "visit_review").question,
    /曼斯菲尔德.*哥伦布/,
  );
  assert.match(rows.find((r) => r.code === "forecast_only").basis, /2026|2027/);
  assert.match(visit.question, /approval/i);
  assert.match(visit.question, /billing/i);
  assert.ok(
    !visit.pairs.some((r) => r.course === "CSE 1223" && r.term !== "1278"),
  );
  for (const row of rows)
    assert.ok(row.title && row.basis && row.impact && row.next && row.question);
  assert.deepEqual(rows, explainStudy(input, p, "en"));
});
test("explanations only use public codes, scheduled terms and registered URLs, never raw titles, scores, nested data or URL payloads", () => {
  const [input, p] = sample();
  input.tree.program.title = "PRIVATE_TITLE";
  p.checks[1].detail = "PRIVATE_RULE";
  p.key = "PRIVATE_FINGERPRINT";
  p.picks[0].review = ["PRIVATE_GRADE"];
  Object.assign(input.plan.semesters[0].courses[0], {
    grade: "PRIVATE_GRADE",
    notes: "PRIVATE_NOTES",
    title: "PRIVATE_COURSE",
  });
  p.gaps.push({
    kind: "prior",
    path: "PRIVATE_PATH",
    title: "PRIVATE_NAME",
    detail: "PRIVATE_DETAIL",
  });
  p.risks = [risk()];
  const rows = explainStudy(input, p, "en"),
    q = rows.map((r) => r.question).join("\n");
  assert.match(q, /MATH 2366/);
  assert.doesNotMatch(
    q,
    /PRIVATE|PAST 1100|https?:|%25|@|GPA|grade|fingerprint/i,
  );
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE|PAST 1100/);
  const doc = studyExportV2(input, p, "en"),
    finding = doc.findings.find((f) => f.code === "visit_review");
  Object.assign(finding, {
    id: "PRIVATE",
    courses: [...finding.courses, "PRIVATE 1000", "PRIVATE\nDATA"],
    terms: ["1278", "private"],
    detail: { nested: "PRIVATE" },
  });
  for (const s of doc.sources) s.url = "https://classes.osu.edu/?q=%2550RIVATE";
  const item = explainFinding(finding, "en", doc);
  assert.deepEqual(item.sources, []);
  assert.doesNotMatch(JSON.stringify(item), /PRIVATE|%25/i);
  assert.match(item.question, /CSE 1223/);
});
test("forceTerm questions distinguish two requested moves while keeping one original course", () => {
  const code = "TEST 1101";
  const input = fixture(code);
  const preview = solveReference(input);
  const risks = ["1278", "1282"].flatMap((term) =>
    probeRisks(input, preview, {
      request: { event: { kind: "forceTerm", code, term } },
    }),
  );
  for (const [locale, first, second] of [
    ["en", /Spring 2027.*Autumn 2027/, /Spring 2027.*Spring 2028/],
    ["zh", /2027 春季.*2027 秋季/, /2027 春季.*2028 春季/],
  ]) {
    const rows = explainStudy(input, { ...preview, risks }, locale).filter(
      (r) => r.event === "forceTerm",
    );
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.destinationTerm),
      ["1278", "1282"],
    );
    for (const [i, expected] of [first, second].entries()) {
      assert.match(rows[i].basis, expected);
      assert.match(rows[i].question, expected);
      assert.deepEqual(rows[i].pairs, [{ course: code, term: "1272" }]);
    }
  }
});

test("the event scope and verified alternatives survive translation; no negative claim on timeout", () => {
  const [input, p] = sample();
  for (const locale of ["zh", "en"]) {
    p.risks = [risk()];
    const incomplete = explainStudy(input, p, locale).find(
      (i) => i.event === "missed",
    );
    assert.match(
      incomplete.impact,
      locale === "zh" ? /本次分析未完成/ : /analysis is incomplete/i,
    );
    assert.doesNotMatch(
      incomplete.impact,
      /no complete|no schedule|无解|无法完成|延迟/i,
    );
    assert.doesNotMatch(incomplete.next, /2028|2027/);
    p.risks = [{ ...risk("proved_no_in_horizon"), conditionalChain: true }];
    const absent = explainStudy(input, p, locale).find(
      (i) => i.event === "missed",
    );
    assert.match(
      absent.impact,
      locale === "zh" ? /规划期内/ : /within this planning window/i,
    );
    assert.match(absent.basis, /MATH 2366/);
    assert.match(absent.impact, /CSE 3241/);
    assert.match(absent.next, /2027/);
    assert.match(
      absent.next,
      locale === "zh" ? /事前|未错过/ : /in advance|before missing/i,
    );
    assert.match(absent.question, locale === "zh" ? /错过/ : /miss/i);
    assert.match(absent.impact, locale === "zh" ? /可能关联/ : /possible/i);
    assert.doesNotMatch(absent.next, /2028/);
    // Conflicting timing evidence cannot turn an unexplored term into advice.
    p.risks[0].validatedTerms.push("1282");
    const conflict = explainStudy(input, p, locale).find(
      (i) => i.event === "missed",
    );
    assert.doesNotMatch(conflict.next, /2028/);
    p.risks = [{ ...risk("witness_later"), provenDelayTerms: 2 }];
    const later = explainStudy(input, p, locale).find(
      (i) => i.event === "missed",
    );
    assert.match(later.impact, locale === "zh" ? /2 个学期/ : /2 terms/);
  }
});
test("every stable reason has a bilingual template and malformed claims stay unknown", () => {
  const [input, p] = sample(),
    doc = studyExportV2(input, p, "en");
  for (const code of Object.keys(reasons)) {
    const f = {
      ...doc.findings[0],
      code,
      courses: [],
      terms: [],
      sourceIds: [],
    };
    for (const locale of ["zh", "en"]) {
      const r = explainFinding(f, locale, doc);
      assert.equal(r.code, code);
      assert.ok(r.title && r.basis && r.impact && r.next && r.question);
      assert.doesNotMatch(
        JSON.stringify(r),
        /undefined|guaranteed|一定批准|保证毕业/,
      );
    }
  }
  const bad = explainFinding(
    { ...doc.findings[0], code: "PRIVATE" },
    "en",
    doc,
  );
  assert.equal(bad.code, "source_unavailable");
});
test("zero-budget search preserves unknown and requests evidence without raw solver data", () => {
  const input = fixture({ children: ["TEST 1210", "TEST 2210"] }),
    p = solveReference(input, { deadline: 0 });
  const rows = explainStudy(input, p, "zh");
  const limited = rows.find((r) => r.code === "search_incomplete");
  assert.match(limited.impact, /本次分析未完成/);
  assert.match(limited.basis, /时间/);
  assert.doesNotMatch(JSON.stringify(rows), /无解|无法毕业|undefined|PRIVATE/);
});
