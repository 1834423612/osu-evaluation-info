import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { programRole } from "../../src/lib/planning/audit-groups.ts";
import { programStage } from "../../src/lib/planning/program-stage.ts";
import { progressProgram } from "../../src/lib/planning/programs.ts";
import { syntheticPdf } from "./synthetic-pdf.mjs";

const lines = (...rows) => rows.map((text) => ({ page: 1, text }));
const cell = (text, x = 40, height = 11, font = "heading") => ({
  text,
  x,
  height,
  font,
});
const row = (...cells) => ({
  text: cells.map((c) => c.text).join(" "),
  cells,
  page: 1,
});

test("student plans rejoin EXP, college undecided and non-PRE pre-major codes without the advisor column", () => {
  const { plan } = parsePlanLines(
    lines(
      "Programs: Science&Technology Exploration - Advisor: Private Example",
      "UGRD - Pre Major - SCITEC-PRE",
      "Exploration -",
      "UGRD - Undecided - EXPLORING",
      "Engineering Re-Exploring - UGRD - Undecided -",
      "ENGREEXP",
      "Business - UGRD - Undecided - BSBAEX-UND",
      "Undeclared Major - UGRD - Undecided - ATI-UNDEC",
      "Actuarial Science - UGRD - Pre Major - ACTSCI-PR",
      "Music Education Pre-Prof - UGRD - Pre Major - MUEDPR-BME",
      "Autumn 2026",
      "EXP 1100.02 University Exploration Survey (0010) 1 Planned",
    ),
    "student-plan",
  );
  assert.deepEqual(
    plan.programs.map((p) => [p.code, programStage(p)]),
    [
      ["SCITEC-PRE", "exploration"],
      ["EXPLORING", "exploration"],
      ["ENGREEXP", "undecided"],
      ["BSBAEX-UND", "undecided"],
      ["ATI-UNDEC", "undecided"],
      ["ACTSCI-PR", "pre"],
      ["MUEDPR-BME", "pre"],
    ],
  );
  assert.equal(
    plan.programs[1].title,
    "Exploration - UGRD - Undecided - EXPLORING",
  );
  assert.doesNotMatch(JSON.stringify(plan), /Private Example/);
  for (const p of plan.programs) assert.equal(programRole(plan, p), "unknown");
});

test("only a supported academic heading establishes a stage, never a course, notice or note", () => {
  const { plan } = parsePlanLines(
    lines(
      "Official Audit",
      "Exploration - UGRD - Undecided - EXPLORING (declared)",
      "Requirement 1: Choose 1 course",
      "Nursing - BSNUR - NURSING-BS (not declared)",
      "Notes: Engineering Re-Exploring - UGRD - Undecided - ENGREEXP",
      "EXP 1100.02 Exploration - UGRD - Undecided - ATI-UNDEC",
      "Look at ACTSCI-PR",
      "Unknown - UGRD - Pre Major - OTHER-PR",
      "Unknown - UGRD - Pre Major - NUR-PRE-AI",
      "Notes: Science&Technology Exploration - UGRD - Pre Major - SCITEC-PRE",
      "EXP 1100.02 Exploration - UGRD - Pre Major - SCITEC-PRE",
      "EXP 1100.02 Survey for NUR-PRE",
      "Only available in NUR-PRE",
      "Requirement 2: For students in CSE-PRE",
      "EXP 1100.02 Survey for CSENG-BS",
      "Notes: Intended major - BS - ACTSCI-BS (declared)",
      "EXPLORING",
    ),
    "standard-audit",
  );
  assert.deepEqual(
    plan.programs.map((p) => [p.code, p.declaration]),
    [
      ["EXPLORING", "declared"],
      ["NURSING-BS", "undeclared"],
    ],
  );
  assert.equal(plan.requirements[0].programId, plan.programs[0].id);
});

