import assert from "node:assert/strict";
import test from "node:test";
import { clause, course, fixture, record } from "./reference-fixtures.mjs";
import { transitionPolicy } from "../../src/lib/planning/transition-policy.ts";
import {
  solveReference,
  applyReferenceSchedule,
  studySnapshot,
} from "../../src/lib/planning/reference-solver.ts";
import {
  initialStudy,
  studyRequest,
  updateDates,
} from "../../src/lib/planning/study-settings.ts";
import { nursingPath } from "../../src/lib/planning/transition-guidance.ts";
import { relevantEntry } from "../../src/lib/planning/college-entry.ts";
const now = new Date("2026-12-26T12:00:00Z");
function sample(code, children, campus = "COL") {
  const f = fixture({ children }, { campus });
  Object.assign(f.tree.program, {
    code,
    category: code.endsWith("PRE") ? "pre_major" : "major",
    degree: "Bachelor of Science",
    college: "Nursing",
    title: "Nursing",
    campuses: [campus],
  });
  f.plan.documents.push({
    id: "doc",
    source: "standard-audit",
    auditMode: "official",
    catalogTerm: "Autumn2026",
    pdfOrigin: "export",
  });
  f.plan.programs.push({
    id: "exp",
    documentId: "doc",
    code: "SCITEC-PRE",
    title: "Science&Technology Exploration",
    appliedVersion: null,
    catalogTerm: "Autumn2026",
    remainingCredits: null,
    declaration: "declared",
  });
  const form = {
    ...initialStudy(f.plan, now, f.tree),
    campus,
    entry: "1268",
    start: "1272",
    graduation: "1288",
    limit: "18",
    complete: false,
    entryPath: "current_osu",
  };
  f.options = studyRequest(
    f.tree,
    form,
    { sensitive: [], interests: [], pace: {}, heavyLimit: 4 },
    0,
    now,
  ).options;
  return f;
}
test("a track is readable but cannot become a graduation plan; a freshman-only internal transfer cannot be scheduled", () => {
  for (const code of ["SCITEC-PRE", "EXPLORING", "BIOMSCI-BS"]) {
    const f = sample(code, ["TEST 1010"]);
    assert.throws(() => solveReference(f), /choose_degree|entry_unavailable/);
  }
});
test("a pre-nursing or an exploring board schedules preparation without a nursing seat, even in forecasts", () => {
  for (const code of ["NUR-PRE", "NURSING-BS"])
    for (const campus of ["COL", "MNS", "MRN", "NWK", "LMA", "WST"]) {
      const f = sample(
        code,
        ["PSYCH 1100", "NURSING 1100", "NURSING 2271", "NURSING 4310"],
        campus,
      );
      const r = solveReference(f);
      assert.deepEqual(
        r.picks.map((p) => p.code),
        ["PSYCH 1100"],
        code + campus,
      );
      assert.notEqual(r.report.evidence.eligibility, "confirmed");
    }
});
test("formal Nursing admission and Pre-Nursing authorize different work; a Columbus visit is not campus admission", () => {
  const f = sample("NURSING-BS", ["NURSING 1100", "NURSING 2271"]);
  f.plan.programs[0].code = "NUR-PRE";
  assert.deepEqual(
    solveReference(f).picks.map((p) => p.code),
    ["NURSING 1100"],
  );
  f.plan.programs[0].code = "NURSING-BS";
  const r = solveReference(f);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    ["NURSING 2271"],
  );
  f.plan.programs[0].code = "SCITEC-PRE";
  assert.throws(
    () => applyReferenceSchedule(f, r, () => "id"),
    /stale_preview/,
  );
  const n = sample("NURSING-BS", ["NURSING 2271"], "MNS");
  n.options.degree.admission = "admitted";
  assert.equal(solveReference(n).picks.length, 0);
});
test("future college admission is not BSN admission and published prerequisites still apply", () => {
  const f = sample("NURSING-BS", ["NURSING 2271", "NURSING 4310"]);
  f.options.degree.admission = "1278";
  f.options.specialization = "1278";
  assert.deepEqual(solveReference(f).picks, []);
  const g = sample("NURSING-BS", ["NURSING 2271"]);
  g.options.degree.admission = "admitted";
  assert.deepEqual(solveReference(g).picks, []);
});
test("regional engineering restrictions persist on historical rows, unrestricted foundations are available", () => {
  const f = sample("MECHENG-BS", ["MATH 1151", "MECHENG 2850.01"], "MNS");
  f.tree.program.college = "Engineering";
  f.catalog.terms = ["1268"];
  for (const o of f.catalog.offerings) {
    o.term = "1268";
    if (o.code.startsWith("MECHENG"))
      o.rules = [
        {
          kind: "restriction",
          text: "Enrollment as MechEng-BS student.",
          mentions: [],
        },
      ];
  }
  f.catalog.offerings = f.catalog.offerings
    .slice(0, 1)
    .concat(f.catalog.offerings.slice(-1));
  const r = solveReference(f);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    ["MATH 1151"],
  );
  assert.ok(
    relevantEntry(f, r, "zh").some(
      (n) => n.id === "transition-engineering" && /2028/.test(n.detail),
    ),
  );
});
test("the applicant deadline uses Eastern days without a cache miss every second", () => {
  const f = sample("NURSING-BS", ["PSYCH 1100"]);
  const at = (when) =>
    studySnapshot({ ...f, options: { ...f.options, entryAsOf: when } });
  assert.equal(at("2027-02-01T08:01:59Z"), at("2027-02-02T04:59:59Z"));
  assert.notEqual(at("2027-02-02T04:59:59Z"), at("2027-02-02T05:00:00Z"));
  const r = solveReference(f);
  for (const language of ["en", "zh"])
    assert.ok(
      relevantEntry(f, r, language).some(
        (n) => n.id === "transition-nursing" && n.detail.includes("0/7"),
      ),
    );
});
test("three biological science hours precede EEOB even with an unparsed catalog sentence", () => {
  const f = sample("NURSING-BS", ["EEOB 2511", "BIOLOGY 1101", "EEOB 2520"]);
  for (const row of f.catalog.offerings)
    if (row.code.startsWith("EEOB"))
      row.rules = [
        {
          kind: "prerequisite",
          text: "Prereq: 3 sem cr hrs in Biological Sciences.",
          mentions: [],
          parse: "text_only",
          expression: null,
        },
      ];
  const r = solveReference(f);
  const bio = r.picks.find((p) => p.code === "BIOLOGY 1101");
  assert.ok(bio);
  const eeob = r.picks.filter((p) => p.code.startsWith("EEOB"));
  assert.equal(eeob.length, 2);
  assert.ok(
    eeob.every((p) => p.term > bio.term && p.prerequisites.includes(bio.code)),
  );
});
test("a generic specialization switch or a private registration flag never supplies BSN entry", () => {
  const f = sample("NURSING-BS", ["NURSING 2271"]);
  f.options.specialization = "admitted";
  assert.equal(solveReference(f).picks.length, 0);
  record(f, "NURSING 2271", "planned", "Spring2027", 3, {
    userStatus: "registered",
  });
  assert.ok(
    solveReference(f).gaps.some(
      (g) => g.title === "NURSING 2271" && g.kind === "condition",
    ),
  );
});
test("a second major's alternative and negative exclusions are not compulsory admissions", () => {
  const f = sample("INFOSYS-BS", ["BUSOBA 3230", "BUSOBA 3333"]);
  f.tree.program.college = "Business";
  for (const o of f.catalog.offerings)
    o.rules = [
      {
        kind: "prerequisite",
        text: o.code.endsWith("3230")
          ? "Prereq: ECON 2001.01 and STAT 1430; or Math 1151, and enrollment in BSET program."
          : "Not open to students enrolled in the BSBA program.",
        parse: "text_only",
        mentions: [],
        expression: null,
      },
    ];
  assert.equal(solveReference(f).picks.length, 2);
});
test("a locked future nursing draft is preserved without satisfying eligibility", () => {
  const f = sample("NURSING-BS", ["NURSING 2271"]);
  record(f, "NURSING 2271", "planned", "Spring2027");
  const r = solveReference(f);
  assert.equal(r.terms[0].load, 3);
  assert.ok(
    r.gaps.some((g) => g.title === "NURSING 2271" && g.kind === "condition"),
  );
});
test("30 credits and seven groups can fit the first application cycle without a compulsory pre-major year", () => {
  const f = sample("NURSING-BS", [
    "BIOLOGY 1101",
    "CHEM 1110",
    "EEOB 2511",
    "EEOB 2520",
    "ENGLISH 1110.01",
    "PSYCH 1100",
    "SOCIOL 1101",
    "STAT 1450.01",
    "HUMNNTR 2200",
    "TEST 1100",
  ]);
  f.options.start = "1268";
  f.options.count = 5;
  f.catalog.terms.unshift("1268");
  for (const o of [...f.catalog.offerings])
    if (o.term === "1278") f.catalog.offerings.push({ ...o, term: "1268" });
  const preview = solveReference(f);
  const n = nursingPath(f, preview);
  assert.equal(n.planned, 7);
  assert.equal(n.first, "1278");
  assert.equal(n.finish, "1302");
  const copy = (locale) =>
    relevantEntry(f, preview, locale)
      .map((note) => note.detail)
      .join(" ");
  assert.match(copy("en"), /2027-02-01/);
  f.catalog.campus = "MNS";
  f.options.campuses = { 1272: "COL", 1278: "MNS", 1288: "COL" };
  assert.equal(nursingPath(f, preview).first, "1288");
  assert.doesNotMatch(copy("en"), /2027-02-01|February 1, 2027/);
  assert.doesNotMatch(copy("zh"), /2027-02-01|2027 年 2 月 1 日/);
});
test("a shorter horizon cannot retain a future EXP start and internal changes cannot use freshman admission", () => {
  const f = sample("BIOMSCI-BS", ["TEST 1010"]);
  f.plan = fixture({ children: [] }).plan;
  assert.throws(() => solveReference(f), /entry_unavailable/);
  const form = {
    ...initialStudy(f.plan, now),
    entry: "1268",
    start: "1272",
    graduation: "1302",
    exploration: { start: "1298", role: "change", code: "SCITEC-PRE" },
  };
  assert.equal(
    updateDates(form, { graduation: "1282" }).exploration,
    undefined,
  );
  assert.equal(
    studyRequest(
      f.tree,
      { ...form, graduation: "1282" },
      { sensitive: [], interests: [], pace: {}, heavyLimit: 2 },
      0,
      now,
    ),
    null,
  );
});
const businessExclusion =
  "Not open to students with credit for 620, or to students enrolled in UUSS, UExp or PreBSBA-PR.";
