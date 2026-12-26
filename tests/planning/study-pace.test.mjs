import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { DomUtils, parseDocument } from "htmlparser2";
import { createElement } from "react";
import { preferenceOptions } from "../../src/lib/planning/study-subjects.ts";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

import {
  domains,
  studentPreferences,
} from "../../src/lib/planning/study-preferences.ts";

// Only transpile TSX for this isolated import. Use the real shared inputs.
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
const { StudyPace, parsePace, initialPace, invalidPaceCodes } =
  await import("../../src/components/planning/study-pace.tsx").finally(() =>
    loader.deregister(),
  );

const parse = (overrides) => parsePace({ ...initialPace, ...overrides });
const render = (locale = "en", overrides = {}) =>
  parseDocument(
    renderToStaticMarkup(
      createElement(StudyPace, {
        locale,
        value: { ...initialPace, ...overrides },
        onChange: () => {},
      }),
    ),
  );
const find = (el, attribute, value) =>
  DomUtils.findAll((node) => node.attribs?.[attribute] === value, el.children);
const words = (el) => DomUtils.textContent(el).replace(/\s+/g, " ").trim();

test("defaults leave all six preferences neutral and the semester cap off", () => {
  assert.deepEqual(initialPace, {
    pace: {},
    challenge: "",
    interests: "",
    maxHeavy: 20,
  });
  assert.deepEqual(parse({}), {
    pace: {},
    sensitive: [],
    interests: [],
    heavyLimit: 20,
  });
  for (const maxHeavy of [0, 1, 2, 3, 4, 20])
    assert.equal(parse({ maxHeavy }).heavyLimit, maxHeavy);
});

test("subject and course lists normalize without losing decimal variants or changing the draft", () => {
  const settings = Object.freeze({
    challenge:
      " math1151,STAT，Math  1151、stat2450.01h； CSE 1223 \n CHEM1250 ",
    interests: "comm、psych，COMM",
    maxHeavy: 0,
    pace: Object.freeze({
      quantitative: "gentle",
      reading: "normal",
      studio: "confident",
    }),
  });
  assert.deepEqual(parsePace(settings), {
    sensitive: ["MATH 1151", "STAT", "STAT 2450.01H", "CSE 1223", "CHEM 1250"],
    interests: ["COMM", "PSYCH"],
    heavyLimit: 0,
    pace: settings.pace,
  });
});

test("invalid input and oversized lists are rejected without dropping individual tokens", () => {
  const forty = Array.from({ length: 40 }, (_, i) => "MATH " + (1000 + i)).join(
    ",",
  );
  assert.equal(parse({ challenge: forty + ",MATH1000" }).sensitive.length, 40);
  for (const challenge of [
    "MATH 11",
    "MATH 10000",
    "MATH 1151.012",
    "STAT, **",
    "MATH STAT",
    "!",
    forty + ",CHEM",
    "x".repeat(5000),
  ])
    assert.equal(parse({ challenge }), null, challenge.slice(0, 30));
  const subjects = Array.from(
    { length: 41 },
    (_, i) =>
      "DEPT" + String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)),
  );
  for (const interests of ["COMM 1200", "COMM, PSYCH!", subjects.join(",")])
    assert.equal(parse({ interests }), null);
  for (const maxHeavy of [-1, 1.5, 5, 19, 21, NaN, "0"])
    assert.equal(parse({ maxHeavy }), null);
  for (const pace of [{ coding: "fast" }, { other: "normal" }, null, []])
    assert.equal(parse({ pace }), null);
});

test("only a direct course match counts and multiple matching reasons still use one slot", () => {
  const { pace, heavyLimit, sensitive } = parse({
    pace: { quantitative: "gentle", laboratory: "gentle" },
    challenge: "physics",
    maxHeavy: 1,
  });
  const { effort } = studentPreferences({ degree: { pace }, sensitive });
  const direct = effort("PHYSICS 1250", { tags: ["F5"], title: "Lab" }, []);
  assert.deepEqual(direct.demands, ["quantitative", "laboratory", "named"]);
  assert.equal(direct.heavy, heavyLimit);
  const indirect = effort("ENGR 2000", {}, ["PHYSICS 1250"]);
  assert.equal(indirect.heavy, 0);
  assert.deepEqual(indirect.demands, ["related"]);
});

