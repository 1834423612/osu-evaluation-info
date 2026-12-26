import { strict as assert } from "node:assert";
import test from "node:test";
import { relevantEntry } from "../../src/lib/planning/college-entry.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { studySourceUrl } from "../../src/lib/planning/study-source-url.ts";
import {
  programSteps,
  programSources,
} from "../../src/lib/planning/transition-programs.ts";
import { fixture, record, termCodes } from "./reference-fixtures.mjs";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import { parseStudyExport } from "../../src/lib/planning/study-export-schema.ts";
import { explorationStartSchema } from "../../src/lib/planning/model.ts";

test("unlisted home campus can plan local preparation without waiving a degree campus or inventing a move", () => {
  for (const code of ["NUR-PRE", "NURSING-BS", "DATA-BS"]) {
    const restricted = code === "DATA-BS" ? "CSE 3241" : "NURSING 2271";
    const f = fixture(
      { children: ["PSYCH 1100", restricted] },
      { campus: "WST" },
    );
    for (const row of f.catalog.offerings)
      if (row.code === restricted)
        row.rules = [
          {
            kind: "restriction",
            text: "Open only to majors in the program.",
            mentions: [],
          },
        ];
    f.options.degree = {
      entry: "1268",
      admission: "pending",
      graduation: "1288",
      education: "new",
    };
    Object.assign(f.tree.program, {
      code,
      category: code === "NUR-PRE" ? "pre_major" : "major",
      degree: "Bachelor of Science",
      college: "Nursing",
      campuses: ["COL", "MNS"],
    });
    f.options.exploration = {
      start: "1268",
      role: "change",
      code: "HLTHPR-PRE",
    };
    const result = solveReference(f);
    assert(result.gaps.some((g) => g.kind === "campus" && g.detail === "WST"));
    assert.deepEqual(
      result.picks.map((p) => p.code),
      ["PSYCH 1100"],
    );
    assert.notEqual(result.report.evidence.eligibility, "confirmed");
    for (const p of result.picks) assert(p.conditional && p.campus === "WST");
    if (code === "DATA-BS") {
      delete f.options.exploration;
      assert.deepEqual(solveReference(f).picks, []);
    }
  }
});
test("private data is not persisted as an EXP code or emitted as grades in guidance exports", () => {
  const f = study("NURSING-BS");
  f.tree.program.college = "Nursing";
  f.options.entryEvidence = { osuGpa: 3.8123, combinedGpa: 3.8976 };
  f.options.exploration = { start: "1268", role: "change", code: "HLTHPR-PRE" };
  assert(explorationStartSchema.safeParse(f.options.exploration).success);
  assert(
    !explorationStartSchema.safeParse({
      ...f.options.exploration,
      code: "PERSONAL",
    }).success,
  );
  const result = solveReference(f);
  for (const locale of ["en", "zh"]) {
    const doc = studyExportV2(f, result, locale);
    assert.doesNotThrow(() => parseStudyExport(doc));
    assert(
      doc.entryGuidance.some((row) =>
        row.source.endsWith("/second-year-enrollment"),
      ),
    );
    assert(
      !/3\.8123|3\.8976|HLTHPR-PRE|entryEvidence|personalResult/.test(
        JSON.stringify(doc),
      ),
    );
  }
});

function study(code, campus = "COL") {
  const input = fixture("TEST 1111", { campus });
  Object.assign(input.tree.program, {
    code,
    degree: "Bachelor of Science",
    category: "major",
  });
  input.options.entryPath = "current_osu";
  input.options.degree = {
    entry: "1228",
    admission: "pending",
    graduation: "1288",
    education: "new",
  };
  return input;
}
const pick = (code, term, campus = "COL") => ({ code, term, campus });
function notes(input, picks = [], locale = "en") {
  return programSteps(
    input,
    { terms: termCodes.map((term) => ({ term })), picks },
    locale,
  );
}
const summary = (input, picks = [], locale = "en") =>
  notes(input, picks, locale)
    .map((n) => n.title + " " + n.detail)
    .join(" ");
function done(
  input,
  code,
  grade = "B",
  term = "Autumn2026",
  origin = "institutional",
) {
  record(input, code, "completed", term, 3, { bdpGrade: grade });
  input.plan.semesters.at(-1).creditOrigin = origin;
}
function declare(input, code) {
  input.plan.documents = [
    { id: "a", source: "standard-audit", auditMode: "official" },
  ];
  input.plan.programs = [
    { id: "x", code, documentId: "a", declaration: "declared" },
  ];
}

