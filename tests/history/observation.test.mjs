import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { DomUtils, parseDocument } from "htmlparser2";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const loader = registerHooks({
  resolve(name, ctx, next) {
    if (name.startsWith("@/") || name.startsWith(".")) {
      const base = name.startsWith("@/")
        ? new URL("../../src/" + name.slice(2), import.meta.url)
        : new URL(name, ctx.parentURL);
      for (const ext of [".ts", ".tsx"]) {
        const url = base.href + ext;
        if (existsSync(new URL(url))) return { url, shortCircuit: true };
      }
    }
    return next(name, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith(".tsx")) return next(url, ctx);
    const { outputText } = ts.transpileModule(
      readFileSync(new URL(url), "utf8"),
      {
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      },
    );
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
const { HistoryObservationView } =
  await import("../../src/components/catalog/history-observation.tsx").finally(
    () => loader.deregister(),
  );
const url = "https://foia.grades.llc/schools/osu/requests/43eeb95c";
const source = { kind: "grade", url };
function render(row, locale = "en") {
  return parseDocument(
    renderToStaticMarkup(
      createElement(HistoryObservationView, {
        locale,
        row: {
          term: "1264",
          evidence: "grade_observed",
          inferred: false,
          sources: [source, source],
          identifiedSections: 1,
          gradeSections: 1,
          listedSections: 0,
          schedulePositive: 0,
          scheduleEnrolled: null,
          scheduleCapacity: null,
          eariSections: null,
          eariEnrolled: null,
          eariCapacity: null,
          reportTerm: null,
          basis: null,
          reportedTotal: 11,
          lettersAE: 8,
          marks: { A: 3, B: null, C: 0, E: 5, W: 3 },
          catalogSections: 0,
          evalSections: 0,
          originalTerm: null,
          locators: [],
          ...row,
        },
      }),
    ),
  );
}
const mark = (doc, label) =>
  DomUtils.findOne(
    (el) => el.attribs?.["data-history-mark"] === label,
    doc.children,
  );
const content = (el) => DomUtils.textContent(el);
test("a supplemental Lima title retains both of its bulletin references", () => {
  const urls = [
    "https://registrar.osu.edu/media/1cojczyq/course-offerings-bulletin-2025-2026-final.pdf",
    "https://kb.osu.edu/server/api/core/bitstreams/12345678-abcd-ef00-9876-abcdef012345/content",
  ];
  const doc = render({
    historyTitle: "Title in a historical document",
    sources: [...urls, urls[1]].map((url) => ({ kind: "bulletin", url })),
  });
  assert.match(content(doc), /Title in a historical document/);
  assert.match(content(doc), /OSU Knowledge Bank/);
  for (const href of urls)
    assert.equal(
      DomUtils.findAll((el) => el.attribs?.href === href, doc.children).length,
      1,
    );
  assert.doesNotMatch(
    content(render({ historyTitle: "Unverified fallback" })),
    /Unverified fallback/,
  );
});

for (const locale of ["en", "zh"]) {
  test(locale + " · conflicted class numbers and incomplete totals", () => {
    const doc = render(
      {
        conflictedSections: 2,
        listedSections: 3,
        scheduleCapacity: null,
        scheduleEnrolled: null,
      },
      locale,
    );
    assert.match(content(doc), /2 class numbers|2 个班号/);
    assert.match(content(doc), /Schedule capacityUnknown|课表容量未知/);
    assert.match(content(doc), /Schedule enrollmentUnknown|课表注册人次未知/);
  });
  test(
    locale +
      " · A–E percentages exclude other marks and preserve blank versus zero",
    () => {
      const doc = render({}, locale);
      assert.match(content(doc), /The Ohio State University/);
      assert.match(content(doc), /Grades LLC/);
      assert.equal(
        DomUtils.findAll((el) => el.attribs?.href === url, doc.children).length,
        1,
      );
      assert.match(content(mark(doc, "A")), /37\.5%/);
      assert.match(content(mark(doc, "B")), /—/);
      assert.match(content(mark(doc, "C")), /0\.0%/);
      assert.doesNotMatch(content(mark(doc, "W")), /%/);
      assert.equal(mark(doc, "NEN"), null);
    },
  );
  test(locale + " · no letter denominator means no percentages or GPA", () => {
    const doc = render(
      { marks: { A: null, E: null, W: 11 }, lettersAE: null },
      locale,
    );
    assert.match(content(doc), /W/);
    assert.doesNotMatch(content(doc), /%|GPA/);
  });
  test(
    locale + " · zero registration is a listed section, not a release",
    () => {
      const doc = render(
        {
          evidence: "listed_zero",
          gradeSections: 0,
          listedSections: 1,
          scheduleEnrolled: 0,
          marks: null,
          lettersAE: null,
          reportedTotal: null,
          sources: [
            { kind: "schedule", url: "https://lima.osu.edu/media/389" },
          ],
        },
        locale,
      );
      assert.match(content(doc), /zero enrollment|零注册/i);
      assert.doesNotMatch(content(doc), /Grades LLC/);
    },
  );
}
