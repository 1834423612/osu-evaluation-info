import assert from "node:assert/strict";
import { test } from "node:test";
import { regionalCompletion } from "../../src/lib/planning/regional-programs.ts";
import { referenceCampuses } from "../../src/lib/planning/reference-model.ts";

// Public BDP IDs. The same campus metadata appears on unrelated programs.
function program(id, code, overrides = {}) {
  return {
    id,
    code,
    career: "UGRD",
    category: "major",
    campuses: [...referenceCampuses],
    hold: false,
    ...overrides,
  };
}

const regions = ["LMA", "MNS", "MRN", "NWK"];

test("regional Business Management and a Fisher specialization have different requirements", () => {
  const general = program(681, "GENLBUS-BS");
  const systems = program(918, "INFOSYS-BS");
  for (const campus of regions) {
    const mixed = regionalCompletion(general, campus);
    assert.equal(mixed.state, "conditional");
    assert.match(mixed.note, /online/i);
    assert.match(mixed.noteZh, /线上|网课/);
    const specialized = regionalCompletion(systems, campus);
    assert.equal(specialized.state, "columbus-required");
    assert.match(specialized.source, /majors\/detail\/200$/);
    assert.match(specialized.note, /Columbus/);
    assert.match(specialized.noteZh, /Columbus|主校/);
    assert.equal(
      regionalCompletion(program(641, "FINANCE-BS"), campus).state,
      "columbus-required",
    );
  }
  assert.equal(regionalCompletion(general, "COL").state, "not-listed");
  assert.equal(regionalCompletion(systems, "COL").state, "listed");
  assert.match(
    regionalCompletion(systems, "COL").source,
    /majors\/detail\/88$/,
  );
});

test("a campus metadata flag, similar name or code alone cannot certify completion", () => {
  for (const item of [
    program(918, "GENLBUS-BS"),
    program("918", "INFOSYS-BS"),
    program("__proto__", "INFOSYS-BS"),
    program(168, "ASSOC-AA", { category: "secondary_major" }),
    program(99999, "INFOSYS-BS"),
    program(681, "GENLBUS-BS", { career: "GRAD" }),
    program(681, "GENLBUS-BS", { category: "minor" }),
    program(681, "GENLBUS-BS", { hold: true }),
    program(265, "BUSMGT-AA", { title: "Business Management", hold: true }),
    program(99999, "FUTURE-BS", { title: "Psychology", fourYear: 12 }),
  ]) {
    for (const campus of referenceCampuses) {
      assert.equal(regionalCompletion(item, campus).state, "unknown");
    }
  }
});

test("regional Engineering Technology and Columbus engineering majors do not share a route", () => {
  const technology = program(551, "ENGTECH-BS", { degree: null });
  for (const campus of regions) {
    assert.equal(regionalCompletion(technology, campus).state, "listed");
  }
  for (const campus of ["COL", "WST"]) {
    assert.equal(regionalCompletion(technology, campus).state, "not-listed");
  }
  const computing = program(403, "CSENG-BS");
  assert.equal(regionalCompletion(computing, "COL").state, "listed");
  assert.equal(regionalCompletion(computing, "MRN").state, "not-listed");
  assert.match(regionalCompletion(computing, "MRN").note, /Columbus/);
  assert.equal(
    regionalCompletion(program(1047, "MATH-BS"), "MNS").state,
    "not-listed",
  );
});

test("degree, specialization and delivery caveats survive a campus match", () => {
  for (const [id, code] of [
    [225, "BIOLOGY-BA"],
    [226, "BIOLOGY-BS"],
  ]) {
    const biology = program(id, code);
    const mansfield = regionalCompletion(biology, "MNS");
    assert.equal(mansfield.state, "conditional");
    assert.match(mansfield.note, /pre-health/i);
    assert.equal(regionalCompletion(biology, "NWK").state, "not-listed");
  }
  assert.equal(
    regionalCompletion(program(1473, "SOCIOL-BA"), "MNS").state,
    "listed",
  );
  assert.equal(
    regionalCompletion(program(1474, "SOCIOL-BS", { hold: true }), "MNS").state,
    "unknown",
  );
  assert.equal(
    regionalCompletion(program(1883, "VIEDU-BS"), "MNS").state,
    "listed",
  );
  assert.equal(
    regionalCompletion(program(1246, "PDIVS-BS"), "LMA").state,
    "listed",
  );
  assert.equal(
    regionalCompletion(program(534, "ENGLISH-BA"), "NWK").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(817, "HISTORY-BA"), "NWK").state,
    "conditional",
  );
  for (const campus of regions) {
    for (const [id, code] of [
      [1347, "PSYCH-BA"],
      [1348, "PSYCH-BS"],
    ]) {
      assert.equal(
        regionalCompletion(program(id, code), campus).state,
        "listed",
      );
    }
  }
});

