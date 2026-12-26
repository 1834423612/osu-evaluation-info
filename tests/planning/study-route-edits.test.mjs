// Offline tests. Only the public program identity and locally constructed data are used.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture, record, clause, course } from "./reference-fixtures.mjs";
import { campusFeasibility } from "../../src/lib/planning/campus-feasibility.ts";
import {
  solveReference,
  readyProposal,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import {
  initialStudy,
  studyRequest,
} from "../../src/lib/planning/study-settings.ts";

import { planSchema } from "../../src/lib/planning/model.ts";

const a = "TEST 1111",
  b = "TEST 2222";
let id = 0;
const makeId = () => "new-" + ++id;
const prefs = { pace: {}, interests: [], sensitive: [], heavyLimit: 20 };
function input(children = [a], form = {}, pg = {}) {
  const f = fixture({ children }, { campus: "MNS", terms: ["1268", "1272"] });
  Object.assign(f.tree.program, {
    category: "major",
    career: "UGRD",
    degree: "Bachelor of Science",
    college: "Demo",
    campuses: ["COL", "MNS"],
    ...pg,
  });
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings.map((r) => ({ ...r, campus: "COL" })),
    },
  ];
  const settings = {
    ...initialStudy(f.plan, new Date(2026, 11, 15)),
    entry: "1258",
    start: "1268",
    graduation: "1272",
    move: "1272",
    campus: "MNS",
    complete: false,
    education: "legacy",
    admission: "admitted",
    ...form,
  };
  f.options = studyRequest(f.tree, settings, prefs, 0).options;
  return f;
}

import { studyRouteConflicts } from "../../src/lib/planning/study-settings.ts";
import { placedCatalogEvidence } from "../../src/lib/planning/schedule.ts";
function boardCase(boardHome, proof = true) {
  const route = {
    campus: "COL",
    move: "",
    regional: ["MNS"],
    regionalFrom: "1268",
    start: "1268",
    graduation: "1272",
    summer: false,
  };
  const f = input([a, b], route);
  [f.catalog, f.catalogs[0]] = [f.catalogs[0], f.catalog];
  f.plan.schedule.campuses = { Autumn2026: boardHome };
  f.catalog.offerings = f.catalog.offerings
    .filter((r) => r.code === b && r.term === "1272")
    .map((r) => ({ ...r, tags: [], rules: [clause(course(a))] }));
  f.catalogs[0].offerings = f.catalogs[0].offerings
    .filter((r) => r.code === a && r.term === "1268")
    .map((r) => ({ ...r, tags: [] }));
  record(
    f,
    a,
    "planned",
    "Autumn2026",
    3,
    proof
      ? {
          catalogPlacement: {
            term: "Autumn2026",
            campus: "MNS",
            ...(boardHome === "COL" ? { homeCampus: "COL" } : {}),
            career: "UGRD",
            hours: 3,
          },
        }
      : {},
  );
  f.plan = planSchema.parse(f.plan);
  return { f, route };
}
function multi(
  regional = ["LMA", "MNS"],
  supported = ["COL", "MNS"],
  children = [a],
) {
  const f = input(
    children,
    {
      campus: "COL",
      move: "",
      regional,
      regionalFrom: "1268",
      start: "1268",
      graduation: "1268",
    },
    { campuses: supported },
  );
  const source = f.catalog;
  f.catalog = { ...f.catalogs[0], offerings: [] };
  f.catalogs = regional.map((campus, n) => ({
    ...source,
    campus,
    offerings: source.offerings.map((r) => ({
      ...r,
      offering: String(n + 1),
      campus,
      tags: [],
    })),
  }));
  f.plan = planSchema.parse(f.plan);
  return f;
}
function currentRepeat(repeated) {
  const f = multi(["MNS"], ["COL", "MNS"], [a, b]);
  f.plan.schedule.campuses = { Autumn2026: "COL" };
  if (repeated) {
    record(f, b, "completed", "Spring2026", 3);
    Object.assign(f.plan.semesters.at(-1), {
      campus: "COL",
      creditOrigin: "institutional",
    });
    f.options.priorCredits = 3;
  }
  record(f, b, "in-progress", "Autumn2026", 3);
  Object.assign(f.plan.semesters.at(-1), {
    campus: "MNS",
    creditOrigin: "institutional",
  });
  f.plan = planSchema.parse(f.plan);
  return f;
}
function specifiedCol(pg, optIn) {
  const f = input(
    [a],
    {
      campus: "COL",
      move: "",
      graduation: "1268",
      regional: optIn ? ["MNS"] : [],
      regionalFrom: optIn ? "1268" : "",
    },
    pg,
  );
  [f.catalog, f.catalogs[0]] = [f.catalogs[0], f.catalog];
  if (!optIn) f.catalogs = [];
  for (const cat of [f.catalog, ...f.catalogs]) {
    cat.programId = pg.id;
    cat.offerings = cat.offerings.map((row) => ({ ...row, tags: [] }));
  }
  f.plan = planSchema.parse(f.plan);
  return f;
}
import { createRequire, registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
const projectBase = new URL("../../", import.meta.url);
const pkg = createRequire(new URL("package.json", projectBase));
const ts = pkg("typescript"),
  { createElement } = pkg("react"),
  { renderToStaticMarkup } = pkg("react-dom/server");
const { DomUtils, parseDocument } = pkg("htmlparser2");
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/") || spec.startsWith(".")) {
      const base = spec.startsWith("@/")
        ? new URL("src/" + spec.slice(2), projectBase)
        : new URL(spec, ctx.parentURL);
      for (const ext of [".ts", ".tsx"]) {
        const p = base.href + ext;
        if (existsSync(new URL(p))) return { url: p, shortCircuit: true };
      }
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith(".tsx")) return next(url, ctx);
    const out = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    });
    return { format: "module", source: out.outputText, shortCircuit: true };
  },
});
const { PlanningCatalogProvider } = await import(
  new URL("src/components/planning/course-catalog.tsx", projectBase)
);
const { StudyPreview } = await import(
  new URL("src/components/planning/study-preview.tsx", projectBase)
).finally(() => hooks.deregister());
const words = (n) => DomUtils.textContent(n).replace(/\s+/g, " ").trim();
function rendered(f, locale = "en", p = solveReference(f), tab = "terms") {
  const doc = parseDocument(
    renderToStaticMarkup(
      createElement(
        PlanningCatalogProvider,
        { campus: f.catalog.campus, term: "1268" },
        createElement(StudyPreview, {
          input: f,
          preview: p,
          navigation: { tab, position: 0, visit() {} },
          locale,
          active: false,
          onUncap() {},
        }),
      ),
    ),
  );
  return {
    p,
    doc,
    courseTerms: DomUtils.getElementsByTagName("section", doc, true).filter(
      (el) => el.attribs.id?.endsWith("1268"),
    ),
    content: words(doc),
  };
}