test("DATA requires both OSU graded baskets by the prior academic cutoff, never an inferred pre-major start", () => {
  const i = study("DATA-BS");
  declare(i, "DATA-PRE");
  done(i, "CSE 2221", "C-");
  done(i, "STAT 3201", "A", "Spring2026", "transfer");
  const text = summary(i);
  assert.match(text, /1\/2/);
  assert.match(text, /two full semesters/i);
  assert.doesNotMatch(text, /202[2-9]/);
  i.options.degree.admission = "1278";
  assert.match(summary(i, [pick("MATH 1172", "1274")]), /too late/i);
  assert.match(summary(i, [pick("MATH 1172", "1272")]), /planned/i);
  done(i, "MATH 2568", "C-", "Spring2027");
  assert.match(summary(i), /2\/2/);
  i.options.degree.admission = "1274";
  assert.match(summary(i), /1\/2/);
  i.options.degree.admission = "1272";
  assert.match(summary(i), /0\/2/);
});
test("a higher number alone cannot turn an unrelated CSE, math or incomplete exam into an accepted grade", () => {
  const i = study("DATA-BS");
  done(i, "CSE 9999", "A");
  done(i, "MATH 1151", "A");
  done(i, "MATH 1152", "S");
  done(i, "MATH 1172", "EM");
  assert.match(summary(i), /0\/2/);
  assert.match(summary(i), /verify|review/i);
});
test("neuroscience keeps first-semester survey, two B grades and unresolved credit records separate", () => {
  const i = study("NEURO-BS");
  done(i, "NEUROSC 1100H", "B");
  done(i, "PSYCH 3313", "B-");
  done(i, "NEUROSC 3000", "B");
  i.options.entryEvidence = {
    osuGpa: 2.99,
    courseHours: 24,
    gradedOsuHours: 12,
  };
  const text = summary(i);
  assert.match(text, /2\/3/);
  assert.match(text, /below[^.]*PSYCH 3313/i);
  assert.match(text, /below[^.]*3\.0|3\.0[^.]*below/i);
  assert.match(text, /On record 24 total credits/);
  assert.doesNotMatch(text, /2022|2023/);
  assert.match(summary(i, [], "zh"), /3 学期/);
  done(i, "NEUROSC 3000", "C");
  assert.match(summary(i), /1\/3/);
});
test("exercise science requires both chemistries, without credit for planned, conflicting or abandoned choices", () => {
  const i = study("EXERSCI-BS");
  done(i, "ENGLISH 1110.01", "C-");
  done(i, "MATH 1151", "A");
  done(i, "CHEM 1210", "C-");
  record(i, "BIOLOGY 1113", "in-progress", "Spring2027");
  record(i, "CHEM 1220", "planned", "Autumn2027", 3, {
    evidenceRole: "option",
  });
  const text = summary(i);
  assert.match(text, /3\/5/);
  assert.match(text, /in progress[^.]*BIOLOGY 1113/i);
  assert.match(text, /not found[^.]*CHEM 1220/i);
  assert.match(
    summary(i, [pick("CHEM 1220", "1278")]),
    /planned[^.]*CHEM 1220/i,
  );
  done(i, "CHEM 1210", "C-");
  i.plan.semesters.at(-1).courses[0].credits = 5;
  assert.match(summary(i), /2\/5/);
});
test("public health keeps 12 graded OSU hours separate from regional 30 OSU hours and from credit by exam", () => {
  const i = study("PUBHLTH-BS");
  done(i, "PUBHLTH 2010", "C");
  i.options.entryEvidence = { osuGpa: 2.5, gradedOsuHours: 12, examHours: 75 };
  assert.match(summary(i), /1\/1/);
  assert.match(summary(i), /12 graded/i);
  assert.doesNotMatch(summary(i), /30 OSU/);
  i.catalog.campus = "MNS";
  const regional = summary(i);
  assert.match(regional, /30 OSU/);
  assert.doesNotMatch(regional, /12 graded/);
  assert.match(regional, /unknown|verify/i);
  i.options.entryEvidence.osuHours = 29;
  assert.match(summary(i), /below/i);
  i.options.entryEvidence.osuHours = 30;
  assert.doesNotMatch(summary(i), /below/i);
});
test("only a Columbus or Newark autumn supports design studio planning, even for a mixed-campus proposal", () => {
  for (const code of ["XMDDSN-BSD", "VSLDSN-BSD", "INTDSN-BSD", "INDDSN-BSD"]) {
    const i = study(code, "MNS");
    assert.match(summary(i), /no autumn/i);
    i.options.campuses = { 1278: "NWK", 1282: "NWK" };
    assert.match(summary(i), /Autumn 2027/);
    const a = pick("DESIGN 2110", "1278", "NWK");
    const b = pick("DESIGN 2310", "1278", "NWK");
    assert.match(summary(i, [a, b]), /paired/i);
    assert.match(summary(i, [a, { ...b, campus: "MNS" }]), /check/i);
    assert.match(summary(i, [a, { ...b, term: "1282" }]), /check/i);
    assert.match(summary(i, [a, b], "zh"), /纽瓦克|NWK/);
  }
});
test("communication, architecture and sport steps use separate evidence and public references", () => {
  const communication = study("COMM-BA");
  done(communication, "COMM 1100", "C-");
  assert.match(summary(communication), /1\/2/);
  assert.match(summary(communication), /2026.27/);
  communication.tree.program.code = "JOURNAL-BA";
  assert.match(summary(communication), /1\/2/);
  for (const code of ["ARCH-BS", "LARCH-BS"]) {
    const i = study(code);
    done(i, "KNOWLTON 2300");
    assert.match(summary(i), /0\/2/);
    done(i, "KNOW 2310");
    assert.match(summary(i), /1\/2/);
  }
  const sport = study("SPRTIND-BS");
  sport.options.entryEvidence = { osuGpa: 2.74, osuHours: 12 };
  assert.match(summary(sport), /below/i);
  sport.options.entryEvidence.osuGpa = 2.75;
  assert.doesNotMatch(summary(sport), /below/i);
  for (const n of [...notes(sport), ...notes(communication)])
    assert.ok(programSources.includes(n.source));
});
test("alerts require current-student context and stop for transfers, admitted students and unrelated degrees", () => {
  const i = study("DATA-BS");
  i.options.entryPath = "unknown";
  assert.deepEqual(notes(i), []);
  declare(i, "SCITEC-PRE");
  assert.ok(notes(i).length);
  i.options.entryPath = "external_transfer";
  assert.deepEqual(notes(i), []);
  i.options.entryPath = "current_osu";
  i.options.degree.admission = "admitted";
  assert.deepEqual(notes(i), []);
  i.options.degree.admission = "pending";
  declare(i, "DATA-BS");
  assert.deepEqual(notes(i), []);
  for (const code of [
    "BIOMSCI-BS",
    "DATA-PRE",
    "NEURO-MS",
    "SCITEC-PRE",
    "HSPROG-BS",
  ]) {
    assert.deepEqual(notes(study(code)), []);
  }
});

