import assert from "node:assert/strict";
import test from "node:test";
import { fixture, record } from "./reference-fixtures.mjs";
import {
  collegeEntry,
  relevantEntry,
  entryGuidance,
} from "../../src/lib/planning/college-entry.ts";
import {
  applicationWindow,
  evaluateEntry,
} from "../../src/lib/planning/entry-applicability.ts";

function route(entryPath, admission = "1282", code = "INFOSYS-BS") {
  const input = fixture({ children: [] });
  Object.assign(input.tree.program, {
    college: "Business",
    code,
    title: "Information Systems",
    category: "major",
    career: "UGRD",
    degree: "Bachelor of Science",
  });
  Object.assign(input.options, {
    entryPath,
    entryAsOf: "2027-08-15T04:00:00Z",
    degree: { admission },
    campuses: { 1278: "MNS", 1282: "COL" },
  });
  const preview = { terms: [{ term: "1278" }, { term: "1282" }], picks: [] };
  return { input, preview };
}
test("v1 stays stable while UI and v2 share two independent timelines and ID-scoped rules", () => {
  const { input, preview } = route("current_osu");
  record(input, "EXP 1100", "completed", "Autumn2026", 1, {
    title: "Transfer Student Survey",
  });
  input.plan.semesters.at(-1).creditOrigin = "transfer";
  const { relevantNow, upcoming, referenceOnly } = entryGuidance(
    input,
    preview,
    "en",
  );
  assert.equal(collegeEntry(input, preview, "en")[0].id, "fisher-onboarding");
  assert.equal(relevantNow[0].id, "fisher-current");
  assert.ok(relevantNow.some((n) => n.id === "campus-change"));
  assert.ok(
    relevantNow.some(
      (n) => n.id === "fisher-windows" && n.detail.includes("2027-08-15"),
    ),
  );
  assert.ok(
    upcoming.some(
      (n) => n.id === "fisher-onboarding" && /await|wait for/i.test(n.detail),
    ),
  );
  assert.ok(referenceOnly.some((n) => n.id === "fisher-transfer"));
  const visible = relevantEntry(input, preview, "en");
  assert.deepEqual(visible, [...relevantNow, ...upcoming]);
  assert.ok(!visible.some((n) => n.id === "fisher-transfer"));
  assert.deepEqual(
    visible.map((n) => n.id),
    relevantEntry(input, preview, "zh").map((n) => n.id),
  );
  preview.picks.push({ term: "1278", campus: "COL" });
  assert.deepEqual(relevantEntry(input, preview, "en"), visible);
  input.options.campuses["1278"] = "COL";
  assert.ok(
    !relevantEntry(input, preview, "en").some(
      (n) => n.id === "fisher-campus" || n.id === "campus-change",
    ),
  );
});
test("external, unknown, admitted and regional degrees never imply one another", () => {
  const get = (...args) => {
    const { input, preview } = route(...args);
    return relevantEntry(input, preview, "en");
  };
  const ext = get("external_transfer");
  assert.equal(ext[0].id, "fisher-transfer");
  assert.ok(
    !ext.some((n) => /fisher-(current|windows|onboarding|campus)/.test(n.id)),
  );
  for (const which of ["unknown", undefined])
    assert.deepEqual(
      get(which).map((n) => n.id),
      ["entry-current_osu", "entry-external_transfer"],
    );
  const admitted = get("current_osu", "admitted");
  assert.equal(admitted[0].id, "fisher-onboarding");
  assert.match(admitted[0].detail, /non.credit|no (course )?credit/i);
  assert.ok(!admitted.some((n) => n.id === "fisher-current"));
  assert.ok(
    !get("current_osu", "pending", "GENLBUS-BS").some((n) =>
      /fisher-|campus-change/.test(n.id),
    ),
  );
});
test("terms order independent milestones, then application before onboarding, with no evidence on reference routes", () => {
  const { input, preview } = route("current_osu", "1288");
  const current = () => entryGuidance(input, preview, "en");
  const { relevantNow, upcoming } = current();
  assert.equal(relevantNow[0].id, "campus-change");
  assert.match(relevantNow[0].title, /Spring 2028/);
  assert.match(relevantNow[1].title, /Autumn 2028/);
  assert.deepEqual(
    upcoming.map((n) => n.id),
    ["fisher-windows", "fisher-onboarding"],
  );
  input.options.entryPath = "external_transfer";
  input.options.entryEvidence = {
    courseHours: 50,
    postHighSchoolHours: 50,
    osuGpa: 3.99,
  };
  assert.ok(
    current().referenceOnly.every(
      (n) => !/GPA met|Credits met|unverified/.test(n.detail),
    ),
  );
  input.options.entryPath = "current_osu";
  input.options.degree.admission = "admitted";
  input.options.campuses["1278"] = "NWK";
  assert.match(
    current().relevantNow.find((n) => n.id === "fisher-campus").detail,
    /Carmen/,
  );
});
test("external applicants do not inherit OSU-only declaration or campus paperwork in other colleges", () => {
  for (const [college, code, forbidden] of [
    ["Architecture", "ARCH-BS", "architecture"],
    ["Architecture", "CRPLAN-BS", "planning-major"],
    ["Arts and Sciences", "MUSIC-BA", "music"],
    ["Engineering", "MECHENG-BS", "limited-requests"],
  ]) {
    const { input, preview } = route("external_transfer", "pending", code);
    Object.assign(input.tree.program, { college, title: "Unmatched" });
    const ext = relevantEntry(input, preview, "en");
    assert.ok(
      ext.some((n) => n.id.includes("transfer")),
      code,
    );
    assert.ok(
      !ext.some((n) => n.id === forbidden || n.id === "campus-change"),
      code,
    );
    input.options.entryPath = "current_osu";
    const now = relevantEntry(input, preview, "en");
    assert.ok(
      now.some((n) => n.id === forbidden),
      code,
    );
    assert.ok(!now.some((n) => n.id.includes("transfer")), code);
  }
});
test("admission and campus-change evidence is independent, graded, conservative and date-aware", () => {
  const full = {
    courseHours: 23,
    examHours: 3,
    postHighSchoolHours: 23,
    gradedOsuHours: 12,
    osuGpa: 3.1,
    writingGrade: "C",
    mathGrade: "C",
  };
  const sample = evaluateEntry(full);
  assert.equal(sample.hours, "met");
  assert.equal(sample.campusHours, "unmet");
  assert.equal(sample.campusGpa, "met");
  assert.equal(sample.writing, "met");
  assert.equal(evaluateEntry({ ...full, mathGrade: "C-" }).math, "unmet");
  assert.equal(
    evaluateEntry({ ...full, writingGrade: "PA" }).writing,
    "unknown",
  );
  for (const [key, field, min] of [
    ["hours", "courseHours", 26],
    ["graded", "gradedOsuHours", 12],
    ["gpa", "osuGpa", 3.1],
    ["campusGpa", "osuGpa", 2],
    ["campusHours", "postHighSchoolHours", 30],
  ]) {
    for (const [offset, state] of [
      [-0.01, "unmet"],
      [0, "met"],
      [0.01, "met"],
    ])
      assert.equal(
        evaluateEntry({ [field]: min + offset, examHours: 0 })[key],
        state,
      );
    assert.equal(evaluateEntry({})[key], "unknown");
  }
  const { input, preview } = route("current_osu", "pending");
  input.options.priorCredits = 180;
  assert.match(
    relevantEntry(input, preview, "en")[0].detail,
    /unknown|confirm|unverified/i,
  );
});
test("spring entry uses previous-year New York civil dates including both boundary days", () => {
  for (const [asOf, status] of [
    ["2027-08-15T03:59:59Z", "upcoming"],
    ["2027-08-15T04:00:00Z", "open"],
    ["2027-09-16T03:59:59Z", "open"],
    ["2027-09-16T04:00:00Z", "expired"],
    ["2027-09-16", "unknown"],
    [undefined, "unknown"],
  ]) {
    const w = applicationWindow("1282", asOf);
    assert.equal(w.status, status);
    assert.equal(w.start, "2027-08-15");
    assert.equal(w.end, "2027-09-15");
  }
  assert.equal(
    applicationWindow("pending", "2027-08-15T04:00:00Z").status,
    "unknown",
  );
  assert.equal(
    applicationWindow("1284", "2028-01-01T04:59:59Z").status,
    "upcoming",
  );
  const { input, preview } = route("current_osu");
  input.options.entryAsOf = "2028-01-01T05:00:00Z";
  assert.ok(
    !relevantEntry(input, preview, "en").some((n) => n.id === "fisher-windows"),
  );
});

