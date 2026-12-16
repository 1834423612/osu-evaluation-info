import test from "node:test";
import assert from "node:assert/strict";
import { fixture, rule } from "./reference-fixtures.mjs";
import { degreePolicy } from "../../src/lib/planning/degree-policy.ts";
import {
  degreeTarget,
  studyDegreeTarget,
} from "../../src/lib/planning/degree-targets.ts";

const asc = "Arts and Sciences";
const engineering = "Engineering";
const degree = (code, college, degree = "Bachelor of Science") => ({
  career: "UGRD",
  category: "major",
  code,
  college,
  degree,
  hold: false,
});
const check = (program, hours, entry = "1268") => {
  const target = degreeTarget(program, entry);
  assert.equal(target.hours, hours, program.code + " " + entry);
  assert.ok(target.verified, program.code + " " + entry);
  assert.match(new URL(target.source).hostname, /\.(osu|ohio-state)\.edu$/);
  assert.match(target.notes, /[a-z]/i);
  assert.match(target.notesZh, /\p{Script=Han}/u);
  return target;
};
test("exclude other credentials before selecting a college or program rule", () => {
  const main = degree("BIOLOGY-BS", asc);
  for (const patch of [
    { category: "minor" },
    { category: "certificate" },
    { category: "specialization" },
    { career: "GRAD" },
    { career: "PROF" },
    { degree: "Associate of Science", code: "ANIMSC-AS" },
    { degree: null, code: "TEST" },
  ]) {
    const result = degreeTarget({ ...main, ...patch }, "1268");
    assert.equal(result.hours, 0);
    assert.equal(result.source, null);
    assert.equal(result.verified, false);
    assert.equal(result.upperDivision, undefined);
  }
});
test("a missing cohort, unsupported bachelor's route, or held program gets a clearly marked university estimate", () => {
  for (const [program, entry] of [
    [degree("OTHER-BS", "Other"), "1268"],
    [degree("OTHER-BS", engineering), "1268"],
    [degree("ART-BFA", asc, "Bachelor of Fine Arts"), "1224"],
    [degree("CSENG-BS", engineering), "1269"],
    [degree("CSENG-BS", engineering), "1224"],
    [{ ...degree("NURSING-BS", "Nursing"), hold: true }, "1268"],
  ]) {
    const target = degreeTarget(program, entry);
    assert.equal(target.hours, 120);
    assert.equal(target.verified, false);
    assert.match(target.notes, /estimate/i);
    assert.match(target.notesZh, /估算/);
    assert.equal(target.upperDivision, undefined);
  }
});
test("ASC counts approved upper division credits inside the BA and BS minimum, with Gen Ed exceptions", () => {
  for (const program of [
    degree("HISTORY-BA", asc, "Bachelor of Arts"),
    degree("MATH-BS", asc),
    degree("BIOLOGY-BS", asc),
  ]) {
    const result = check(program, 121);
    assert.equal(result.upperDivision, 39);
    assert.match(result.notes, /GENED 4001/i);
    assert.match(result.notesZh, /39/);
  }
  assert.equal(check(degree("MATH-BS", asc), 121, "1218").upperDivision, 39);
});
test("Fisher's current BSBA includes the survey and is not carried into the announced curriculum change", () => {
  const p = degree("INFOSYS-BS", "Business", "B Sci Business Administration");
  assert.match(check(p, 121, "1272").notes, /BUSADM 1100/);
  const changed = degreeTarget(p, "1278");
  assert.equal(changed.verified, false);
  assert.equal(changed.hours, 120);
  assert.match(changed.notes, /2027/);
  assert.match(changed.source, /fisher\.osu\.edu/);
  assert.equal(degreeTarget(p, "1274").verified, false);
});
test("engineering minima and published route totals are tied to the degree code and entry cohort", () => {
  for (const [code, hours] of Object.entries({
    CSENG: 126,
    ECENG: 128,
    INDENG: 127,
    MECHENG: 130,
    CHEMENG: 126,
    CIVENG: 131,
    ENVENG: 130,
    ENGPHYS: 131,
    FABENG: 132,
    WELDENG: 129,
    AEROENG: 128,
  })) {
    const result = check(degree(code + "-BS", engineering), hours);
    assert.equal(result.upperDivision, undefined);
  }
  const p = degree("INDENG-BS", engineering);
  assert.notEqual(check(p, 127, "1264").source, check(p, 127, "1268").source);
  assert.equal(
    degreeTarget(degree("CSENG-BS", "Other"), "1268").verified,
    false,
  );
  assert.equal(
    degreeTarget(degree("WELDENG-BS", engineering), "1228").verified,
    false,
  );
});
test("ECE cannot substitute another admission year's document for an unverified cohort", () => {
  const p = degree("ECENG-BS", engineering);
  for (const term of ["1228", "1238", "1244", "1268"]) check(p, 128, term);
  for (const term of ["1248", "1252", "1258", "1264"]) {
    const target = degreeTarget(p, term);
    assert.equal(target.verified, false);
    assert.equal(target.hours, 128);
    assert.match(target.source, /ece\.osu\.edu\/courses-curricula-information/);
    assert.match(target.notes, /ECE/);
    assert.match(target.notesZh, /入学/);
  }
});
test("traditional nursing differs from RN completion and follows the relevant handbook", () => {
  const p = degree("NURSING-BS", "Nursing", "Bachelor of Science in Nursing");
  for (const [term, minimum, year] of [
    ["1228", 121, 2022],
    ["1234", 121, 2022],
    ["1238", 122, 2023],
    ["1262", 122, 2025],
    ["1268", 122, 2026],
    ["1272", 122, 2026],
  ]) {
    assert.match(
      check(p, minimum, term).source,
      new RegExp("ugnurhandbook" + year),
    );
  }
  check(degree("RNNURS-BS", "Nursing"), 120);
  check(degree("LPNNURS-BS", "Nursing"), 122, "1268");
  for (const [term, year] of [
    ["1244", 2024],
    ["1252", 2024],
    ["1262", 2025],
    ["1272", 2026],
  ]) {
    assert.match(
      check(degree("ACCLNUR-BS", "Nursing"), 120, term).source,
      new RegExp("ugabsnhandbook" + year + "/"),
    );
  }
});
test("an additional HRS Survey hour is distinct from degree-applicable credit", () => {
  const target = check(
    degree(
      "HSPROG-BS",
      "Health & Rehabilitation Sci",
      "B S in Health & Rehab Sciencs",
    ),
    121,
  );
  assert.match(target.notes, /120/);
  assert.match(target.notes, /HTHRHSC 1100/);
  assert.match(target.notesZh, /120/);
});
test("explicit education, agriculture, natural resources and social work policies retain their own sources", () => {
  check(
    degree(
      "SPRTIND-BS",
      "Education and Human Ecology",
      "Bachelor Science in Education",
    ),
    120,
  );
  check(
    degree(
      "HUMDFS-BS",
      "Education and Human Ecology",
      "B S Human Dev & Family Science",
    ),
    120,
  );
  check(degree("ANIMSC-BS", "Agriculture", "Bac Science in Agriculture"), 121);
  check(
    degree(
      "ENVSCI-BS",
      "Environment & Natural Resource",
      "BS Environ & Natural Resources",
    ),
    121,
  );
  check(
    degree("SOCWORK-BS", "Social Work", "Bachelor Science Social Work"),
    120,
  );
});

