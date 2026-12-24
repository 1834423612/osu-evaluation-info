import { test } from "node:test";
import assert from "node:assert/strict";
import {
  importProfile,
  importCoverage,
} from "../../src/lib/planning/import-profile.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { syntheticPdf } from "./synthetic-pdf.mjs";
import { planningLines } from "../../src/lib/planning/pdf-lines.ts";
import {
  parsePlanLines,
  detectPlanLayout,
} from "../../src/lib/planning/parser.ts";

test("browser regression PDF is automatically classified from its extracted contents", async () => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(syntheticPdf()),
    verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const lines = planningLines((await page.getTextContent()).items, 1);
    assert.equal(detectPlanLayout(lines), "student-plan");
    const { plan } = parsePlanLines(lines, detectPlanLayout(lines));
    assert.ok(
      plan.semesters.some((s) =>
        s.courses.some((c) => c.subject === "CSE" && c.number === "2111"),
      ),
    );
  } finally {
    await task.destroy();
  }
});

test("recommended reports keep explicit view separate from PDF layout", () => {
  assert.deepEqual(importProfile("official"), {
    source: "auto",
    origin: "browser-print",
    auditMode: "official",
  });
  const plan = emptyPlan();
  plan.documents = [
    {
      id: "one",
      source: "expanded-audit",
      auditMode: "official",
      pdfOrigin: "browser-print",
      catalogTerm: null,
    },
  ];
  assert.equal(importCoverage(plan).official, true);
  assert.equal(importCoverage(plan).planned, false);
  plan.documents[0].source = "standard-audit";
  assert.equal(importCoverage(plan).official, false);
  assert.equal(importCoverage(plan).outlineOnly, true);
});

test("personal work and plan headers cannot satisfy the Planned audit slot", () => {
  for (const source of ["manual", "student-plan", "standard-audit"]) {
    const plan = emptyPlan();
    plan.documents.push({ id: "one", source, auditMode: "planned" });
    plan.programs.push({ id: "p", documentId: "one" });
    plan.requirements.push({ programId: "p", title: "Unmatched Courses" });
    assert.equal(importCoverage(plan).planned, false);
    plan.requirements.push({ programId: "p", title: "Major Core" });
    assert.equal(importCoverage(plan).planned, source === "standard-audit");
  }
});

test("Expanded only covers outlines for the same view and program version", () => {
  const plan = emptyPlan();
  plan.documents = [
    { id: "outline", source: "standard-audit", auditMode: "official" },
    { id: "full", source: "expanded-audit", auditMode: "official" },
  ];
  assert.equal(importCoverage(plan).outlineOnly, false);
  plan.documents[1].auditMode = "planned";
  assert.equal(importCoverage(plan).outlineOnly, true);
  plan.documents[1].auditMode = "official";
  plan.programs = plan.documents.map((d) => ({
    id: d.id,
    documentId: d.id,
    code: "EXAMPLE-BS",
    appliedVersion: "AU2026",
  }));
  plan.requirements.push({ programId: "outline", title: "Required courses" });
  assert.equal(importCoverage(plan).outlineOnly, true);
  plan.requirements.push({ programId: "full", title: "Required courses" });
  assert.equal(importCoverage(plan).outlineOnly, false);
  plan.programs[1].appliedVersion = "AU2022";
  assert.equal(importCoverage(plan).outlineOnly, true);
  plan.programs[1].appliedVersion = "AU2026";
  plan.programs[1].code = "OTHER-BA";
  assert.equal(importCoverage(plan).outlineOnly, true);
});

test("not-declared and Planned-only headers retain academic codes without inferring enrollment", () => {
  const { plan } = parsePlanLines(
    [
      "Synthetic program - EXAMPLE-BA (not declared)",
      "01 General Education Requirements - AU2026",
      "Fulfill all of the following requirements",
      "Another program - TEST-BS Only available in Planned View",
    ].map((text) => ({ text, page: 1 })),
    "expanded-audit",
  );
  assert.equal(
    plan.programs.find((p) => p.code === "EXAMPLE-BA").declaration,
    "undeclared",
  );
  assert.equal(
    plan.programs.find((p) => p.code === "TEST-BS").declaration,
    "undeclared",
  );
  assert.equal(
    plan.programs.find((p) => p.code === "GE").declaration,
    "unknown",
  );
  assert.equal(plan.auditMode, "official");
});

