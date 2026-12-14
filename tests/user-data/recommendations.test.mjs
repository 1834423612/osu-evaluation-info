import { test } from "node:test";
import assert from "node:assert/strict";
import { weight, priors } from "../../src/lib/catalog/recommendation-score.ts";
import { browserContextSchema } from "../../src/lib/telemetry/context.ts";
import { toggleSelection } from "../../src/lib/saved/selection.ts";
test("recommendations favor evidence without making unrated courses invisible", () => {
  const base = {
    count: 1,
    rating: {
      instrument: "SSLE",
      weightedResponseCount: 80,
      confidence: "high",
    },
  };
  const high = { ...base, rating: { ...base.rating, score: 4.6 } },
    low = { ...base, rating: { ...base.rating, score: 2 } },
    unknown = { count: 1 };
  const baseline = priors([high, low, unknown]);
  assert.ok(weight(high, baseline, "any") > weight(low, baseline, "any"));
  assert.ok(weight(unknown, baseline, "any") > 0);
});
test("selection toggles a filtered group and preserves choices in other groups", () => {
  const initial = new Set(["other", "a"]);
  assert.deepEqual([...toggleSelection(initial, ["a", "b"])].sort(), [
    "a",
    "b",
    "other",
  ]);
  assert.deepEqual(
    [...toggleSelection(new Set(["other", "a", "b"]), ["a", "b"])],
    ["other"],
  );
  assert.deepEqual([...initial], ["other", "a"]);
});
test("automatic visitor context rejects permission-only data", () => {
  assert.equal(
    browserContextSchema.safeParse({
      gps: { latitude: 1, longitude: 1 },
      motion: { x: 1 },
    }).success,
    false,
  );
});
