import test from "node:test";
import assert from "node:assert/strict";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import {
  programStage,
  hasOfficialProgram,
  hasCurrentProgram,
  transitionOrigin,
  explorationTerms,
  degreeDestinations,
} from "../../src/lib/planning/program-stage.ts";
import { programRole } from "../../src/lib/planning/audit-groups.ts";

function officialPlan(rows) {
  const plan = emptyPlan();
  plan.documents = [
    { id: "official", source: "expanded-audit", auditMode: "official" },
    { id: "planned", source: "standard-audit", auditMode: "planned" },
  ];
  plan.programs = rows.map((p, i) => ({
    id: String(i),
    documentId: "official",
    declaration: "declared",
    ...p,
  }));
  return plan;
}

test("the seven exact admissions headings and BDP names identify the same EXP tracks", () => {
  const titles = {
    EXPLORING: ["Exploring", "University Exploration", "Undecided/Exploring"],
    "AID-PRE": [
      "Arts, Innovation and Creativity Exploration",
      "Arts, Innovation & Design Expl",
    ],
    "BCC-PRE": [
      "Behavior, Culture and Context Exploration",
      "Behavior, Culture&Context Exp",
    ],
    "EDUPUB-PRE": [
      "Education and Public Service Exploration",
      "Education & Public Service Exp",
    ],
    "HLTHPR-PRE": [
      "Health and Human Services Exploration",
      "Health Professions Exploration",
    ],
    "MIEXPL-PRE": [
      "Management and Industry Exploration",
      "Management&Industry Exploring",
    ],
    "SCITEC-PRE": [
      "Science, Technology and Environment Exploration",
      "Science&Technology Exploration",
    ],
  };
  for (const [code, names] of Object.entries(titles)) {
    const heading = code === "EXPLORING" ? "Undecided/Exploring" : names[0];
    for (const title of [...names, "University Exploration – " + heading]) {
      assert.equal(programStage({ title }), "exploration", title);
      assert.deepEqual(
        transitionOrigin(officialPlan([{ title }])),
        { code, stage: "exploration" },
        title,
      );
    }
  }
});
test("ordinary fields of study, numbered courses and misleading UGRD headings cannot grant a stage or admission", () => {
  for (const title of [
    "Health and Human Services",
    "Behavior, Culture and Context",
    "Engineering Exploring",
    "Exploration 1100",
    "Exploring Art",
    "Health Professions Exploration II",
    "探索 Exploration",
    "University Exploration – Humanities",
    "University Exploration: Preparing for Health Professions",
  ]) {
    assert.equal(programStage({ title }), "other", title);
  }
  const plan = officialPlan([
    { title: "Nursing - UGRD - Pre Major - NURSING-BS" },
  ]);
  assert.equal(hasOfficialProgram(plan, "NURSING-BS"), false);
  assert.equal(programStage({ code: "ART-BA", title: "Exploring" }), "other");
});
test("a Planned declaration may group reports but cannot supply evidence for admission or a current stage", () => {
  for (const code of [
    "NURSING-BS",
    "NUR-PRE",
    "HLTHPR-PRE",
    "PUBHLTH-BS",
    "ENGREEXP",
  ]) {
    const plan = officialPlan([
      { code, declaration: "unknown" },
      { code, documentId: "planned" },
    ]);
    assert.equal(programRole(plan, plan.programs[0]), "declared");
    assert.equal(hasOfficialProgram(plan, code), false, code);
    assert.equal(hasCurrentProgram(plan), false, code);
    assert.equal(transitionOrigin(plan), undefined);
    plan.requirements = [
      { documentId: "official", programId: "0", title: "Unmatched Courses" },
    ];
    assert.equal(hasOfficialProgram(plan, code), false);
    plan.requirements[0].title = "Major Requirements";
    assert.equal(hasOfficialProgram(plan, code), true);
    plan.programs[0].declaration = "undeclared";
    assert.equal(hasOfficialProgram(plan, code), false);
  }
});
test("a declared degree prevents treating a parallel EXP or pre-major as the unique current stage", () => {
  for (const code of ["HLTHPR-PRE", "MUEDPR-BME", "CSE-PRE", "ENGREEXP"]) {
    const plan = officialPlan([{ code }, { code }, { code: "MUSIC-MN" }]);
    assert.equal(transitionOrigin(plan)?.code, code);
    plan.programs.push({
      id: "3",
      code: "MUSEDU-BME",
      documentId: "official",
      declaration: "declared",
    });
    assert.equal(transitionOrigin(plan), undefined);
    assert.equal(hasOfficialProgram(plan, "MUSEDU-BME"), true);
    plan.hiddenPrograms = ["MUSEDU-BME"];
    assert.equal(transitionOrigin(plan)?.code, code);
  }
});

