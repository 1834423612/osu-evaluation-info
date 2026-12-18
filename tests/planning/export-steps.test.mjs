import test from "node:test";
import assert from "node:assert/strict";
import { exportSteps } from "../../src/lib/planning/export-steps.ts";

test("Student Plan teaches the download arrow and optional grade inclusion, independent of audit printing", () => {
  const steps = exportSteps("student", "zh");
  assert.deepEqual(
    steps.map((s) => s.frame),
    ["nav", "download", "format", "privacy", "create", "save"],
  );
  assert.match(steps[1].detail, /Download Plan/);
  assert.match(steps[3].detail, /Include Grades/);
  assert.match(steps[4].detail, /Create plan report/);
});
test("each audit confirms its own VERSION before Expanded hides that selector", () => {
  for (const type of ["official", "planned"])
    for (const locale of ["en", "zh"]) {
      const steps = exportSteps(type, locale);
      assert.deepEqual(
        steps.map((s) => s.frame),
        [
          "nav",
          "scope",
          "print",
          "version",
          "expanded",
          "constraints",
          "create",
          "save",
        ],
      );
      assert.match(
        steps[3].detail,
        type === "official" ? /Official/ : /Planned/,
      );
      assert.match(steps[4].detail, /Expanded/);
      assert.match(steps[5].detail, /Include all constraints/);
      assert.match(steps[6].detail, /Create audit report/);
      const basic = exportSteps(type, locale, true);
      assert.deepEqual(
        basic.map((s) => s.frame),
        ["nav", "scope", "print", "version", "programs", "create", "save"],
      );
      assert.match(basic[4].detail, /Include Programs/i);
      assert.ok(
        basic.every((s) => !s.detail.includes("Include all constraints")),
      );
    }
});