test("identical gap explanations share one reason and retain every requirement", () => {
  for (const locale of ["en", "zh"]) {
    const f = input();
    const p = solveReference(f);
    p.gaps = [a, b].map((title, i) => ({
      kind: "unavailable",
      title,
      path: "0/" + i,
    }));
    p.gaps.push({
      kind: "unavailable",
      title: "Distinct option",
      path: "0/2",
      options: ["TEST 4000"],
    });
    const { doc } = rendered(f, locale, p, "checks");
    const groups = DomUtils.findAll(
      (el) => el.attribs?.["data-gap-group"] === "unavailable",
      doc.children,
    );
    assert.equal(groups.length, 2);
    assert(words(groups[0]).includes(a) && words(groups[0]).includes(b));
    assert(!words(groups[0]).includes("TEST 4000"));
    assert(words(groups[1]).includes("TEST 4000"));
  }
});

for (const [home, proof] of [
  ["COL", true],
  ["MNS", true],
  ["MNS", false],
]) {
  test(
    "Board home " +
      home +
      " with " +
      (proof ? "saved proof" : "plain plan") +
      " cannot be changed implicitly by an opt-in",
    () => {
      const { f, route } = boardCase(home, proof),
        p = solveReference(f);
      const selected = campusFeasibility(f, p).selected.find(
        (s) => s.code === a,
      );
      assert.equal(
        studyRouteConflicts(f.plan, route).length,
        home === "COL" ? 0 : 1,
      );
      assert.equal(selected.state, home === "COL" ? "published" : "conflict");
      const matches = p.matches.filter((m) => m.code === a && !m.linked);
      const ready = p.picks.filter((r) => r.code === b && readyProposal(r));
      if (home === "COL") {
        assert.deepEqual([matches.length, ready.length], [1, 1]);
        const out = applyReferenceSchedule(f, p, makeId, {
          acknowledge: true,
          links: matches,
        });
        assert.equal(placedCatalogEvidence(out).size, 2);
        assert.equal(out.allocations.filter((r) => r.confirmed).length, 2);
      } else {
        assert.deepEqual([matches.length, ready.length], [0, 0]);
      }
    },
  );
}

