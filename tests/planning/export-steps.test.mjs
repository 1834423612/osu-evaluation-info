import test from "node:test";
import assert from "node:assert/strict";
import {
  exportSteps,
  exportFormats,
} from "../../src/lib/planning/export-steps.ts";

test("Student Plan uses the download arrow and shows all four options only in Standard", () => {
  assert.deepEqual(exportFormats("student"), ["Standard"]);
  for (const locale of ["en", "zh"])
    for (const format of exportFormats("student")) {
      const steps = exportSteps("student", locale, format);
      assert.deepEqual(
        steps.map((s) => s.frame),
        ["nav", "download", "format", "privacy", "create", "save"],
      );
      assert.match(steps[1].detail, /Download Plan/);
      assert.match(steps[2].detail, new RegExp(format));
      assert.match(steps[3].detail, /Include Grades/);
      assert.match(steps[3].detail, /profile|个人资料/i);
      assert.match(steps[4].detail, /Create plan report/);
    }
});

test("Expanded follows the loaded page, Standard and Compact have their own Version selector", () => {
  for (const type of ["official", "planned"])
    for (const locale of ["en", "zh"]) {
      const steps = exportSteps(type, locale, "Expanded");
      assert.deepEqual(
        steps.map((s) => s.frame),
        ["nav", "scope", "print", "expanded", "constraints", "create", "save"],
      );
      assert.match(
        steps[1].detail,
        type === "official" ? /Official/ : /Planned/,
      );
      assert.match(steps[3].detail, /Version/);
      assert.match(steps[4].detail, /Include all constraints/);
      assert.match(steps[5].detail, /Create audit report/);
      assert.match(steps[6].detail, /Official.*Planned/);
      for (const format of ["Standard", "Compact"]) {
        const basic = exportSteps(type, locale, format);
        const text = (key) => basic.find((s) => s.frame === key).detail;
        assert.match(
          text("version"),
          type === "official" ? /Official/ : /Planned/,
        );
        assert.match(text("version"), /Planned/);
        const all = basic.map((s) => s.detail).join(" ");
        for (const option of [
          "Include Grades",
          "Include Exception Details",
          "Show Hidden Courses",
        ])
          assert.ok(all.includes(option));
        assert.equal(
          all.includes("Include Graduation Clearance Details"),
          format === "Standard",
        );
        assert.match(text("programs"), /Include Programs.*GE/i);
        assert.doesNotMatch(all, /Include all constraints/);
      }
    }
});

test("Each transfer school has a separate transcript, independent of degree audits", () => {
  for (const locale of ["en", "zh"]) {
    const steps = exportSteps("transfer", locale);
    assert.deepEqual(
      steps.map((s) => s.frame),
      ["nav", "transfers", "transcript", "save"],
    );
    assert.match(steps[1].detail, /Transfers/);
    assert.match(steps[2].detail, /Print Transcript/);
    assert.match(steps[3].detail, /each school|每所学校/i);
  }
});
