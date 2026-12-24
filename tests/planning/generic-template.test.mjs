import test from "node:test";
import assert from "node:assert/strict";
import { genericRequirementTemplates } from "../../src/lib/planning/generic-template.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";

const sample = () =>
  parsePlanLines(
    [
      "Program: TEST-BA",
      "Applied Version: AU2026",
      "Requirement 1: Choose 1 course",
      "CSE 2221",
      "MATH 1151",
    ].map((text) => ({ text, page: 1 })),
    "expanded-audit",
  ).plan;

test("historic numeric progress, contact fields and identity-shaped course options never reach the template", () => {
  const p = sample();
  const rule = p.requirements[0];
  for (const [i, title] of [
    "3.75",
    "CSE 2221 Instructor A. Smith",
    "CSE 2221 Synthetic Person (614) 555-1234",
    "CSE 2221 (ID 123456)",
    "CSE 2221 (3h) PA",
  ].entries()) {
    p.requirements.push({ ...rule, id: "legacy-" + i, title });
  }
  rule.alternatives.push({
    subject: "BUCKID",
    number: "1111",
    evidenceRole: "option",
  });
  const text = JSON.stringify(genericRequirementTemplates(p));
  assert.doesNotMatch(text, /3\.75|Smith|Person|123456|PA|BUCKID|1111/);
  assert.match(text, /2221/);
});

test("generic templates do not identify declared programs, progress or the student's grade", () => {
  const p = sample();
  p.documents[0].asOf = "2026-10-21";
  p.programs[0].title =
    "Test - TEST-BA (not declared) Only available in Planned View";
  p.programs[0].declaration = "undeclared";
  p.programs[0].remainingCredits = 73;
  for (const [i, title] of [
    "Civic Literacy • 2 remaining, 1 taken",
    "Completed 12 of 24 credits",
    "In Progress (50%)",
    "Major: 9.0/12.0 hours",
    "Requirement satisfied",
    "Class standings - 3.95",
    "Cum GPA 3.5",
    "Introduction to Systems - B+",
    "Biology (3 hours) A",
    "AUTUMN '26 - CSE 1223",
    "Transfer work accepted for Spring 2025",
    "Test - TEST-BA (declared)",
    "Eligible only in Planned View",
    "Last computed 10/21/2026",
  ].entries()) {
    p.requirements.push({
      ...p.requirements[0],
      id: "historical-" + i,
      title,
      alternatives: [
        { subject: "MATH", number: "9999", evidenceRole: "option" },
      ],
    });
  }
  const templates = genericRequirementTemplates(p);
  assert.equal(templates.length, 1);
  assert.equal(templates[0].programCode, "TEST-BA");
  assert.equal(templates[0].appliedVersion, "AU2026");
  assert.equal(templates[0].requirements.length, 1);
  const data = JSON.stringify(templates);
  assert.match(data, /1151/);
  assert.doesNotMatch(
    data,
    /9999|declared|Planned View|73|3\.95|2026-10|2025|B\+|remaining|taken|progress|2026-10/i,
  );
});

test("a waiver, identity label or personal exception cannot publish its descendants as options", () => {
  const p = sample();
  p.programs[0].title = "Sample Student • doe.123";
  for (const [index, title] of [
    "Exception: MATH 1151 was substituted",
    "Waived by department",
    "College approved substitution",
    "Individual course adjustment",
    "Credit granted through petition",
    "Approved override",
    "Student: Synthetic Person",
    "Advising note for Synthetic Person",
    "Name: Synthetic Person",
    "Buckeye ID: 123456",
    "NETID: doe.123",
    "Mobile: (614) 555-0199",
    "个人例外：张同学已获批准",
  ].entries()) {
    const id = "exception-" + index;
    p.requirements.push({ ...p.requirements[0], id, title, alternatives: [] });
    p.requirements.push({
      ...p.requirements[0],
      parentId: id,
      id: id + "-child",
      title: "Electives",
      alternatives: [
        { subject: "PSYCH", number: "9000", evidenceRole: "option" },
      ],
    });
  }
  const templates = genericRequirementTemplates(p);
  const data = JSON.stringify(templates);
  assert.doesNotMatch(data, /9000|doe\.123|Synthetic|614|123456|张/);
  assert.equal(templates[0].requirements.length, 1);
  assert.match(data, /2221/);
});

test("generic template output contains only academic fields, neutral labels and explicit options", () => {
  const p = sample();
  const rule = p.requirements[0];
  rule.title = "CSE 2221 Software I";
  rule.reportedStatus = "remaining";
  rule.alternatives.push(
    { subject: "SPRING", number: "2026", evidenceRole: "option" },
    { subject: "CSE", number: "1234", evidenceRole: "observation" },
  );
  p.requirements.push({
    ...rule,
    id: "legacy-name",
    title: "Synthetic Person",
    alternatives: [],
  });
  const templates = genericRequirementTemplates(p);
  const data = JSON.stringify(templates);
  assert.match(data, /CSE 2221 Software I/);
  assert.doesNotMatch(
    data,
    /Synthetic Person|SPRING|1234|remaining|reportedStatus|page|documentId/,
  );
  const transfer = sample();
  transfer.documents[0].transferTranscript = true;
  assert.deepEqual(genericRequirementTemplates(transfer), []);
});