for (const campuses of [["MNS"], ["MNS", "LMA"], ["LMA", "MNS"], ["LMA"]]) {
  test(
    "Equal regional sections favor a supported course over draft-only admission: " +
      campuses.join(", "),
    () => {
      const f = multi(campuses),
        p = solveReference(f);
      const supported = campuses.includes("MNS");
      assert.equal(p.picks.length, 1);
      const pick = p.picks[0],
        expected = supported ? "MNS" : "LMA";
      assert.deepEqual(
        [pick.campus, readyProposal(pick)],
        [expected, supported],
      );
      const out = applyReferenceSchedule(f, p, makeId, {
        acknowledge: true,
        drafts: !supported,
      });
      const row = out.semesters.flatMap((s) => s.courses)[0];
      assert.equal(out.schedule.campuses.Autumn2026, "COL");
      if (supported)
        assert.deepEqual(
          [row.catalogPlacement.campus, row.catalogPlacement.homeCampus],
          ["MNS", "COL"],
        );
      else {
        assert.equal(row.draftCampus.campus, "LMA");
        assert.equal(placedCatalogEvidence(out).size, 0);
      }
    },
  );
}

for (const locale of ["en", "zh"]) {
  for (const repeated of [false, true])
    test(
      locale +
        " semester card includes current visiting enrollment " +
        (repeated
          ? "despite older same-code credit"
          : "without an earlier award"),
      () => {
        const f = currentRepeat(repeated),
          r = rendered(f, locale);
        assert.equal(r.p.terms[0].locked, 3);
        assert.equal(r.p.terms[0].load, 6);
        assert.equal(
          campusFeasibility(f, r.p).selected.find(
            (s) => s.source === "in-progress",
          )?.campus,
          "MNS",
        );
        assert.equal(r.courseTerms.length, 1);
        const line = words(r.courseTerms[0]);
        assert.match(line, /TEST 2222/);
        assert.match(line, locale === "en" ? /In progress/ : /在修/);
        assert.match(line, /MNS|Mansfield|曼斯菲尔德/);
      },
    );
  for (const pg of [
    { id: 168, code: "ASSOC-AA", degree: "Associate of Arts" },
    { id: 1130, code: "MLTMLS-BS" },
    { id: 1881, code: "SWKONL-BS" },
  ]) {
    for (const enabled of [true, false])
      test(
        locale +
          " " +
          pg.code +
          " retains its route conditions " +
          (enabled ? "with opt-in" : "on Columbus alone"),
        () => {
          const f = specifiedCol(pg, enabled),
            r = rendered(f, locale, undefined, "campus");
          const route = campusFeasibility(f, r.p).destination;
          assert.equal(
            route.state,
            pg.code === "ASSOC-AA" ? "not-listed" : "conditional",
          );
          const note = locale === "en" ? route.note : route.noteZh;
          assert.ok(
            r.content.includes(note),
            "Missing campus-specific prerequisite or completion condition for " +
              pg.code,
          );
          assert.ok(
            DomUtils.getElementsByTagName("a", r.doc, true).some(
              (el) => el.attribs.href === route.source,
            ),
            "Missing institutional source",
          );
        },
      );
  }
}