test("SENR programs use verified program sheets and preserve the higher forestry minimum", () => {
  const college = "Environment & Natural Resource";
  const forestry = check(degree("FFW-BS", college), 122);
  assert.match(forestry.source, /FFW_AU22/);
  for (const code of ["NATRESM-BS", "ENVPDM-BS", "ENVSCI-BS", "EEDSUS-BSE"]) {
    assert.match(
      check(degree(code, college), 121).source,
      /sites\/default\/files\/2026-/,
    );
  }
});
test("HRS adds Survey once, using each program's own published degree-applicable floor", () => {
  const college = "Health & Rehabilitation Sci";
  for (const [code, base] of [
    ["HSPROG-BS", 120],
    ["HIMS-BS", 123],
    ["RESPTHR-BS", 134],
  ]) {
    const result = check(degree(code, college), base + 1);
    assert.ok(result.notes.includes(String(base)));
    assert.ok(result.notesZh.includes(String(base)));
  }
  assert.equal(
    degreeTarget(degree("RADSCI-BS", college), "1268").verified,
    false,
  );
});
test("program codes are matched independently of the display title, aliases cannot turn a minor into a major", () => {
  const program = degree(
    "INFOSYS-BS",
    "Business",
    "B Sci Business Administration",
  );
  assert.deepEqual(
    degreeTarget(program, "1268"),
    degreeTarget(
      { ...program, title: "Example", fullName: "Another label" },
      "1268",
    ),
  );
  assert.equal(
    degreeTarget({ ...program, category: "minor" }, "1268").hours,
    0,
  );
  assert.equal(
    check(degree("ENGTECH-BS", engineering), 120.5, "1238").hours,
    120.5,
  );
});
test("ASC college hours are a floor, not the earlier cutoff for BS CIS students under the new GE", () => {
  const bs = degree("CPTRINF-BS", asc);
  for (const entry of ["1228", "1268", "1272"]) {
    const r = check(bs, 124, entry);
    assert.equal(r.upperDivision, 39);
    assert.equal(new URL(r.source).hostname, "cse.osu.edu");
  }
  assert.equal(
    check(degree("CPTRINF-BA", asc, "Bachelor of Arts"), 121).hours,
    121,
  );
  assert.notEqual(
    degreeTarget(bs, "1218").source,
    degreeTarget(bs, "1268").source,
  );
  assert.equal(degreeTarget({ ...bs, hold: true }, "1268").verified, false);
});
test("CBE students can stay with AU22 or opt into AU26. Unreviewed transition audits are not inferred", () => {
  const cbe = degree("CHEMENG-BS", engineering);
  for (const term of ["1228", "1258", "1262", "1264"]) check(cbe, 127, term);
  for (const [start, label, total] of [
    ["1258", "AU2026", 126],
    ["1268", "AU2026", 126],
    ["1258", "AU2022", 127],
    ["1268", "AU2022", 127],
  ]) {
    const goal = degreeTarget(cbe, start, label);
    assert.equal(goal.hours, total);
    assert.equal(goal.verified, true);
    assert.match(goal.source, /oaa\.osu\.edu/);
    assert.match(goal.notes, /AU22/);
    assert.match(goal.notesZh, /AU26/);
  }
  for (const v of ["SU2026", "AU2017", "Fall 2026"])
    assert.equal(degreeTarget(cbe, "1268", v).verified, false);
  assert.equal(
    degreeTarget(degree("CPTRINF-BS", asc), "1268", "AU2017").verified,
    false,
  );
});