test("all University Exploration codes stay separate from college undecided, pre-majors and unrelated degrees", () => {
  for (const code of [
    "SCITEC-PRE",
    "AID-PRE",
    "BCC-PRE",
    "EDUPUB-PRE",
    "EXPLORING",
    "MIEXPL-PRE",
    "HLTHPR-PRE",
  ])
    assert.equal(programStage({ code }), "exploration");
  assert.equal(
    programStage({
      title: "Science&Technology Exploration - UGRD - Pre Major - SCITEC-PRE",
    }),
    "exploration",
  );
  assert.equal(
    programStage({ title: "Science and Technology Exploration" }),
    "exploration",
  );
  for (const code of ["ENGREEXP", "ATI-UNDEC", "BSBAEX-UND"])
    assert.equal(programStage({ code }), "undecided");
  for (const code of [
    "NUR-PRE",
    "CSE-PRE",
    "RESTHR-PRE",
    "MUEDPR-BME",
    "ACTSCI-PR",
  ])
    assert.equal(programStage({ code }), "pre");
  for (const code of ["NURSING-BS", "OTHER-BS", "SCITEC-PRE-X", "NUR-PRE-AI"])
    assert.equal(programStage({ code, title: "Exploration" }), "other");
});
test("only an unambiguous, visible official audit establishes entry, never a what-if, manual, or public tree", () => {
  const plan = emptyPlan();
  const p = {
    id: "x",
    code: "SCITEC-PRE",
    documentId: "a",
    declaration: "declared",
  };
  plan.programs = [p];
  plan.documents = [
    { id: "a", source: "standard-audit", auditMode: "official" },
  ];
  assert.equal(transitionOrigin(plan)?.code, p.code);
  plan.programs.push({
    ...p,
    id: "t",
    code: "NURSING-BS",
    declaration: "undeclared",
  });
  assert.equal(hasOfficialProgram(plan, "NURSING-BS"), false);
  for (const patch of [{ reference: {} }, { declaration: "undeclared" }]) {
    plan.programs[0] = { ...p, ...patch };
    assert.equal(hasOfficialProgram(plan, p.code), false);
  }
  plan.programs[0] = p;
  for (const meta of [
    { source: "standard-audit", auditMode: "planned" },
    { source: "manual", auditMode: "official" },
  ]) {
    Object.assign(plan.documents[0], meta);
    assert.equal(hasOfficialProgram(plan, p.code), false);
  }
  plan.documents[0].source = "standard-audit";
  plan.hiddenPrograms = [p.code];
  assert.equal(transitionOrigin(plan), undefined);
  plan.hiddenPrograms = [];
  plan.programs.push({ ...p, id: "s", code: "NUR-PRE" });
  assert.equal(transitionOrigin(plan), undefined);
});
test("EXP counts only spring and autumn from actual EXP start, including summer entry", () => {
  assert.deepEqual(explorationTerms("1268", "firstYear"), [
    "1268",
    "1272",
    "1278",
    "1282",
  ]);
  assert.deepEqual(explorationTerms("1274", "change"), ["1278", "1282"]);
  assert.deepEqual(explorationTerms("1272", "honorsOrAthlete"), [
    "1272",
    "1278",
    "1282",
  ]);
  assert.deepEqual(explorationTerms("1275", "change"), []);
});
test("routes use exact separate credentials, all majors remain searchable", () => {
  const labels = [
    "SCITEC-PRE",
    "NURSING-BS",
    "RNNURS-BS",
    "MECHENG-BS",
    "NUR-PRE",
    "NURSING-MS",
  ];
  const all = labels.map((code, i) => ({
    code,
    id: i + 1,
    category: code.endsWith("-PRE") ? "pre_major" : "major",
    career: code.endsWith("-MS") ? "GRAD" : "UGRD",
    degree: "Bachelor of Science",
    title: "Nursing",
    versions: [{ treeId: "1" }],
  }));
  assert.deepEqual(
    degreeDestinations(all, "NUR-PRE").map((p) => p.code),
    ["NURSING-BS"],
  );
  assert.equal(degreeDestinations(all, "SCITEC-PRE").length, 3);
  assert.equal(degreeDestinations(all, "CSE-PRE").length, 0);
});
