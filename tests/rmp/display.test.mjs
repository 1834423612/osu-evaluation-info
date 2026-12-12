import test from "node:test";
import {
  profileDistribution,
  profileTags,
} from "../../src/components/rmp/faculty-feedback.ts";
import assert from "node:assert/strict";
import {
  formatRmpRating,
  formatRmpPercent,
  profileInitials,
} from "../../src/lib/rmp/display.ts";
test("source missing-value sentinels are not shown as negative percentages or zero ratings", () => {
  assert.equal(formatRmpPercent(-1), "—");
  assert.equal(formatRmpPercent(null), "—");
  assert.equal(formatRmpPercent(0), "0%");
  assert.equal(formatRmpPercent(100), "100%");
  assert.equal(formatRmpRating(0), "—");
  assert.equal(formatRmpRating(4.5), "4.5");
  assert.equal(profileInitials(". Sun"), "S");
});

test("faculty charts preserve recorded zeros and reject missing or invalid bins", () => {
  const input = { r1: 0, r2: 2, r3: 4, r4: 1, r5: 2 };
  const chart = profileDistribution(input);
  assert.equal(chart.total, 9);
  assert.deepEqual(
    chart.bins.map((bin) => bin.count),
    [2, 1, 4, 2, 0],
  );
  for (const value of [
    null,
    {},
    [1, 2, 3, 4, 5],
    { ...input, r1: -1 },
    { ...input, r5: 2.5 },
    { ...input, r3: null },
  ]) {
    assert.equal(profileDistribution(value), null);
  }
});
test("faculty tags use valid original names and counts without double-counting duplicates", () => {
  assert.deepEqual(
    profileTags([
      null,
      { tagCount: 5 },
      { tagName: "  ", tagCount: 2 },
      { tagName: "Group projects", tagCount: 1 },
      { tagName: "Group projects ", tagCount: 2 },
      { tagName: "Clear grading criteria", tagCount: 5 },
      { tagName: "Ineligible", tagCount: -5 },
    ]),
    [
      { tag: "Clear grading criteria", count: 5 },
      { tag: "Group projects", count: 2 },
    ],
  );
  assert.deepEqual(profileTags({}), []);
});
