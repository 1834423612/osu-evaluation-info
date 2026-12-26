import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ratingColors,
  officialRatingPaint,
  reviewBand,
  ratingPaint,
} from "../../src/lib/evaluations/rating-palette.ts";
function luminance(hex) {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((a) => parseInt(a, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}
for (const mode of ["light", "dark"]) {
  test(
    mode +
      " text meets 4.5:1 on tinted and unfilled surfaces; chart lines meet 3:1",
    () => {
      const bg = mode === "light" ? "#fffdf8" : "#211e28";
      for (const [kind, swatch] of Object.entries(ratingColors)) {
        const { ink, soft, line } = swatch[mode];
        for (const background of [soft, bg])
          assert(
            ratio(ink, background) >= 4.5,
            kind + " " + background + " " + ratio(ink, background),
          );
        assert(ratio(line, bg) >= 3, kind + " chart " + ratio(line, bg));
      }
    },
  );
  test(
    mode +
      " scores maintain source identity and separate difficulty from quality",
    () => {
      const colors = ["RMP", "difficulty", "SEI", "SSLE", "again", "star"].map(
        (k) => ratingColors[k][mode].fill,
      );
      assert.equal(new Set(colors).size, colors.length);
      for (const hex of colors) {
        const channels = hex
          .slice(1)
          .match(/../g)
          .map((a) => parseInt(a, 16));
        assert(
          Math.max(...channels) >= 185 &&
            Math.max(...channels) - Math.min(...channels) >= 120,
          hex,
        );
      }
    },
  );
}
test("profile histograms use five distinct labels and unknown data remains neutral", () => {
  const colors = [5, 4, 3, 2, 1].map(reviewBand);
  assert.deepEqual(colors, [
    "#17de96",
    "#4da1ff",
    "#b184ff",
    "#ff9931",
    "#ff536e",
  ]);
  for (const invalid of [null, undefined, NaN, 0, -1, 2.5, 6])
    assert.equal(reviewBand(invalid), undefined);
  assert.deepEqual(ratingPaint("SSLE", false), ratingPaint("missing"));
  assert.deepEqual(ratingPaint("RMP", false), ratingPaint("missing"));
  assert.deepEqual(officialRatingPaint("unknown"), ratingPaint("missing"));
  assert.deepEqual(officialRatingPaint("SEI"), ratingPaint("SEI"));
  assert.deepEqual(officialRatingPaint("SSLE"), ratingPaint("SSLE"));
});