test("Planned-only program notices identify an Official export", () => {
  const result = parsePlanLines(
    [
      {
        text: "Computer Science - CSE-BS Only available in Planned View",
        page: 1,
      },
    ],
    "expanded-audit",
  );
  assert.equal(result.plan.auditMode, "official");
  assert.equal(result.plan.documents[0].auditMode, "official");
});

test("content detection ignores misleading names and preserves semester campus and W", () => {
  const lines = [
    "Student Plan",
    "Course or Activity",
    "Autumn 2026",
    "Mansfield",
    "MATH 1131 Calculus 5 hours W",
  ].map((text) => ({ text, page: 1 }));
  assert.equal(
    detectPlanLayout(lines, "Official_Expanded.pdf"),
    "student-plan",
  );
  const { plan } = parsePlanLines(lines, "student-plan");
  assert.equal(plan.semesters[0].campus, "MNS");
  assert.equal(plan.semesters[0].courses[0].status, "withdrawn");
  assert.equal(
    detectPlanLayout(
      [{ text: "unrelated content", page: 1 }],
      "Student_Plan.pdf",
    ),
    null,
  );
});

test("full undeclared target requirements identify Planned from report content", () => {
  const lines = [
    "AUDIT REPORT",
    "Synthetic target - TARGET-BA (not declared)",
    "Major Core (Courses: (1 remaining))",
    "–– CSE 2998 Synthetic course (3 hours) remaining",
  ].map((text) => ({ text, page: 1 }));
  const { plan } = parsePlanLines(lines, "standard-audit");
  assert.equal(plan.auditMode, "planned");
  assert.equal(plan.documents[0].auditMode, "planned");
  const headerOnly = parsePlanLines(lines.slice(0, 2), "standard-audit").plan;
  assert.equal(headerOnly.auditMode, "unknown");
});

test("one matching Expanded document covers undated Compact sections while mismatched GE, role or versions remain visible", () => {
  const plan = emptyPlan();
  const add = (id, source, code, term, version) => {
    plan.documents.push({
      id,
      source,
      catalogTerm: term,
      auditMode: "planned",
    });
    const main = {
      id,
      documentId: id,
      code,
      catalogTerm: term,
      appliedVersion: version,
      declaration: "declared",
    };
    plan.programs.push(main, {
      ...main,
      id: id + "-ge",
      code: "GE",
      title: "New General Education Requirements - AU2026",
      declaration: "unknown",
    });
    for (const p of plan.programs.filter((item) => item.documentId === id))
      plan.requirements.push({
        programId: p.id,
        documentId: id,
        title: "Writing",
      });
  };
  add("compact", "compact-audit", "DEMO-BS", null, null);
  add("expanded", "expanded-audit", "DEMO-BS", "Autumn2026", "AU2026");
  assert.equal(importCoverage(plan).outlineOnly, false);
  plan.programs[3].title = "Legacy General Education Requirements";
  assert.equal(importCoverage(plan).outlineOnly, true);
  plan.programs[3].title = plan.programs[1].title;
  plan.programs[2].declaration = "undeclared";
  assert.equal(importCoverage(plan).outlineOnly, true);
  plan.programs[2].declaration = "declared";
  add("another", "expanded-audit", "DEMO-BS", "Autumn2025", "AU2025");
  assert.equal(importCoverage(plan).outlineOnly, true);
});

test("different Expanded documents cannot jointly hide a missing common requirement from an outline", () => {
  const plan = emptyPlan();
  for (const [id, source, codes] of [
    ["outline", "standard-audit", ["DEMO-BA", "GE"]],
    ["other", "expanded-audit", ["OTHER-BA", "GE"]],
    ["narrow", "expanded-audit", ["DEMO-BA"]],
  ]) {
    plan.documents.push({
      id,
      source,
      catalogTerm: "Autumn2026",
      auditMode: "official",
    });
    for (const code of codes) {
      const programId = id + "-" + code;
      plan.programs.push({
        id: programId,
        documentId: id,
        code,
        catalogTerm: "Autumn2026",
        appliedVersion: "AU2026",
      });
      plan.requirements.push({ programId, documentId: id, title: "Core" });
    }
  }
  assert.equal(importCoverage(plan).outlineOnly, true);
});
