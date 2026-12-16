import test from "node:test";
import assert from "node:assert/strict";
import {
  optimizePlacement,
  units,
} from "../../src/lib/planning/reference-optimizer.ts";

function blank() {
  return { amount: 0, heavy: 0, effort: 0, blocked: false };
}
function slot(at, attrs = {}) {
  return {
    at,
    observedTerm: "12" + at + "8",
    amount: units(3),
    heavy: 0,
    effort: 0,
    projected: false,
    depends: [],
    excludes: [],
    review: [],
    ...attrs,
  };
}
function variable(code, priority, slots) {
  return { code, priority, path: "0." + priority, slots };
}
test("bounded search protects an early credit exclusion even when the later course has greater priority", () => {
  const p = {
    base: [blank(), blank(), blank()],
    capacity: units(6),
    heavyLimit: 20,
    fixed: {},
    variables: [
      variable("LATER 3200", 1, [
        slot(0),
        slot(1, { timingCost: 200 }),
        slot(2, { timingCost: 50000 }),
      ]),
      variable(
        "THEN 4000",
        2,
        [slot(1), slot(2)].map((s) => ({
          ...s,
          depends: [{ op: "course", code: "LATER 3200", order: "before" }],
        })),
      ),
      variable("EARLY 2100", 3, [
        slot(0, { beforeCreditOf: ["LATER 3200"] }),
        slot(1, { beforeCreditOf: ["LATER 3200"] }),
      ]),
    ],
  };
  const r = optimizePlacement(p, 1);
  assert.equal(r.requiredMissing, 0);
  assert.equal(r.selection["EARLY 2100"].at, 0);
  assert.equal(r.selection["LATER 3200"].at, 1);
  assert.equal(r.selection["THEN 4000"].at, 2);
});