test("posted OSU course credit gives a lower bound, never double-counting exams, a repeat or a projection", () => {
  const input = study("SPRTIND-BS");
  for (const code of ["BIOLOGY 1113", "CHEM 1210", "CHEM 1220"])
    done(input, code);
  done(input, "BIOLOGY 1113");
  done(input, "ENGLISH 1110", "A", "Spring2026", "transfer");
  done(input, "PHYSICS 1250", "EM", "Spring2026", "exam");
  assert.match(summary(input, [pick("MATH 1151", "1272")]), /Verify 12 OSU/);
  done(input, "PSYCH 1100", "S");
  assert.match(summary(input), /On record 12 OSU/);
  input.tree.program.code = "PUBHLTH-BS";
  assert.match(summary(input), /Verify 12 graded OSU/);
  done(input, "PUBHLTH 2010", "C");
  assert.match(summary(input), /On record 12 graded OSU/);
  input.options.entryEvidence = { gradedOsuHours: 9 };
  assert.match(summary(input), /Verify 12 graded OSU/);
});
test("a campus conflict, zero-hour entry or inconsistent grade never confirms a prerequisite", () => {
  const input = study("EXERSCI-BS");
  done(input, "CHEM 1210", "A");
  input.plan.semesters.at(-1).campusConflict = true;
  done(input, "BIOLOGY 1113", "A");
  input.plan.semesters.at(-1).courses[0].credits = 0;
  done(input, "CHEM 1220", "B");
  done(input, "CHEM 1220", "D");
  assert.match(summary(input), /0\/5/);
});
test("progress limits grade claims to direct courses and asks for review of alternate higher coursework", () => {
  const i = study("DATA-BS");
  done(i, "CSE 2231", "A");
  done(i, "MATH 1152", "B");
  const text = summary(i);
  assert.match(text, /1\/2/);
  assert.match(text, /Verify CSE 2221\+/);
  assert.doesNotMatch(text, /Not found CSE/);
  const neuro = study("NEURO-BS");
  neuro.options.entryEvidence = { courseHours: 18, examHours: 100 };
  assert.match(summary(neuro), /Verify 24 total credits/);
});
test("solver picks reach bilingual entry guidance as proposed work with a registered public source", () => {
  const input = fixture({ children: ["COMM 1100", "COMM 1101"] });
  Object.assign(input.tree.program, {
    code: "COMM-BA",
    category: "major",
    college: "Arts and Sciences",
    degree: "Bachelor of Arts",
    title: "Communication",
  });
  input.options.entryPath = "current_osu";
  declare(input, "BCC-PRE");
  const plan = solveReference(input);
  assert.equal(plan.picks.length, 2);
  for (const lang of ["en", "zh"]) {
    const notes = relevantEntry(input, plan, lang).filter(
      (n) => n.id === "steps-communication",
    );
    assert.equal(notes.length, 1);
    assert.match(notes[0].title, /0\/2/);
    assert.match(
      notes[0].detail,
      lang === "zh" ? /计划修读 COMM 1100/ : /Planned COMM 1100/,
    );
  }
  for (const source of programSources)
    assert.equal(studySourceUrl(source), source);
});