test("official directory matches catalog titles even for new codes without turning specializations into blanket rules", () => {
  const entry = (college, title) =>
    entries(college, "FUTURE-BS", { extra: { title } }).find(
      (n) => n.id === "major-criteria",
    );
  assert.match(
    entry("Education and Human Ecology", "Middle Childhood Education").detail,
    /2\.5.*2\.75/,
  );
  assert.match(entry("Business", "Economics").detail, /application/);
  assert.match(entry("Arts and Sciences", "Economics").detail, /no GPA cutoff/);
  assert.equal(entry("Arts and Sciences", "Communication"), undefined);
  assert.equal(entry("Arts and Sciences", "Hist"), undefined);
});

test("overlapping attempts and missing dates are never proof of a grade or a valid enrollment window", () => {
  const { input, preview } = route("current_osu");
  record(input, "MATH 1151", "completed", "Autumn2026", 5, { bdpGrade: "C-" });
  input.plan.semesters.at(-1).creditOrigin = "institutional";
  const summary = () => relevantEntry(input, preview, "en")[0].detail;
  assert.match(summary(), /Math below minimum/);
  record(input, "MATH 1151", "completed", "Spring2027", 5, { bdpGrade: "A" });
  input.plan.semesters.at(-1).creditOrigin = "institutional";
  assert.match(summary(), /Math unverified/);
  input.options.entryAsOf = "2027-02-30T12:00:00Z";
  assert.equal(
    applicationWindow("1282", input.options.entryAsOf).status,
    "unknown",
  );
  input.options.entryEvidence = {
    courseHours: 26,
    writingGrade: "C",
    mathGrade: "C",
    osuGpa: 3.4,
    gradedOsuHours: 12,
  };
  assert.match(summary(), /Credits met/);
  assert.doesNotMatch(summary(), /admitted/i);
  input.options.degree.admission = "admitted";
  input.options.entryEvidence.onboarding = "workshop";
  assert.ok(
    !relevantEntry(input, preview, "en").some(
      (n) => n.id === "fisher-onboarding",
    ),
  );
});