import { editedStudyGoal } from "../../src/lib/planning/study-settings.ts";
import { referenceCoverages } from "../../src/lib/planning/reference-coverage.ts";
function changeOpt(change) {
  const f = multi(["MNS"], ["COL", "MNS"], [a]);
  const p = solveReference(f),
    saved = applyReferenceSchedule(f, p, makeId, { acknowledge: true });
  const s = initialStudy(saved, new Date(2026, 10, 1), f.tree);
  const updated = {
    ...s,
    graduation: "1272",
    ...(change === "delay"
      ? { regionalFrom: "1272" }
      : change === "remove"
        ? { regional: [], regionalFrom: "" }
        : {}),
  };
  const options = studyRequest(f.tree, updated, prefs, 0).options;
  const edited = editedStudyGoal(saved, f.tree, options, "COL");
  const g = {
    ...f,
    plan: edited ?? saved,
    options,
    catalogs: change === "remove" ? [] : f.catalogs,
  };
  return { g, saved, updated, edited, p: solveReference(g) };
}
for (const change of ["maintain", "remove", "delay"]) {
  test(
    "Saved goal change " +
      change +
      " must expose conflicts with already confirmed secondary campus courses",
    () => {
      const { saved, updated, edited, p } = changeOpt(change);
      const warnings = studyRouteConflicts(saved, updated);
      assert.equal(saved.schedule.campuses.Autumn2026, "COL");
      assert.equal(saved.allocations.filter((a) => a.confirmed).length, 1);
      assert.ok(
        [...referenceCoverages(saved, saved.programs[0].id).values()].some(
          (x) => x.courses.length === 1,
        ),
      );
      if (change === "maintain") {
        assert.ok(edited);
        assert.equal(warnings.length, 0);
        assert(!p.blockedByExisting);
        return;
      }
      if (edited && p.blockedByExisting) {
        assert.ok(
          warnings.some((w) => w.term === "1268"),
          "Saved conflicting change without any warning on the affected term",
        );
      } else if (!edited) {
        assert.ok(
          warnings.some((w) => w.term === "1268"),
          "A rejected campus change must identify the affected semester",
        );
      }
    },
  );
}

for (const locale of ["zh", "en"]) {
  test("Translated review notices " + locale, () => {
    const f = input();
    const preview = solveReference(f);
    for (const detail of [
      "rule_unknown",
      "rule_unmet",
      "rule_conditional",
      "rule_conflict",
    ]) {
      preview.picks[0].review.push(detail);
      preview.checks.push({ kind: "condition", path: "", title: a, detail });
      preview.gaps.push({ kind: "condition", path: "", title: a, detail });
    }
    const { content } = rendered(f, locale, preview, "checks");
    assert.doesNotMatch(content, /rule_(unknown|unmet|conditional|conflict)/);
    assert.match(content, /相互冲突|conflict/i);
  });
  for (const [count, home] of [
    [1, 3],
    [2, 9],
  ])
    test(
      "Campus panel " + locale + " " + home + " + " + (count === 2 ? 5 : 3),
      () => {
        const f = input([a, b].slice(0, count), { visitMode: "compare" });
        f.catalog.offerings.push({
          ...f.catalog.offerings[0],
          term: "1268",
          code: "TEST 2221",
          courseId: "TEST 2221",
          credits: home,
          min: home,
          max: home,
        });
        for (const line of f.catalogs[0].offerings)
          if (line.code === b)
            Object.assign(line, { credits: 2, min: 2, max: 2 });
        f.plan.schedule.campuses = { Autumn2026: "MNS" };
        record(f, "TEST 0001", "completed", "Spring2026", 30);
        Object.assign(f.plan.semesters.at(-1), {
          campus: "MNS",
          creditOrigin: "institutional",
        });
        record(f, "TEST 2221", "planned", "Autumn2026", home);
        for (const code of [a, b].slice(0, count))
          record(f, code, "planned", "Autumn2026", code === b ? 2 : 3, {
            draftCampus: {
              term: "Autumn2026",
              campus: "COL",
              homeCampus: "MNS",
            },
          });
        const { doc } = rendered(f, locale, undefined, "campus");
        const el = DomUtils.findOne(
          (x) => x.attribs?.["data-campus-visit"] === "1268",
          doc.children,
          true,
        );
        assert.ok(el, "missing cross-campus review");
        const actual = words(el);

        assert.equal(el.attribs["data-visit-decision"], "review");
        assert.ok(
          actual.includes(home + (locale === "en" ? " credits" : " 学分")),
        );
        assert.ok(
          actual.includes(
            (count === 2 ? 5 : 3) + (locale === "en" ? " credits" : " 学分"),
          ),
        );
        if (count === 2)
          assert.doesNotMatch(actual, /收费|计费|学费|billing|fees/i);
        assert.ok(actual.includes(a));
        if (count === 2) assert.ok(actual.includes(b));
        assert.match(actual, /许可|approval|permission|批准/i);
        if (count === 1) assert.match(actual, /收费|计费|学费|billing|fees/i);
        f.options.entryEvidence = { osuGpa: 1.99 };
        const low = rendered(f, locale, undefined, "campus").doc;
        const message = DomUtils.findOne(
          (x) => x.attribs?.["data-visit-reason"] === "gpa_short",
          low.children,
          true,
        );
        assert.ok(message);
        assert.match(words(message), /特别许可|special permission/i);
      },
    );
}