test("Professional Arts uses its own published floor, and Engineering Technology retains its half credit", () => {
  for (const [code, label] of [
    ["ART-BFA", "Bachelor of Fine Arts"],
    ["MUSED-BME", "Bachelor of Music Education"],
    ["VCD-BSD", "Bachelor of Science in Design"],
  ]) {
    const target = check(degree(code, asc, label), 121);
    assert.equal(target.upperDivision, 39);
    assert.match(target.source, /PPA_/);
  }
  check(degree("ENGTECH-BS", engineering), 120.5);
});

test("track-scoped catalog totals never leak across music, radiation or certification options", () => {
  const music = degree("MUSEDU-BME", asc, "Bachelor of Music Education");
  const c = degreeTarget(music, "1268", "AU2025", [
    "Choral - Music Education",
    "Voice - Music Education",
  ]);
  assert.equal(c.hours, 123);
  assert.equal(c.upperDivision, 39);
  assert.ok(c.verified);
  assert.equal(
    degreeTarget(music, "1268", "AU2025", ["Instrument - Music Education"])
      .hours,
    121,
  );
  assert.equal(
    degreeTarget(music, "1228", "AU2022", ["Choral - Music Education"]).hours,
    121,
  );
  const college = "Health & Rehabilitation Sci";
  for (const [group, total] of [
    ["Radiography", 132],
    ["Echocardiography", 133],
    ["Sonograph", 137],
    ["Therapy", 138],
  ]) {
    const row = degreeTarget(degree("RADSCI-BS", college), "1268", "AU2026", [
      group + " - Radiologic Sciences & Therapy",
    ]);
    assert.equal(row.hours, total);
    assert.ok(row.verified);
    assert.ok(row.notesZh.includes("1100"));
  }
  for (const name of ["Degree Completion", "Therapy Electives"])
    assert.equal(
      degreeTarget(degree("RADSCI-BS", college), "1268", "AU2026", [
        name + " - Radiologic Sciences & Therapy",
      ]).verified,
      false,
    );
  const completion = degreeTarget(
    degree("RADSCI-BS", college),
    "1268",
    "AU2026",
    ["Degree Completion - Radiologic Sciences & Therapy"],
  );
  assert.match(completion.source, /as-to-bs/);
  assert.equal(completion.hours, 120);
  const m = degree("MEDLBS-BS", college);
  const verified = degreeTarget(m, "1268", "AU2026", [
    "Certification Track- Medical Laboratory Science",
  ]);
  assert.equal(verified.hours, 121);
  assert.ok(verified.verified);
  assert.equal(
    degreeTarget(m, "1268", "AU2026", [
      "Medical Technology - Medical Laboratory Science",
    ]).verified,
    false,
  );
  const caution = degreeTarget(m, "1268", "AU2026", [
    "Non-Certification Program - Medical Laboratory Science",
  ]);
  assert.equal(caution.verified, false);
  assert.ok(caution.notes.includes("123"));
  check(degree("MLTMLS-BS", college), 120);
});
test("program families have different targets, survey rules and transition cohorts", () => {
  for (const [code, college, hours] of [
    ["CIVICLL-BA", "Chase Center Civ, Culture, Soc", 121],
    ["DENTHYG-BS", "Dental Hygiene", 124],
    ["DNHBDCP-BS", "Dental Hygiene", 120],
    ["LPNNURS-BS", "Nursing", 122],
    ["ACCLNUR-BS", "Nursing", 120],
    ["PUBHLTE-BS", "Public Health", 121],
    ["PUBHLTH-BS", "Public Health", 121],
    ["PHARMSC-BS", "Pharmacy", 121],
    ["ARCH-BS", "Architecture", 121],
    ["LARCH-BS", "Architecture", 122],
    ["CRPLAN-BS", "Architecture", 121],
    ["AVIATIO-BS", "Engineering", 121],
    ["BIOMEDE-BS", "Engineering", 127],
    ["CONSYM-BSC", "Agriculture", 130],
    ["AGSYSMT-BS", "Agriculture", 121],
    ["FDBUSMG-BS", "Agriculture", 121],
    ["ANIMSC-BSN", "Agriculture", 121],
  ]) {
    check(degree(code, college), hours);
    assert.equal(degreeTarget(degree(code, "Other"), "1268").verified, false);
  }
  for (const code of ["AGRCOMM-BS", "PLNTPTH-BS", "FDSCTE-BSF", "ENTMLGY-BS"]) {
    const historical = degreeTarget(degree(code, "Agriculture"), "1268");
    assert.equal(historical.hours, 121);
    assert.equal(historical.verified, false);
    assert.match(historical.notesZh, /旧|历史/);
  }
  assert.equal(
    degreeTarget(degree("CONSYM-BSC", "Agriculture"), "1218").verified,
    false,
  );
  assert.equal(
    degreeTarget(degree("PHARMSC-BS", "Pharmacy"), "1268", "AU2027", [
      "PHARMSC-BS/PHARMD-ELP - Pharmaceutical Sciences",
    ]).verified,
    false,
  );
  for (const code of ["LPNNURS-BS", "ACCLNUR-BS"]) {
    assert.equal(degreeTarget(degree(code, "Nursing"), "1242").verified, false);
    assert.ok(degreeTarget(degree(code, "Nursing"), "1244").verified);
  }
});