function entries(
  college,
  code,
  { locale = "en", campus = "COL", extra = {} } = {},
) {
  const input = fixture({ children: [] });
  Object.assign(input.tree.program, {
    college,
    code,
    title: "Untrusted title",
    category: "major",
    career: "UGRD",
    degree: "Bachelor of Science",
    hold: false,
    ...extra,
  });
  input.options.campuses = { 1272: campus, 1278: "COL" };
  input.options.degree = { admission: "admitted" };
  const preview = { terms: [{ term: "1272" }, { term: "1278" }], picks: [] };
  const before = structuredClone({ input, preview });
  const notes = collegeEntry(input, preview, locale);
  assert.deepEqual({ input, preview }, before);
  assert.equal(new Set(notes.map((n) => n.id)).size, notes.length);
  for (const { title, detail, source } of notes) {
    assert.ok(title && detail);
    assert.ok(!detail.includes("Untrusted title"));
    const url = new URL(source);
    assert.equal(url.protocol, "https:");
    assert.match(url.hostname, /\.osu\.edu$/);
  }
  return notes;
}
const details = (...args) =>
  entries(...args)
    .map((n) => n.detail)
    .join(" ");

test("Fisher shows first-semester alternatives, lock and separate applications even after admission", () => {
  const notes = entries("Business", "INFOSYS-BS", { campus: "MNS" });
  assert.match(notes[0].detail, /BUSADM 1200.*or.*Major Change Workshop/);
  assert.match(notes[0].detail, /lock.*until/i);
  assert.equal(
    notes[0].source,
    "https://fisher.osu.edu/undergraduate/admissions/current-buckeyes",
  );
  const all = notes.map((n) => n.detail).join(" ");
  assert.match(all, /3\.10.*26.*12/);
  assert.match(all, /Mansfield/);
  assert.match(all, /already admitted.*(skip|again|reapply)/i);
  assert.match(all, /international.*60/i);
  assert.ok(notes.some((n) => n.source.endsWith("/future-students")));
  const chinese = details("Business", "ACCTING-BS", {
    campus: "NWK",
    locale: "zh",
  });
  assert.match(chinese, /BUSADM 1200.*或.*线下.*研讨会/);
  assert.match(chinese, /注册锁/);
  assert.match(chinese, /Carmen/);
  assert.doesNotMatch(details("Business", "GENLBUS-BS"), /BUSADM 1200/);
});
test("regional entry differs by program, including limited-capacity and petition routes", () => {
  assert.match(
    details("Engineering", "MECHENG-BS", { campus: "MNS" }),
    /May 1/,
  );
  assert.match(
    details("Engineering", "CIVENG-BS", { campus: "LMA" }),
    /no separate Request to Enroll/i,
  );
  assert.doesNotMatch(
    details("Engineering", "ENGTECH-BS", { campus: "LMA" }),
    /30 post|May 1/,
  );
  assert.match(
    details("Architecture", "ARCH-BS", { campus: "MRN" }),
    /KNOW 2300/,
  );
  assert.doesNotMatch(details("Architecture", "CRPLAN-BS"), /KNOW 2300/);
  assert.match(
    details("Arts and Sciences", "INTDSN-BSD", { campus: "LMA" }),
    /Design Foundations Petition/,
  );
  assert.match(details("Arts and Sciences", "CPTRINF-BS"), /CIS advisor/);
});
test("non-course gates stay scoped to the selected major and school", () => {
  for (const [college, code, match] of [
    ["Arts and Sciences", "COMM-BA", /Carmen/],
    ["Arts and Sciences", "PSYCH-BS", /100%/],
    ["Arts and Sciences", "MATH-BS", /Carmen/],
    ["Arts and Sciences", "NEURO-BS", /declaration session/i],
    ["Arts and Sciences", "MVNGIMG-BA", /portfolio/i],
    ["Agriculture", "PGM-BS", /handicap/],
    ["Undergraduate Medicine", "BIOMSCI-BS", /first.year|freshmen/i],
    ["Education and Human Ecology", "SPRTIND-BS", /2\.75/],
    ["Health & Rehabilitation Sci", "RADSCI-BS", /8 hours/],
    ["Dental Hygiene", "DENTHYG-BS", /20 hours/],
    ["Nursing", "NURSING-BS", /first Friday/],
    ["Public Health", "PUBHLTH-BS", /PUBHLTH 2010/],
    ["Social Work", "SOCWORK-BS", /declaration/i],
    ["Pharmacy", "PHARMSC-BS", /2\.5/],
    ["Environment & Natural Resource", "ENVSCI-BS", /2\.0/],
    ["Undergraduate John Glenn Col, Public Affairs", "PUBMLP-BA", /Columbus/],
    ["Chase Center Civ, Culture, Soc", "CIVICLL-BA", /Chase|Civics/],
    ["Agricultural Tech. Institute", "AGRIBUS-AS", /ATI/],
  ]) {
    const en = details(college, code, { campus: "MNS" });
    assert.match(en, match, code);
    assert.doesNotMatch(en, /BUSADM 1200/);
    assert.match(
      details(college, code, { locale: "zh", campus: "MNS" }),
      /\p{Script=Han}/u,
    );
  }
  assert.doesNotMatch(details("Nursing", "RNNURS-BS"), /first Friday/);
  assert.doesNotMatch(details("Dental Hygiene", "DNHBDCP-BS"), /20 hours/);
  assert.doesNotMatch(
    details("Health & Rehabilitation Sci", "RADDCP-BS"),
    /8 hours/,
  );
});
test("never infer a bachelor's route from a minor, inactive catalog entry, unknown division or graduate study", () => {
  for (const extra of [
    { category: "minor" },
    { career: "GRAD" },
    { hold: true },
    { degree: "Associate of Arts" },
  ]) {
    assert.deepEqual(entries("Business", "ACCTING-BS", { extra }), []);
  }
  assert.deepEqual(entries("Unlisted", "ACCTING-BS"), []);
});
