import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./reference-fixtures.mjs";
import { collegeEntry } from "../../src/lib/planning/college-entry.ts";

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
