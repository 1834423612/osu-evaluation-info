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
const [{ HistoryObservationView }, { SeasonalEvidence }, { HistoryCalendar }] =
  await Promise.all([
    import("../../src/components/catalog/history-observation.tsx"),
    import("../../src/components/planning/seasonal-evidence.tsx"),
    import("../../src/components/catalog/history-calendar.tsx"),
  ]).finally(() => loader.deregister());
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
for (const locale of ["en", "zh"]) {
  test(
    locale +
      " · two Knowledge Bank editions have distinct visible labels without assuming a campus",
    () => {
      const urls = ["12345678", "87654321"].map(
        (id) =>
          "https://kb.osu.edu/server/api/core/bitstreams/" +
          id +
          "-abcd-ef00-9876-abcdef012345/content",
      );
      const doc = render(
        {
          historyTitle: "Historical title",
          sources: [...urls, urls[0]].map((url) => ({ kind: "bulletin", url })),
        },
        locale,
      );
      const links = DomUtils.findAll(
        (el) => urls.includes(el.attribs?.href),
        doc.children,
      );
      assert.equal(links.length, 2);
      links.forEach((link, i) => {
        assert.match(content(link), /OSU Knowledge Bank/);
        assert.doesNotMatch(content(link), /Lima|利马/i);
        assert.ok(
          content(link)
            .trim()
            .endsWith(String(i + 1)),
        );
        assert.equal(link.attribs["aria-label"], content(link));
      });
    },
  );
}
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
  test(
    locale +
      " · timeline preserves gaps and distinguishes both courses’ sources",
    () => {
      const schedule = {
        kind: "schedule",
        url: "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20264.html",
      };
      const autumn = {
        kind: "grade",
        url: "https://foia.grades.llc/schools/osu/requests/c995479e",
      };
      const other = {
        kind: "grade",
        url: "https://foia.grades.llc/schools/osu/requests/71e861cb",
      };
      const doc = parseDocument(
        renderToStaticMarkup(
          createElement(SeasonalEvidence, {
            locale,
            campus: "MNS",
            evidence: {
              season: "AU",
              latest: "1268",
              years: [2024, 2026],
              strongYears: [2024],
              scheduleYears: [2026],
              sources: [autumn, schedule],
              score: 21,
              risk: "limited",
              alternative: {
                code: "TEST 1000",
                campus: "MNS",
                term: "1278",
                score: 9,
                sources: [other, autumn],
              },
            },
          }),
        ),
      );
      const axis = DomUtils.findOne((el) => el.name === "ol", doc.children);
      const nodes = DomUtils.findAll(
        (el) => el.name === "li",
        axis.children,
      ).map(content);
      assert.equal(nodes.length, 3);
      assert.match(nodes[0], /2024.*(positive enrollment|正注册)/);
      assert.match(nodes[1], /2025.*(No supporting record|无补充记录)/);
      assert.match(nodes[2], /2026.*(Schedule only|仅排课)/);
      assert.match(content(doc), /TEST 1000/);
      assert.match(content(doc), /The Ohio State University/);
      assert.match(content(doc), /Grades LLC/);
      for (const href of [
        autumn.url,
        other.url,
        schedule.url,
        "https://classes.osu.edu/",
      ])
        assert.equal(
          DomUtils.findAll((el) => el.attribs?.href === href, doc.children)
            .length,
          1,
        );
    },
  );

  test(
    locale +
      " · five-year matrix isolates selected term, inferred and missing terms",
    () => {
      const rows = [
        { term: "1248" },
        { term: "1202", inferred: true },
        { term: "1198" },
      ];
      const doc = parseDocument(
        renderToStaticMarkup(
          createElement(HistoryCalendar, {
            locale,
            rows,
            season: "all",
            active: rows[0],
            year: "",
            count: 3,
          }),
        ),
      );
      const cells = DomUtils.findAll(
        (el) => el.attribs?.["data-history-cell"] !== undefined,
        doc.children,
      );
      assert.equal(cells.length, 2);
      const active = cells.find((el) => el.attribs["aria-pressed"] === "true");
      assert.equal(active.attribs["data-history-cell"], "1248");
      assert.equal(active.attribs.tabindex, "0");
      assert.equal(
        DomUtils.findAll(
          (el) => el.attribs?.["data-history-gap"] !== undefined,
          doc.children,
        ).length,
        13,
      );
      assert.match(content(doc), /Inferred term|推断学期/);
      assert.doesNotMatch(content(doc), /Grades LLC/);
    },
  );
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
