import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { DomUtils, parseDocument } from "htmlparser2";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Exercise the real TSX and bundled icons without a dev server or network.
const loader = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const base = specifier.startsWith("@/")
        ? new URL("../../src/" + specifier.slice(2), import.meta.url)
        : new URL(specifier, context.parentURL);
      for (const ext of [".ts", ".tsx"]) {
        const url = base.href + ext;
        if (existsSync(new URL(url))) return { url, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".tsx")) return next(url, context);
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
const { DegreeChecklist } =
  await import("../../src/components/planning/degree-checklist.tsx").finally(
    () => loader.deregister(),
  );

const row = (key, state, codes = [], source = [], tag = key) => ({
  key,
  tag,
  state,
  codes,
  source,
  conditional: !["completed", "exempt"].includes(state),
});
const render = (rows, locale = "en") =>
  parseDocument(
    renderToStaticMarkup(createElement(DegreeChecklist, { rows, locale })),
  );
const words = (el) => DomUtils.textContent(el).replace(/\s+/g, " ").trim();
const elements = (el, name) => DomUtils.getElementsByTagName(name, el, true);

test("course status stays distinct from scheduling, forecasts, checks and claimed exemptions in both languages", () => {
  const rows = [
    row("survey", "completed", ["BUSADM 1100"], ["survey"]),
    row("S1", "in-progress", ["GENED 1201"], ["catalog"]),
    row("S2", "suggested", ["HTHRHSC 4001"], ["catalog"]),
    row("F1", "registered", ["ENGLISH 1110.01"], ["student"]),
    row("F2", "planned", ["MATH 1151"], ["catalog"]),
    row("F5", "partial", ["EARTHSC 1121"], ["catalog"]),
    row("F7", "missing"),
    row("CIV", "exempt"),
    row("F8", "review", ["SPANISH 1102"], ["other-term"]),
  ];
  for (const [locale, labels] of [
    [
      "en",
      [
        "Completed",
        "In progress",
        "Forecast",
        "Registered",
        "Planned",
        "Partial",
        "Missing",
        "Exempt",
        "Verify",
      ],
    ],
    [
      "zh",
      [
        "已完成",
        "在修",
        "预测",
        "已注册",
        "已安排",
        "部分",
        "缺少",
        "豁免",
        "核实",
      ],
    ],
  ]) {
    const root = render(rows, locale);
    const entries = elements(root, "li").map(words);
    assert.equal(entries.length, rows.length);
    for (const [index, item] of rows.entries()) {
      const matching = item.codes.length
        ? entries.filter((s) => s.includes(item.codes[0]))
        : entries;
      assert.ok(
        matching.some((line) => line.includes(labels[index])),
        item.key + " " + locale,
      );
    }
    assert.match(words(root), locale === "en" ? /1 completed/i : /1 项已完成/);
    assert.match(words(root), locale === "en" ? /earned credit/i : /已修学分/);
    assert.match(
      words(root),
      locale === "en" ? /other term|another term/i : /其他学期/,
    );
    assert.match(words(root), locale === "en" ? /lab/i : /实验/);
  }
});

test("all seven foundations stay together and completed sections can be reopened", () => {
  const areas = Array.from({ length: 7 }, (_, index) =>
    row("F" + (index + 1), "completed", ["TEST 100" + index], ["audit"]),
  );
  const tree = render([
    ...areas.slice(0, 2),
    row("CIV", "review"),
    ...areas.slice(2),
  ]);
  const group = elements(tree, "details").find((d) =>
    /foundations/i.test(words(elements(d, "summary")[0])),
  );
  assert.ok(group);
  assert.equal(elements(group, "li").length, 7);
  assert.equal(group.attribs.open, undefined);
  assert.match(words(group), /degree audit/i);
  assert.doesNotMatch(words(group), /civic/i);
  assert.match(words(tree), /final exam/i);
});

test("theme, language, combined seminar, legacy and BA requirements explain how to verify ambiguous courses", () => {
  const rows = [
    row("T1", "planned", ["COMM 2850", "PHILOS 2390"], ["audit", "catalog"]),
    row("choice", "partial", ["HISTORY 2702"], ["catalog"], "T4"),
    row("connection", "review", ["GENED 2601.01"], ["catalog"], "S1"),
    row("embedded", "review", ["CSE 5911"], ["catalog"], "S2"),
    row("F8", "partial", ["FRENCH 1101"], ["student"]),
    row("BA", "missing", [], [], "F4"),
    row("legacy", "review"),
  ];
  const en = words(render(rows)),
    zh = words(render(rows, "zh"));
  for (const s of rows.flatMap((r) => r.codes)) {
    assert.ok(en.includes(s));
    assert.ok(zh.includes(s));
  }
  for (const s of [
    /sustainability/i,
    /different subject/i,
    /1103/,
    /history/i,
    /capstone/i,
    /legacy/i,
    /degree audit/i,
    /catalog/i,
  ])
    assert.match(en, s);
  for (const s of [
    /可持续/,
    /不同学科/,
    /1103/,
    /历史/,
    /毕业设计|毕业项目/,
    /旧版/,
    /审核/,
    /目录/,
  ])
    assert.match(zh, s);
  assert.doesNotMatch(
    words(render([row("choice", "missing", [], [], "T2")])),
    /lived environments/i,
  );
});

test("empty or conditional matches do not imply graduation clearance", () => {
  const absent = words(render([]));
  assert.doesNotMatch(absent, /complete|satisfied|100%/i);
  const civic = {
    ...row("CIV", "completed", ["HISTORY 2003"], ["audit"]),
    conditional: true,
  };
  const report = words(render([civic]));
  assert.match(report, /final exam/i);
  assert.match(report, /course completed/i);
  assert.match(report, /Verify/);
  assert.doesNotMatch(report, /1 completed/i);
});

test("multiple courses retain their own sources and forecasts stay out of the completion count", () => {
  const theme = row(
    "T1",
    "suggested",
    ["COMM 2850", "PHILOS 2390"],
    ["audit", "catalog"],
  );
  const tree = render([theme, row("CIV", "exempt"), row("F3", "missing")]);
  const line = words(
    elements(tree, "li").find((item) => words(item).includes("COMM 2850")),
  );
  assert.match(line, /COMM 2850 · Degree audit/);
  assert.match(line, /PHILOS 2390 · Course catalog/);
  assert.match(line, /Forecast/);
  assert.match(words(elements(tree, "header")[0]), /0 completed/i);
  assert.match(words(tree), /3 credits/i);
  assert.equal(elements(tree, "svg").length, 6);
  assert.equal(elements(tree, "button").length, 0);
});

test("a new student sees each shared credit rule just once", () => {
  const empty = ["F1", "F2", "F3", "F5", "T1", "choice"].map((key) =>
    row(key, "missing"),
  );
  const message = words(render(empty));
  assert.equal(message.match(/3 credits/g)?.length, 1);
  assert.equal(message.match(/high-impact/g)?.length, 1);
  assert.match(message, /lab/);
});