test("a compact undecided header keeps the requirement attached to its own program", () => {
  const { plan } = parsePlanLines(
    [
      row(cell("Exploration - UGRD - Undecided")),
      row(cell("- EXPLORING")),
      row(cell("Unmatched:", 40, 10)),
      row(
        cell("Foundation", 45, 8.5),
        cell("Course", 193, 8.5),
        cell("Term", 242, 8.5),
        cell("Gr", 278, 8.5),
      ),
      row(cell("College Survey", 45, 8.5, "regular")),
    ],
    "compact-audit",
  );
  assert.equal(plan.programs[0]?.code, "EXPLORING");
  assert.equal(plan.requirements[0].programId, plan.programs[0].id);
});

test("expanded report recognition starts at a split pre-major header before the later degree", () => {
  const { plan } = parsePlanLines(
    [
      row(cell("Courses Progress", 50, 10, "regular")),
      row(
        cell("Actuarial Science - UGRD - Pre Major -"),
        cell("ACTSCI-PR", 350),
      ),
      row(cell("Survey", 64)),
      row(cell("Actuarial Science - BS - ACTSCI-BS (not declared)")),
      row(cell("Statistics", 64)),
    ],
    "expanded-audit",
  );
  assert.deepEqual(
    plan.programs.map((p) => p.code),
    ["ACTSCI-PR", "ACTSCI-BS"],
  );
  assert.deepEqual(
    plan.requirements.map((r) => r.programId),
    plan.programs.map((p) => p.id),
  );
});

test("expanded EXP heading split across rows survives the later degree heading", () => {
  const { plan } = parsePlanLines(
    [
      row(cell("Courses Progress", 50, 10, "regular")),
      row(cell("Science&Technology Exploration -")),
      row(cell("UGRD - Pre Major - SCITEC-PRE")),
      row(cell("Survey", 64)),
      row(cell("Nursing - BSNUR - NURSING-BS (not declared)")),
      row(cell("Major core", 64)),
    ],
    "expanded-audit",
  );
  assert.deepEqual(
    plan.programs.map((p) => p.code),
    ["SCITEC-PRE", "NURSING-BS"],
  );
  assert.equal(
    plan.programs[0].title,
    "Science&Technology Exploration - UGRD - Pre Major - SCITEC-PRE",
  );
  assert.deepEqual(
    plan.requirements.map((r) => r.programId),
    plan.programs.map((p) => p.id),
  );
});

test("generated PDF keeps a pre-professional record distinct from a Planned arts degree", async () => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(
      syntheticPdf([
        "Planned Audit",
        "Student Name: Private Example",
        "Music Education Pre-Prof - UGRD - Pre Major - MUEDPR-BME (declared)",
        "Requirement 1: Choose 1 course",
        "Music Education - BCMUSED - MUSEDU-BME (not declared)",
        "Requirement 2: Minimum 6 credits",
        "Exploring a possible degree in MUSEDU-BME",
      ]),
    ),
    disableFontFace: true,
    standardFontDataUrl: fileURLToPath(
      new URL("../../node_modules/pdfjs-dist/standard_fonts/", import.meta.url),
    ),
    useSystemFonts: false,
  });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const { items } = await page.getTextContent();
    const { plan } = parsePlanLines(
      lines(...items.filter((i) => "str" in i).map((i) => i.str)),
      "standard-audit",
    );
    assert.deepEqual(
      plan.programs.map((p) => p.code),
      ["MUEDPR-BME", "MUSEDU-BME"],
    );
    assert.equal(progressProgram(plan)?.code, "MUSEDU-BME");
    assert.equal(programRole(plan, plan.programs[1]), "intended");
    assert.deepEqual(
      plan.requirements.map((r) => r.programId),
      plan.programs.map((p) => p.id),
    );
    assert.doesNotMatch(
      JSON.stringify(plan),
      /Private Example|possible degree/,
    );
  } finally {
    await task.destroy();
  }
});