test("both languages provide named choices, a single selection per group, and clearly labeled fields", () => {
  for (const locale of ["en", "zh"]) {
    const tree = render(locale, {
      pace: { writing: "confident" },
      maxHeavy: 0,
    });
    const groups = find(tree, "role", "radiogroup");
    assert.equal(groups.length, domains.length + 1);
    const selected = groups.map((group, index) => {
      const radios = find(group, "role", "radio");
      assert.equal(radios.length, index === domains.length ? 6 : 3);
      assert.ok(
        group.attribs["aria-label"] ||
          find(tree, "id", group.attribs["aria-labelledby"]).length === 1,
      );
      for (const radio of radios)
        assert.ok(radio.attribs["aria-label"] || words(radio));
      const chosen = radios.filter((r) => r.attribs["aria-checked"] === "true");
      assert.equal(chosen.length, 1);
      return chosen[0].attribs.value;
    });
    assert.deepEqual(selected, [
      ...domains.map((key) => (key === "writing" ? "confident" : "normal")),
      "0",
    ]);
    const hints =
      locale === "en"
        ? ["Subject or course code", "Subject name or code"]
        : ["学科或课程代码", "学科名称或代码"];
    for (const example of hints) {
      const [field] = find(tree, "placeholder", example);
      assert.ok(field.attribs.id);
      assert.equal(find(tree, "for", field.attribs.id).length, 1);
      assert.equal(
        find(tree, "id", field.attribs["aria-describedby"]).length,
        1,
      );
    }
    const message = words(tree);
    assert.match(message, locale === "en" ? /once/i : /一次/);
    assert.match(message, locale === "en" ? /prerequisite/i : /先修/);
    const gap = locale === "en" ? /unscheduled/i : /无法排入/;
    assert.match(message, gap);
    assert.doesNotMatch(words(render(locale)), gap);
    assert.doesNotMatch(message, /grade|成绩/i);
  }
});

test("each invalid field points to its own localized error and preserves the typed value", () => {
  for (const locale of ["en", "zh"]) {
    const tree = render(locale, { challenge: "bad!", interests: "COMM 1100" });
    const errors = find(tree, "aria-invalid", "true");
    assert.equal(errors.length, 2);
    assert.deepEqual(
      errors.map((n) => n.attribs.value),
      ["bad!", "COMM 1100"],
    );
    for (const el of errors) {
      const [description] = find(tree, "id", el.attribs["aria-describedby"]);
      assert.ok(description);
      assert.match(words(description), locale === "en" ? /code/i : /代码/);
    }
    const tooMany = render(locale, { challenge: "x".repeat(5000) });
    assert.match(
      words(tooMany),
      locale === "en" ? /shorten|limit/i : /过长|缩短|最多/,
    );
  }
});

test("collapsed settings can point directly to each invalid code field in form order", () => {
  for (const [challenge, interests, expected] of [
    ["MATH 11", "COMM 1100", ["challenge", "interests"]],
    ["MATH，STAT", "COMM 1100", ["interests"]],
    ["MATH 11", "PSYCH", ["challenge"]],
    ["MATH 1151, STAT", "COMM，PSYCH", []],
  ]) {
    const value = { ...initialPace, challenge, interests };
    const fields = invalidPaceCodes(value);
    assert.deepEqual(fields, expected);
    const html = renderToStaticMarkup(
      createElement(StudyPace, {
        locale: "en",
        value,
        onChange: () => {},
        idPrefix: "plan-",
      }),
    );
    assert.deepEqual(
      find(parseDocument(html), "aria-invalid", "true").map(
        (n) => n.attribs.id,
      ),
      expected.map((key) => "plan-" + key),
    );
  }
});

test("study preferences show bilingual shortcuts and removable choices with an accessible search", () => {
  for (const locale of ["zh", "en"]) {
    const tree = render(locale, {
      challenge: "MATH, CSE 1223",
      interests: "PSYCH",
    });
    assert.equal(find(tree, "role", "combobox").length, 2);
    for (const role of ["challenge", "interests"]) {
      const [browse] = find(tree, "data-study-browse", role);
      assert.ok(browse);
      assert.equal(browse.attribs["aria-haspopup"], "dialog");
      const direct = browse.parent.children
        .map((node) => node.attribs?.["data-study-quick"])
        .filter(Boolean);
      assert.ok(direct.length);
      const alreadyVisible = new Set(["MATH", "PSYCH", ...direct]);
      const more = preferenceOptions("", [], true).filter(
        (s) => !alreadyVisible.has(s),
      ).length;
      assert.equal(
        words(browse),
        locale === "en" ? more + " more subjects" : more + " 更多学科",
      );
    }
    assert.equal(find(tree, "data-study-chip", "MATH").length, 1);
    assert.equal(find(tree, "data-study-chip", "CSE 1223").length, 1);
    assert.equal(find(tree, "data-study-chip", "PSYCH").length, 1);
    assert.match(words(tree), locale === "en" ? /Psychology/ : /心理学/);
    assert.ok(find(tree, "data-study-quick", "STAT").length);
    assert.equal(find(tree, "data-study-quick", "MATH").length, 0);
    assert.equal(find(tree, "data-study-quick", "PSYCH").length, 0);
  }
});

test("avoid duplicate subject tags across lists while allowing a hard course in a subject of interest", () => {
  const value = {
    ...initialPace,
    challenge: "STAT, Math",
    interests: "心理学，数学",
  };
  assert.equal(parsePace(value), null);
  assert.deepEqual(invalidPaceCodes(value), ["challenge", "interests"]);
  assert.deepEqual(
    parse({ challenge: "MATH 1151", interests: "数学" }).interests,
    ["MATH"],
  );
});
