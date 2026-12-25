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
test("browsing includes every local subject, even when a major adds an older code", () => {
  const catalog = subjects.subjects.map((s) => s.code).sort();
  assert.ok(catalog.length > 200);
  assert.deepEqual(preferenceOptions("", [], true), catalog);
  for (const subjectsOnly of [true, false]) {
    assert.deepEqual(
      preferenceOptions(
        " ",
        [...courses, "PAST 1000", "PAST 1010"],
        subjectsOnly,
      ),
      [...catalog, "PAST"].sort(),
    );
    assert.equal(
      preferenceOptions("past", ["PAST 1000"], subjectsOnly)[0],
      "PAST",
    );
    const results = preferenceOptions("a", courses, subjectsOnly);
    const titles = subjects.subjects.filter((s) =>
      s.title.toLowerCase().includes("a"),
    );
    assert.ok(titles.length > 12);
    for (const { code } of titles) assert.ok(results.includes(code), code);
  }
  assert.deepEqual(
    preferenceOptions("PAST 10", ["PAST 1000", "PAST 1010"], false),
    ["PAST 1000", "PAST 1010"],
  );
});

test("long course suggestions have no fixed cutoff and keep the exact subject first", () => {
  const all = Array.from({ length: 45 }, (_, i) => "CSE " + (1000 + i));
  const match = preferenceOptions("cse", all, false);
  assert.equal(match[0], "CSE");
  assert.deepEqual(
    match.filter((s) => s.includes(" ")),
    all,
  );
  assert.deepEqual(preferenceOptions("cse1", all, false), all);
  assert.ok(
    !preferenceOptions("c", all, false).some((code) => code.includes(" ")),
  );
  assert.ok(!preferenceOptions("cse", all, true).includes("CSE 1000"));
  assert.deepEqual(
    preferenceOptions("computer science", all, false).slice(0, 2),
    ["CSE", "CSE 1000"],
  );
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
