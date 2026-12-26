import test from "node:test";
import assert from "node:assert/strict";
import { historyQuery } from "../../src/lib/history/query.ts";
import {
  reviewBatch,
  reviewCase,
  validateDecision,
} from "../../src/lib/history/review.ts";

const report = "https://foia.grades.llc/schools/osu/requests/c995479e";
const row = {
  key: "1268/010101",
  term: "1268",
  class_number: "010101",
  campus: "MNS",
  subject: "TEST",
  catalog: "7000.10",
  stamp: "synthetic",
  inferred: false,
  disputed: true,
  collision: false,
  grade_url: report,
  schedule_url: null,
};
const claim = {
  kind: "evaluation",
  campus: "MNS",
  subject: "TEST",
  catalog: "7000.1",
  course_id: null,
  offering: null,
  career: null,
  cancelled: false,
};

test("only trailing fractional padding within the public course domain is reviewable", () => {
  const examples = [
    ["7000.1", "7000.10", true],
    ["7000.1", "7000.100", true],
    ["7000.10", "7000.100", true],
    ["7000.01", "7000.010", true],
    ["7000", "7000.0", false],
    ["7000.00", "7000.0", false],
    ["7000.01", "7000.1", false],
    ["07000.10", "7000.10", false],
    ["7000.10H", "7000.1", false],
    ["7000.1", "7000.1000", false],
    ["70.10", "70.1", false],
    ["170000.1", "170000.10", false],
  ];
  for (const [a, b, expected] of examples) {
    for (const [catalog, evaluation] of [
      [a, b],
      [b, a],
    ]) {
      const c = reviewCase({
        ...row,
        catalog,
        claims: [{ ...claim, catalog: evaluation }],
      });
      assert.equal(c.code, "TEST " + catalog);
      assert.equal(c.claims[0].catalog, evaluation);
      assert.equal(c.eligible, expected, catalog + " vs " + evaluation);
      if (!expected)
        assert.throws(() => validateDecision(c, c, "release"), {
          code: "invalid_decision",
        });
    }
  }
  const badSubject = "A".repeat(21);
  assert.equal(
    reviewCase({
      ...row,
      subject: badSubject,
      claims: [{ ...claim, subject: badSubject }],
    }).eligible,
    false,
  );
  for (const subject of ["MATH", "TEST"]) {
    assert(
      historyQuery.safeParse({ campus: "MNS", codes: [subject + " 0110.02H"] })
        .success,
    );
    assert(
      !historyQuery.safeParse({
        campus: "MNS",
        codes: [subject + " 7000.1000"],
      }).success,
    );
  }
});

test("a batch cannot repeat a physical key, exceed 50 keys or claim a false target", () => {
  const current = reviewCase({ ...row, claims: [claim] });
  const { key, digest, revision } = current;
  const item = { key, digest, revision };
  const accepted = (items) =>
    reviewBatch.safeParse({
      decision: "release",
      note: "Synthetic evidence",
      items,
    }).success;
  const many = Array.from({ length: 51 }, (_, i) => ({
    ...item,
    key: "1268/" + (i + 1),
  }));
  assert(accepted(many.slice(0, 50)));
  assert(!accepted(many));
  assert(!accepted([item, item]));
  assert.throws(
    () =>
      validateDecision(current, { ...item, target: "TEST 7000.1" }, "release"),
    { code: "stale" },
  );
});

test("each course change is invalidated by altered source, term, class, campus, code or claims", () => {
  const changes = [
    [
      "1238/37114",
      "MNS",
      "ENGLISH 2271",
      "ENGLISH 3271",
      "schedule",
      "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20234.html",
      "a12a0e353eb4873d546fa8edca14ca420faa0730f0e8d446d7c6e91e74f0649c",
    ],
    [
      "1242/4980",
      "COL",
      "BUSOBA 7332.01",
      "BUSOBA 7332",
      "grade",
      report,
      "3634a5d57d1e2a3ab9b5d10cc9b34366b9fd542e3391f5773ec6d461ddf4f24a",
    ],
    [
      "1258/11452",
      "COL",
      "TLCTE 8610",
      "EDUTL 8610",
      "grade",
      "https://foia.grades.llc/schools/osu/requests/71e861cb",
      "9f57659f1b5589ea83e310193c93c49ddea28cadfc1bc38a0df98af280b97d71",
    ],
  ];
  for (const [key, campus, history, evaluation, kind, url, sha] of changes) {
    const [term, class_number] = key.split("/");
    const [subject, catalog] = history.split(" ");
    const [alias, number] = evaluation.split(" ");
    const other = { ...claim, campus, subject: alias, catalog: number };
    const input = {
      ...row,
      key,
      campus,
      term,
      class_number,
      subject,
      catalog,
      grade_url: null,
      [kind + "_url"]: url,
      [kind + "_sha"]: sha,
      claims: [other],
    };
    const pass = reviewCase(input);
    assert.equal(pass.eligible, true, key);
    assert.equal(pass.change.to, kind === "grade" ? history : evaluation);
    const previous = { id: "1", digest: pass.digest, decision: "release" };
    for (const patch of [
      { class_number: "0" + class_number, key: term + "/0" + class_number },
      { term: "1268", key: "1268/" + class_number },
      { campus: "MRN", claims: [{ ...other, campus: "MRN" }] },
      { [kind + "_sha"]: "a".repeat(64) },
      {
        [kind + "_url"]:
          kind === "grade"
            ? report.slice(0, -8) + "fffedcba"
            : "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20244.html",
      },
      { catalog: "7000.22" },
      { claims: [{ ...other, catalog: "7000.22" }] },
      { claims: [other, { ...other, kind: "catalog" }] },
    ]) {
      const changed = reviewCase({ ...input, ...patch }, previous);
      assert(!changed.eligible, key + " changed " + Object.keys(patch));
      assert.equal(changed.state, "pending");
      assert.equal(changed.changed, true);
    }
  }
});
