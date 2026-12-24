import assert from "node:assert/strict";
import test from "node:test";
import subjects from "../../data/planning/subjects.json" with { type: "json" };
import {
  paceCodes,
  preferenceOptions,
  subjectName,
  suggestedSubjects,
  studyCourses,
} from "../../src/lib/planning/study-subjects.ts";

const courses = studyCourses({
  nodes: [
    { options: ["MATH 1151", "STAT 2450.01H", "CSE 1223"] },
    { options: ["CSE 1223", "ACCTMIS 2200", "MATH 1151", "CSE 2123"] },
  ],
});
test("catalog subjects are discoverable by English, Chinese and code without remote reads", () => {
  for (const { code, title } of subjects.subjects) {
    assert.equal(subjectName(code, "en"), title);
    assert.notEqual(subjectName(code, "zh"), code);
    for (const term of [code, title, subjectName(code, "zh")]) {
      assert.equal(preferenceOptions(term, [], true)[0], code);
      assert.deepEqual(paceCodes(term, true), [code], term);
    }
  }
  for (const [input, code] of [
    ["数学", "MATH"],
    ["心理", "PSYCH"],
    ["financ", "BUSFIN"],
    ["商分", "BUSOBA"],
    ["计算机", "CSE"],
    ["computer sci", "CSE"],
    ["传播学", "COMM"],
    ["统计", "STAT"],
    ["Information Systems", "ACCTMIS"],
  ]) {
    assert.equal(preferenceOptions(input, courses, true)[0], code, input);
  }
  assert.deepEqual(preferenceOptions("not a real subject", courses, true), []);
});

test("degree-specific course options and shortcuts keep complete variants, omit duplicates and keep interests subject-only", () => {
  assert.deepEqual(preferenceOptions("1151", courses, false), ["MATH 1151"]);
  assert.deepEqual(preferenceOptions("统计2450", courses, false), [
    "STAT 2450.01H",
  ]);
  assert.deepEqual(preferenceOptions("cse 12", courses, false), ["CSE 1223"]);
  assert.deepEqual(preferenceOptions("MATH 1151", courses, true), []);
  assert.deepEqual(preferenceOptions("1234", courses, false), []);
  assert.ok(!preferenceOptions("CSE", courses, true).includes("CSE 1223"));
  assert.ok(suggestedSubjects(courses, true).includes("CSE"));
  assert.equal(new Set(courses).size, courses.length);
});

test("pasted bilingual names and manual codes give canonical solver input, never fuzzy assignments", () => {
  assert.deepEqual(paceCodes("数学、Math，统计学;Psychology", true), [
    "MATH",
    "STAT",
    "PSYCH",
  ]);
  assert.deepEqual(
    paceCodes("计算机1223, CSE 1223, 未知学科", false),
    "invalid",
  );
  assert.deepEqual(paceCodes("统计学 2450.01H，数学1151、STAT", false), [
    "STAT 2450.01H",
    "MATH 1151",
    "STAT",
  ]);
  assert.equal(paceCodes("MATH1151", true), "invalid");
  assert.deepEqual(
    paceCodes("MATH, Civics, Law, and Leadership、体育、健身与健康促进", true),
    ["MATH", "CIVICLL", "KNSFHP"],
  );
});