test("the actual public health degree label qualifies consistently, with guides tied to declaration term", () => {
  const target = {
    entry: "1248",
    graduation: "1302",
    admission: "1268",
    education: "auto",
  };
  for (const code of ["PUBHLTE-BS", "PUBHLTH-BS"]) {
    const p = degree(code, "Public Health", "Bach of Sci in Public Health");
    assert.ok(degreePolicy(p, target).bachelor);
    check(p, 121);
    const after = degreeTarget(
      p,
      target.entry,
      "AU2026",
      ["Public Health Methods - Public Health"],
      target.admission,
    );
    assert.match(
      after.source,
      code === "PUBHLTH-BS"
        ? /phm-curriculum-guide\//
        : /eph-curriculum-guide\//,
    );
    const before = degreeTarget(p, target.entry, "SU2026", [], "1264");
    assert.match(before.source, /-25-26\//);
    if (code === "PUBHLTH-BS")
      assert.equal(
        degreeTarget(
          p,
          target.entry,
          "SU2026",
          ["Public Health Methods - Public Health"],
          "1264",
        ).verified,
        false,
      );
  }
  for (const degreeLabel of [
    "Bridge",
    "Business",
    "Below",
    "Baccalaureate test for graduates",
  ]) {
    const p = degree("TEST", "Other", degreeLabel);
    assert.equal(
      !!degreeTarget(p, target.entry).hours,
      degreePolicy(p, target).bachelor,
    );
  }
});
test("the selected BDP specialization changes the proposed credit floor and its evidence together", () => {
  const { tree } = fixture({
    children: [
      {
        title: "Radiologic Sciences & Therapy Specializations",
        concentration: true,
        rules: [rule("anyxof", 1)],
        children: [
          {
            title: "Radiography- Radiologic Sciences & Therapy",
            options: ["TEST 3100"],
          },
          {
            title: "Therapy - Radiologic Sciences & Therapy",
            options: ["TEST 3101"],
          },
        ],
      },
    ],
  });
  tree.program = degree("RADSCI-BS", "Health & Rehabilitation Sci");
  tree.version.label = "AU2026";
  const a = studyDegreeTarget(tree, { entry: "1268", admission: "admitted" });
  const b = studyDegreeTarget(tree, {
    entry: "1268",
    admission: "admitted",
    tracks: { [tree.nodes[1].path]: tree.nodes[3].path },
  });
  assert.equal(a.hours, 132);
  assert.equal(b.hours, 138);
  assert.notEqual(a.source, b.source);
});