test("a partial program or conflicting listings leave the full route unconfirmed", () => {
  for (const [id, code, campus] of [
    [1716, "ZOOLOGY-BA", "LMA"],
    [1717, "ZOOLOGY-BS", "LMA"],
    [1925, "LEADASC-BA", "MRN"],
    [1484, "SOCWORK-BS", "NWK"],
    [1069, "MCHLDED-BS", "NWK"],
    [382, "CRIMINO-BA", "MRN"],
  ]) {
    assert.equal(
      regionalCompletion(program(id, code), campus).state,
      "unknown",
      code,
    );
  }
  assert.equal(
    regionalCompletion(program(382, "CRIMINO-BA"), "MNS").state,
    "listed",
  );
  assert.equal(
    regionalCompletion(program(480, "ECHLDED-BS"), "NWK").state,
    "listed",
  );
  assert.equal(
    regionalCompletion(program(1484, "SOCWORK-BS"), "LMA").state,
    "listed",
  );
  assert.equal(
    regionalCompletion(program(1484, "SOCWORK-BS"), "MRN").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(867, "HSPROG-BS"), "LMA").state,
    "unknown",
  );
});

test("an explicit Columbus completion rule is stronger than a single-campus listing", () => {
  for (const [id, code] of [
    [2781, "HRTCROP-BS"],
    [1256, "PGM-BS"],
    [948, "ISS-BS"],
    [1587, "TESOLED-BS"],
  ]) {
    const major = program(id, code);
    for (const campus of [...regions, "WST"]) {
      assert.equal(
        regionalCompletion(major, campus).state,
        "columbus-required",
        code,
      );
    }
    assert.equal(regionalCompletion(major, "COL").state, "listed");
  }
  assert.equal(
    regionalCompletion(program(1606, "TUFGMGT-AA"), "WST").state,
    "unknown",
  );
});

test("ATI associate degrees remain separate from the related Columbus bachelor's programs", () => {
  const associate = program(95, "ANIMSC-AS");
  const bachelor = program(96, "ANIMSC-BS");
  assert.equal(regionalCompletion(associate, "WST").state, "listed");
  assert.equal(regionalCompletion(associate, "COL").state, "not-listed");
  assert.equal(regionalCompletion(bachelor, "WST").state, "columbus-required");
  assert.equal(regionalCompletion(bachelor, "COL").state, "listed");
  assert.equal(
    regionalCompletion(program(2862, "ANMPMGT-AA"), "WST").state,
    "listed",
  );
  assert.equal(
    regionalCompletion(program(168, "ASSOC-AA"), "WST").state,
    "not-listed",
  );
  const columbusAA = regionalCompletion(program(168, "ASSOC-AA"), "COL");
  assert.equal(columbusAA.state, "not-listed");
  assert.match(columbusAA.source, /registrar\.osu\.edu/);
  assert.match(columbusAA.note, /15/);
  assert.match(columbusAA.noteZh, /15/);
  for (const campus of regions) {
    assert.equal(
      regionalCompletion(program(168, "ASSOC-AA"), campus).state,
      "listed",
    );
  }
});

test("online completion requires the right program and previous qualifications", () => {
  const nursing = regionalCompletion(program(1412, "RNNURS-BS"), "MRN");
  assert.equal(nursing.state, "conditional");
  assert.match(nursing.note, /online/i);
  assert.equal(
    regionalCompletion(program(1212, "NURSING-BS"), "MRN").state,
    "not-listed",
  );
  assert.equal(
    regionalCompletion(program(451, "DNHBDCP-BS"), "LMA").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(440, "DENTHYG-BS"), "LMA").state,
    "not-listed",
  );
  assert.equal(
    regionalCompletion(program(2567, "ASOCONL-AA"), "LMA").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(1032, "LPNNURS-BS"), "MNS").state,
    "columbus-required",
  );
  assert.equal(
    regionalCompletion(program(1032, "LPNNURS-BS"), "COL").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(1881, "SWKONL-BS"), "COL").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(2254, "HDFSONL-BS"), "COL").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(1130, "MLTMLS-BS"), "COL").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(1388, "RADDCP-BS"), "COL").state,
    "conditional",
  );
  assert.equal(
    regionalCompletion(program(477, "ECHDVED-AA"), "COL").state,
    "conditional",
  );
});

test("an online option alone does not verify full enrollment at a regional campus", () => {
  for (const [id, code] of [
    [1881, "SWKONL-BS"],
    [2254, "HDFSONL-BS"],
    [1130, "MLTMLS-BS"],
    [1388, "RADDCP-BS"],
    [477, "ECHDVED-AA"],
  ]) {
    for (const campus of [...regions, "WST"]) {
      const result = regionalCompletion(program(id, code), campus);
      assert.equal(result.state, "unknown", code);
      assert.match(result.note, /online/i);
      assert.match(result.noteZh, /线上/);
    }
  }
});

test("each state exposes a dated institutional source and explanations in both languages", () => {
  for (const code of ["GENLBUS-BS", "INFOSYS-BS", "ENGTECH-BS", "UNKNOWN"]) {
    const id = { "GENLBUS-BS": 681, "INFOSYS-BS": 918, "ENGTECH-BS": 551 }[
      code
    ];
    for (const campus of referenceCampuses) {
      const result = regionalCompletion(
        program(id ?? 99999, code, { url: "https://example.org/" }),
        campus,
      );
      assert.match(result.source, /^https:\/\/[a-z.]+\.osu\.edu\//);
      assert.match(result.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(result.note, /[A-Za-z]/);
      assert.match(result.noteZh, /\p{Script=Han}/u);
    }
  }
});