function fisher(text = businessExclusion) {
  const f = sample("INFOSYS-BS", ["BUSFIN 3220", "TEST 2222"]);
  f.tree.program.college = "Business";
  for (const row of f.catalog.offerings)
    row.rules = row.code.startsWith("BUSFIN")
      ? [
          {
            kind: "exclusion",
            text,
            parse: "text_only",
            mentions: [],
            expression: null,
          },
        ]
      : [clause(course("BUSFIN 3220"))];
  return f;
}
test("EXP exclusions block the current phase and a registered draft does not grant business admission", () => {
  for (const origin of ["SCITEC-PRE", "EXPLORING", "PREBSBA-PR"]) {
    const f = fisher();
    f.plan.programs[0].code = origin;
    assert.equal(solveReference(f).picks.length, 0, origin);
    record(f, "BUSFIN 3220", "planned", "Spring2027", 3, {
      userStatus: "registered",
    });
    assert.ok(
      solveReference(f).gaps.some(
        (g) => g.title === "BUSFIN 3220" && g.kind === "condition",
      ),
    );
  }
  const f = fisher("Not open to students in UUSS, UEXP, or PREBSBA-PR.");
  f.plan = fixture({ children: [] }).plan;
  f.options.exploration = {
    code: "SCITEC-PRE",
    role: "firstYear",
    start: "1268",
  };
  assert.equal(solveReference(f).picks.length, 0);
  f.options.exploration = undefined;
  assert.ok(solveReference(f).picks.some((p) => p.code === "BUSFIN 3220"));
});
test("only the excluded origin is blocked, including the pre-business alias", () => {
  const f = fisher("Not open to pre-business students.");
  assert.ok(solveReference(f).picks.some((p) => p.code === "BUSFIN 3220"));
  f.plan.programs[0].code = "PREBSBA-PR";
  assert.equal(solveReference(f).picks.length, 0);
  f.plan.programs[0].code = "INFOSYS-BS";
  assert.ok(
    solveReference(f).picks.some(
      (p) => p.code === "BUSFIN 3220" && !p.conditional,
    ),
  );
});
test("dated business transition yields only conditional work and propagates to dependants through replay", () => {
  const f = fisher();
  f.options.specialization = "1278";
  f.options.degree.admission = "1282";
  const plan = solveReference(f);
  assert.equal(plan.picks.length, 2);
  const first = plan.picks.find((p) => p.code === "BUSFIN 3220");
  assert.equal(first.term, "1282");
  assert.ok(first.conditional && first.review.includes("INFOSYS-BS"));
  assert.ok(!plan.witness.assignment.includes(businessExclusion));
  assert.ok(plan.picks.find((p) => p.code === "TEST 2222").conditional);
  assert.notEqual(plan.report.evidence.eligibility, "confirmed");
  let id = 0;
  const save = (p, drafts) =>
    applyReferenceSchedule(f, p, () => "saved-" + ++id, {
      acknowledge: true,
      drafts,
    });
  assert.throws(() => save(plan, false), /no_exact_placements/);
  const saved = save(plan, true);
  const courses = saved.semesters.flatMap((s) => s.courses);
  assert.equal(courses.length, 2);
  assert.ok(
    courses.every(
      (c) => c.credits === null && c.studySuggestion && !c.catalogPlacement,
    ),
  );
  assert.equal(saved.allocations.length, 0);
  const forged = structuredClone(plan);
  forged.picks.find((p) => p.code === first.code).review = [];
  assert.throws(() => save(forged, true), /invalid_placement/);
});
test("a Columbus EXP student can forecast admission in subsequent terms only", () => {
  const f = fisher();
  f.catalog.terms = ["1272"];
  f.catalog.offerings = f.catalog.offerings.filter((o) => o.term === "1272");
  const projected = solveReference(f).picks.find(
    (p) => p.code === "BUSFIN 3220",
  );
  assert.equal(projected?.term, "1282");
  assert.ok(
    projected.conditional && projected.review.includes(f.tree.program.code),
  );
  assert.equal(projected.credits, null);
  f.options.forecast = false;
  assert.equal(solveReference(f).picks.length, 0);
});
test("the regional Business Management degree keeps local forecasts and does not require Columbus", () => {
  for (const campus of ["MNS", "MRN", "LMA", "NWK", "WST", "COL"]) {
    const f = sample("GENLBUS-BS", ["BUSFIN 3220"], campus);
    f.tree.program.id = 681;
    const row = f.catalog.offerings[0];
    row.rules = [
      {
        kind: "exclusion",
        text: businessExclusion,
        parse: "text_only",
        expression: null,
        mentions: [],
      },
    ];
    const transition = transitionPolicy(f);
    assert.equal(transition.permits(row.code, row, "1272"), false);
    assert.equal(
      transition.permits(row.code, row, "1282"),
      !["WST", "COL"].includes(campus),
      campus,
    );
    assert.ok(transition.conditional(row.code, row));
  }
});
test("the selected specialization name is a valid conditional route, an unrelated program or college alone is not", () => {
  const f = fisher();
  f.tree.program.title = "Information Systems";
  const set = (kind, text) => ({
    ...f.catalog.offerings[0],
    rules: [{ kind, text, parse: "text_only", mentions: [], expression: null }],
  });
  const rows = [
    set(
      "restriction",
      "Open only to majors in MIS (Management Information Systems).",
    ),
    set(
      "prerequisite",
      "Prereq: Econ 2001.01; and 2002.01, or equiv; and CSE 2111, or equiv; and enrollment in Information Systems major; and Math 1131, or 1151 or equivalent.",
    ),
  ];
  for (const row of rows) {
    const pending = transitionPolicy(f);
    assert.equal(pending.permits(row.code, row, "1282"), true);
    assert.equal(pending.conditional(row.code, row), true);
    f.options.degree.admission = "1278";
    assert.equal(
      transitionPolicy(f).permits(row.code, { ...row, term: "1282" }, "1282"),
      false,
    );
    f.options.degree.admission = "pending";
  }
  const other = set("restriction", "Open only to majors in Engineering.");
  assert.equal(transitionPolicy(f).permits(other.code, other, "1282"), false);
  const pre = sample("PREBSBA-PR", ["BUSFIN 3220"]);
  pre.plan.programs[0].code = "PREBSBA-PR";
  const row = set("exclusion", businessExclusion);
  assert.equal(transitionPolicy(pre).permits(row.code, row, "1282"), false);
});
test("a pending transfer cannot use an earlier visit but may plan past the move subject to admission", () => {
  for (const [kind, text] of [
    ["exclusion", businessExclusion],
    [
      "prerequisite",
      "Prereq: 2122, 2123, 2124 or 2231; and 2321, or 2111 and Math 2366; and enrollment in CSE, CIS, ISE, Data Analytics, ECE, Engr Physics, Business Info Sys majors, or CS minor.",
    ],
  ]) {
    const f = fisher();
    f.options.campuses = { 1272: "MNS", 1278: "MNS", 1282: "MNS", 1288: "COL" };
    const row = {
      ...f.catalog.offerings[0],
      rules: [
        { kind, text, parse: "text_only", expression: null, mentions: [] },
      ],
    };
    const transition = transitionPolicy(f);
    assert.equal(transition.permits(row.code, row, "1282"), false);
    assert.equal(transition.permits(row.code, row, "1288"), true);
    assert.equal(transition.conditional(row.code, row), true);
    assert.equal(
      transition.permits(row.code, { ...row, term: "1288" }, "1288"),
      false,
    );
  }
});
test("nursing intake capacity includes prior coursework once and never adds an in-horizon load twice", () => {
  for (const [term, cost] of [
    ["Autumn2026", 860000],
    ["Spring2027", 60000],
    ["Autumn2027", 60000],
  ]) {
    const f = sample("NURSING-BS", ["BIOLOGY 1101"]);
    record(f, "TEST 1010", "in-progress", term, 15);
    assert.equal(
      transitionPolicy(f).intakeCost("BIOLOGY 1101", "1278", 1),
      cost,
      term,
    );
  }
});
