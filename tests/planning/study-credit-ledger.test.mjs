import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record, studySample } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { buildCreditLedger } from "../../src/lib/planning/study-credit-ledger.ts";

test("one unknown course keeps a deduplicated subtotal, including fractional estimates", () => {
  const [input, preview] = studySample();
  const absent = preview.picks[0];
  absent.estimatedHours = undefined;
  const ledger = buildCreditLedger(input, preview);
  assert.equal(ledger.projected, null);
  assert.equal(
    ledger.subtotal,
    ledger.earned +
      ledger.unverifiedPrior +
      ledger.carry +
      ledger.required +
      ledger.optional +
      ledger.unmatched,
  );
  assert.equal(ledger.unknown, 1);
  assert.equal(
    ledger.occurrences.find(
      (r) => r.code === absent.code && r.term === absent.term,
    ).hours,
    null,
  );
  const copy = JSON.stringify([input, preview]);
  const repeated = structuredClone(preview);
  repeated.picks.push(structuredClone(preview.picks[1]));
  assert.equal(buildCreditLedger(input, repeated).subtotal, ledger.subtotal);
  assert.equal(JSON.stringify([input, preview]), copy);
  absent.estimatedHours = 1.5;
  const full = buildCreditLedger(input, preview);
  assert.equal(full.projected, ledger.subtotal + 1.5);
  assert.equal(full.subtotal, full.projected);
});

test("a blocked semester is not a graduation forecast and an unknown course stays out of the subtotal", () => {
  const f = fixture(
    { children: ["NEXT 1100"] },
    { options: { priorCredits: 45 } },
  );
  record(f, "MISS 3206", "planned", "Spring2027", null);
  const plan = solveReference(f);
  const ledger = buildCreditLedger(f, plan);
  assert.equal(ledger.projected, null);
  assert.ok(ledger.unknown > 0);
  assert.equal(
    ledger.subtotal,
    45 + ledger.required + ledger.optional + ledger.unmatched,
  );
});
test("a completed course with missing hours within the window is counted only once", () => {
  const f = fixture({ children: ["TEST 1000", "NEXT 1100"] });
  record(f, "TEST 1000", "completed", "Spring2027", null);
  const ledger = buildCreditLedger(f, solveReference(f));
  assert.equal(ledger.unknown, 1);
  assert.equal(ledger.projected, null);
  assert.equal(ledger.subtotal, 3);
});

test("B01 | transfer, exam, repeated and failed attempts differ from the editable prior estimate", () => {
  assert.equal(typeof buildCreditLedger, "function");
  const f = fixture(
    { children: ["NEXT 1100"] },
    { options: { priorCredits: 90 } },
  );
  for (const [c, origin] of [
    ["TEST 1000", "transfer"],
    ["TEST 1001", "exam"],
    ["TEST 1000", "exam"],
  ]) {
    record(f, c, "completed", null, 1.5);
    f.plan.semesters.at(-1).creditOrigin = origin;
  }
  record(f, "TEST 1002", "failed", "Autumn2026", 3);
  record(f, "TEST 1002", "withdrawn", "Spring2026", 3);
  const p = solveReference(f);
  const l = buildCreditLedger(f, p);
  assert.equal(l.earned, 3);
  assert.equal(l.unverifiedPrior, 87);
  assert.equal(l.known, 3);
  assert.equal(l.projected, 93);
});
test("B01 | reservations count toward load once and never toward earned credit", () => {
  const [f, p] = studySample();
  p.matched.push({ code: p.picks[0].code, path: "shared" });
  const a = buildCreditLedger(f, p);
  assert.equal(a.known, 16);
  assert.equal(a.estimated, 78);
  assert.equal(a.reserved, 0);
  assert.equal(a.terms[2].estimated, 12);
  assert.equal(a.earned, 16);
  assert.deepEqual(a, buildCreditLedger(...JSON.parse(JSON.stringify([f, p]))));
});
test("B01 | unsafe precision is rejected, unknown hours stay unknown", () => {
  const [f, p] = studySample();
  const pick = p.picks[0];
  for (const invalid of [-1, 0.0000001, NaN, Infinity]) {
    pick.estimatedHours = invalid;
    assert.throws(() => buildCreditLedger(f, p), /invalid_credit/);
  }
  pick.estimatedHours = undefined;
  assert.equal(buildCreditLedger(f, p).projected, null);
  pick.estimatedHours = 0.1;
  assert.equal(buildCreditLedger(f, p).estimated, 75.1);
});
test("B01 | posted credit inside the window contributes once, even in Chinese", () => {
  const f = fixture({ children: ["TEST 1000", "NEXT 1100"] });
  record(f, "TEST 1000", "completed", "Spring2027", 1.5);
  const p = solveReference(f);
  assert.equal(buildCreditLedger(f, p).projected, 4.5);
});

test("posted and proposed hours survive application and reopening exactly once even with shared requirements", async () => {
  const { applyReferenceSchedule } =
    await import("../../src/lib/planning/reference-solver.ts");
  const { planSchema, serializePlan } =
    await import("../../src/lib/planning/model.ts");
  const f = fixture(
    { children: ["HIST 1000", "NEXT 1100"] },
    { "NEXT 1100": { credits: 1.5 } },
  );
  record(f, "HIST 1000", "completed", "Autumn2026", 3);
  const preview = solveReference(f);
  const before = buildCreditLedger(f, preview);
  const extra = structuredClone(preview);
  extra.degree = [{ codes: ["NEXT 1100"] }, { codes: ["NEXT 1100"] }];
  assert.equal(buildCreditLedger(f, extra).projected, 4.5);
  let id = 0;
  const saved = applyReferenceSchedule(f, preview, () => "ledger-" + ++id, {
    acknowledge: true,
    drafts: false,
  });
  const reopened = {
    ...f,
    plan: planSchema.parse(JSON.parse(serializePlan(saved))),
  };
  const again = solveReference(reopened);
  const after = buildCreditLedger(reopened, again);
  assert.equal(again.picks.length, 0);
  assert.equal(before.projected, 4.5);
  for (const field of [
    "projected",
    "known",
    "estimated",
    "earned",
    "reserved",
    "unknown",
    "terms",
  ])
    assert.deepEqual(after[field], before[field], field);
});
