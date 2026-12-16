import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  record,
  rule,
  clause,
  course,
} from "./reference-fixtures.mjs";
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
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
import { planSchema } from "../../src/lib/planning/model.ts";
import { placedCatalogEvidence } from "../../src/lib/planning/schedule.ts";

const a = "TEST 1111",
  b = "TEST 2222",
  c = "TEST 3333";
let id = 0;
const makeId = () => "new-" + ++id;
const prefs = { pace: {}, interests: [], sensitive: [], heavyLimit: 20 };
function input(children = [a], form = {}, pg = {}) {
  const f = fixture({ children }, { campus: "MNS", terms: ["1268", "1272"] });
  for (const row of f.catalog.offerings) row.tags = [];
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
      offerings: f.catalog.offerings.map((r) => ({
        ...r,
        campus: "COL",
        offering: "2",
      })),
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
const audit = (f) => campusFeasibility(f, solveReference(f));
function mixed(children = [a]) {
  const f = input(children, {
    campus: "COL",
    move: "",
    regional: ["MNS"],
    regionalFrom: "1268",
    graduation: "1268",
  });
  [f.catalog, f.catalogs[0]] = [f.catalogs[0], f.catalog];
  f.plan.schedule.campuses = { Autumn2026: "COL" };
  return f;
}
function posted(
  f,
  code,
  status = "in-progress",
  campus = "MNS",
  credits = 3,
  term = "Autumn2026",
) {
  record(f, code, status, term, credits);
  const s = f.plan.semesters.at(-1);
  if (campus) s.campus = campus;
  s.creditOrigin = "institutional";
  return f;
}

const aa = { degree: "Associate of Arts", code: "TEST-AA" };
const minor = { category: "minor", degree: null, code: "TEST-MN" };
function prior(f, count = 9) {
  for (let i = 0; i < count; i++)
    posted(
      f,
      "ART 15" + (31 + i),
      "completed",
      "MNS",
      3,
      i < 5 ? "Autumn2025" : "Spring2026",
    );
  f.options.priorCredits = count * 3;
  return f;
}
function moveOnly(pg = {}, form = {}) {
  const f = input([a], form, pg);
  f.catalog.offerings = [];
  return f;
}
const valid = (f) => {
  f.plan = planSchema.parse(f.plan);
  return f;
};
const acknowledged = { acknowledge: true };
test("control: a pending bachelor's move prevents exact Columbus placement", () => {
  const f = valid(moveOnly());
  const p = solveReference(f);
  assert(!p.picks.some(readyProposal));
  assert.throws(() => applyReferenceSchedule(f, p, makeId, acknowledged));
});
for (const program of [aa, minor]) {
  test(
    program.code + " pending change cannot authorize confirmed Columbus credit",
    () => {
      const f = valid(moveOnly(program, { campusApproved: false }));
      const p = solveReference(f);
      assert.equal(audit(f).transition.earned, 0);
      const exact = p.picks.filter(readyProposal);
      if (exact.length) {
        const out = applyReferenceSchedule(f, p, makeId, acknowledged);
        assert.deepEqual(
          out.allocations.filter((r) => r.confirmed),
          [],
        );
      }
      assert.deepEqual(exact, []);
    },
  );
}
for (const pg of [{}, aa]) {
  test(
    (pg.code ?? "control: BS") +
      " 30 recorded post-entry institutional credits survive campus-change review",
    () => {
      const f = valid(prior(moveOnly(pg, { campusApproved: true }), 10));
      const move = audit(f).transition;
      assert.equal(move.earned, 30);
      assert.equal(move.applyTerm, "1262");
    },
  );
}
function alternative(home = true) {
  const f = mixed();
  for (const r of f.catalog.offerings) r.rules = [clause(course(c))];
  if (!home) f.catalog.offerings = [];
  return valid(f);
}
for (const home of [false, true])
  test(
    (home ? "both campuses" : "control: regional only") +
      " choose opted-in MNS when only MNS has feasible prerequisites",
    () => {
      const f = alternative(home),
        p = solveReference(f);
      assert.deepEqual(
        p.picks.filter(readyProposal).map((r) => [r.code, r.campus]),
        [[a, "MNS"]],
      );
      const out = applyReferenceSchedule(f, p, makeId, acknowledged);
      const proof = out.semesters
        .flatMap((s) => s.courses)
        .find((c) => c.number === "1111").catalogPlacement;
      assert.deepEqual([proof.campus, proof.homeCampus], ["MNS", "COL"]);
    },
  );
for (const campuses of [
  ["MNS", null],
  [null, "MNS"],
]) {
  test(
    (campuses[0] ? "control: campus first" : "missing campus first") +
      " repeated reports preserve the sole known MNS enrollment and its prerequisite",
    () => {
      const f = mixed([a, b]);
      for (const r of f.catalogs[0].offerings)
        if (r.code === a) r.rules = [clause(course(c))];
      for (const campus of campuses) posted(f, a, "in-progress", campus);
      valid(f);
      const p = solveReference(f),
        selected = campusFeasibility(f, p).selected.find(
          (row) => row.code === a,
        );
      assert.equal(selected.campus, "MNS");
      assert.equal(selected.state, "published");
      const lock = prepareStudy(f).locked.find((r) => r.code === a);
      assert.deepEqual(
        [
          lock?.slot.campus,
          p.gaps.some((g) => g.kind === "prior" && g.title === a),
          p.picks.some(readyProposal),
        ],
        ["MNS", true, false],
      );
    },
  );
}
for (const start of ["1272", "1268"]) {
  test(
    (start === "1272" ? "control: before horizon" : "inside horizon") +
      " an unpublished dated institutional enrollment projects actual hours, never earned credit",
    () => {
      const f = prior(moveOnly({}, { start }));
      for (const cat of [f.catalog, ...f.catalogs]) {
        cat.terms = ["1272"];
        cat.offerings = cat.offerings.filter((r) => r.term === "1272");
      }
      posted(f, b);
      const r = audit(valid(f)),
        m = r.transition;
      if (start === "1268")
        assert.equal(
          r.selected.find((s) => s.code === b)?.state,
          "unpublished",
        );
      assert.deepEqual(
        [m.earned, m.projected, m.applyTerm, m.earliestTerm],
        [27, 3, "1268", "1272"],
      );
    },
  );
}
for (const status of ["in-progress", "completed"]) {
  test(
    (status === "in-progress" ? "control: current" : "completed") +
      " home-campus credit counts in the same term's 4 COL + 3 MNS split",
    () => {
      const f = mixed([a, b]);
      for (const r of f.catalog.offerings)
        if (r.code === b) r.credits = r.min = r.max = 4;
      posted(f, b, status, "COL", 4);
      posted(f, a);
      const r = audit(valid(f));
      assert.deepEqual(
        r.crossCampus.map((s) => [s.term, s.home, s.campuses, s.majorityAway]),
        [["1268", "COL", ["MNS"], false]],
      );
    },
  );
}
function regional(program, move) {
  const info =
    program === "GENLBUS-BS"
      ? {
          id: 681,
          college: "Business",
          degree: "Bachelor of Science in Business Administration",
        }
      : { id: 551, college: "Engineering", degree: null };
  const f = input(
    [a],
    {
      move,
      education: "legacy",
      entry: "1218",
      earned: "114",
      target: "120",
      campusApproved: !!move,
      complete: true,
    },
    { ...info, code: program, campuses: ["MNS", "LMA", "MRN", "NWK"] },
  );
  for (const cat of [f.catalog, ...f.catalogs]) {
    cat.programId = info.id;
    if (cat.campus === (move ? "COL" : "MNS")) {
      cat.offerings.push({
        ...cat.offerings[0],
        term: "1272",
        code: "COMM 3100",
        title: "Communication theory",
        courseId: "COMM 3100",
      });
    }
  }
  return f;
}
for (const pg of ["GENLBUS-BS", "ENGTECH-BS"]) {
  for (const move of ["", "1272"]) {
    test(
      (move ? "destination Columbus" : "control: remain regional") +
        " " +
        pg +
        " should only auto-fill credits at a supported destination",
      () => {
        const f = valid(regional(pg, move));
        const p = solveReference(f),
          r = campusFeasibility(f, p);
        if (!move) {
          assert(["conditional", "listed"].includes(r.destination.state));
          assert.equal(p.budget.breadth, 3);
          return;
        }
        assert.equal(r.destination.state, "not-listed");
        assert.deepEqual(
          [p.budget.paused, p.budget.breadth, p.budget.remaining],
          ["not-listed", 0, 3],
        );
        assert(p.picks.some((row) => row.code === a && row.campus === "MNS"));
      },
    );
  }
}

function stale(staleHome) {
  const f = input([a, b], { move: "" });
  f.catalog.offerings = f.catalog.offerings.filter((r) =>
    r.code === a ? r.term === "1268" : r.term === "1272",
  );
  for (const r of f.catalog.offerings)
    if (r.code === b) r.rules = [clause(course(a))];
  record(f, a, "planned", "Autumn2026", 3, {
    catalogPlacement: {
      campus: "MNS",
      career: "UGRD",
      hours: 3,
      term: "Autumn2026",
      ...(staleHome ? { homeCampus: "COL" } : {}),
    },
  });
  f.plan.schedule.campuses = { Autumn2026: "MNS" };
  f.plan = planSchema.parse(f.plan);
  return f;
}
for (const oldHome of [false, true])
  test(
    (oldHome ? "copied mixed proof" : "control: local proof") +
      " may support a dependent placement only under its original home campus",
    () => {
      const f = stale(oldHome),
        p = solveReference(f);
      assert.equal(placedCatalogEvidence(f.plan).size, oldHome ? 0 : 1);
      assert.equal(
        campusFeasibility(f, p).selected.find((r) => r.code === a)?.state,
        oldHome ? "conflict" : "published",
      );
      const links = p.matches.filter((m) => m.code === a);
      const dependent = p.picks.filter((r) => r.code === b && readyProposal(r));
      if (oldHome) {
        assert.deepEqual(
          [links.length, dependent.length, p.budget.placed],
          [0, 0, 0],
        );
      } else {
        assert.deepEqual(
          [links.length, dependent.length, p.budget.placed],
          [1, 1, 3],
        );
        const out = applyReferenceSchedule(f, p, makeId, {
          ...acknowledged,
          links,
        });
        assert.equal(out.allocations.filter((r) => r.confirmed).length, 2);
      }
    },
  );

function saveCase(mode) {
  const future = mode === "forecast";
  const f = prior(
    input([a], {
      entry: "1258",
      start: future ? "1278" : "1268",
      move: future ? "1282" : "1272",
      graduation: future ? "1282" : "1272",
    }),
  );
  f.options.priorCredits = 27;
  if (mode === "conditional") f.tree.program.campuses = ["COL"];
  f.catalog.offerings = f.catalog.offerings.filter((r) => r.term === "1268");
  f.catalogs[0].offerings = [];
  f.plan = planSchema.parse(f.plan);
  const p = solveReference(f),
    before = campusFeasibility(f, p);
  const out = applyReferenceSchedule(f, p, makeId, {
    acknowledge: true,
    drafts: mode !== "exact",
  });
  const saved = {
    ...f,
    plan: planSchema.parse(JSON.parse(JSON.stringify(out))),
  };
  return {
    before: before.transition,
    after: audit(saved).transition,
    p,
    saved,
    source: out.semesters.at(-1),
  };
}
for (const mode of ["exact", "forecast", "conditional"]) {
  test(
    mode +
      " campus-change estimates retain their status after a local save and reload",
    () => {
      const { before, after, p, source } = saveCase(mode);
      assert.equal(p.picks.length, 1);
      assert.equal(source.courses[0].status, "planned");
      if (mode !== "exact") {
        assert.equal(source.courses[0].credits, null);
        assert.equal(source.courses[0].catalogPlacement, undefined);
      }
      assert.equal(before.earned, 27);
      assert.equal(after.earned, 27);
      const estimate = (m) => [
        m.projected,
        m.pendingHours,
        m.applyTerm,
        m.earliestTerm,
        m.conditionalTerm,
      ];
      assert.deepEqual(estimate(after), estimate(before));
    },
  );
}

function reopen(pg) {
  const f = input(
    [a, b],
    {
      entry: "1268",
      start: "1272",
      move: "1272",
      graduation: "1272",
      campusApproved: false,
      limit: "18",
    },
    pg,
  );
  posted(f, c, "completed");
  f.options.priorCredits = 3;
  f.catalog.offerings = [];
  f.plan = planSchema.parse(f.plan);
  for (const cat of [f.catalog, ...f.catalogs]) {
    cat.terms = [...cat.terms, "1278"];
    cat.offerings = cat.offerings.flatMap((r) =>
      r.term !== "1272" ? [] : [{ ...r, term: r.code === a ? "1272" : "1278" }],
    );
  }
  const p = solveReference(f);
  const plan = applyReferenceSchedule(f, p, makeId, {
    acknowledge: true,
    drafts: true,
  });
  const s = initialStudy(plan, new Date(2026, 11, 15), f.tree);
  const q = studyRequest(f.tree, s, prefs, 3);
  const fresh = { ...f, plan, options: q.options };
  if (s.campus === "COL") {
    fresh.catalog = f.catalogs[0];
    fresh.catalogs = [];
  }
  const next = solveReference(fresh);
  return { f, p, plan, s, q, fresh, next };
}

for (const pg of [{}, aa, minor])
  test(
    (pg.code ?? "control: BS") +
      " reopening a pending move cannot turn the first Columbus draft into home-campus approval",
    () => {
      const { s, plan, p, next } = reopen(pg);
      assert.equal(p.picks.length, 1);
      assert.equal(p.picks[0].conditional, true);
      assert.equal(plan.allocations.filter((r) => r.confirmed).length, 0);
      assert.deepEqual(
        [
          s.campus,
          s.move,
          s.campusApproved,
          next.picks.filter(readyProposal).map((r) => r.code),
        ],
        ["MNS", "1272", false, []],
      );
    },
  );

for (const home of [false, true]) {
  test(
    (home ? "mixed" : "control: MNS only") +
      " select the single course meeting both count and credit floor",
    () => {
      const f = mixed([
        {
          title: "Four credits",
          options: [a],
          rules: [
            rule("xfromcourseset", 1, "courses"),
            rule("minxunits", 4, "credits"),
          ],
        },
      ]);
      if (!home) f.catalog.offerings = [];
      for (const r of f.catalogs[0].offerings) r.min = r.max = r.credits = 4;
      const p = solveReference(valid(f));
      const current = campusFeasibility(f, p).requirements[0].current;
      assert.equal(current.evidence[0].campus, "MNS");
      assert.deepEqual(
        p.picks.map((r) => [r.code, r.campus, r.credits]),
        [[a, "MNS", 4]],
      );
      assert(!p.gaps.some((g) => g.creditOnly));
    },
  );
  test(
    (home ? "mixed" : "control: MNS only") +
      " an empty preceding term cannot supply sophomore standing",
    () => {
      const f = input([a], {
        campus: "COL",
        move: "",
        regional: ["MNS"],
        regionalFrom: "1268",
        earned: "15",
        limit: "18",
        graduation: "1272",
      });
      [f.catalog, f.catalogs[0]] = [f.catalogs[0], f.catalog];
      for (const cat of [f.catalog, ...f.catalogs])
        cat.offerings = cat.offerings.filter((r) => r.term === "1272");
      if (!home) f.catalog.offerings = [];
      for (const r of f.catalog.offerings)
        r.rules = [
          clause({ op: "standing" }, "prerequisite", {
            text: "Prereq: Soph standing.",
          }),
        ];
      const p = solveReference(valid(f));
      assert.deepEqual(
        p.picks.filter(readyProposal).map((r) => [r.code, r.campus, r.term]),
        [[a, "MNS", "1272"]],
      );
    },
  );
}
for (const conflict of [false, true])
  test(
    (conflict ? "conflicting" : "control: matching") +
      " reports may retain a credit lower bound but cannot silently close a disputed requirement",
    () => {
      const f = input([a], { move: "", graduation: "1268" });
      f.catalog.offerings = [];
      for (const n of [2, conflict ? 3 : 2])
        posted(f, a, "completed", "MNS", n, "Spring2026");
      f.options.priorCredits = 2;
      const p = solveReference(valid(f)),
        r = campusFeasibility(f, p);
      assert.equal(r.transition.earned, 2);
      assert.equal(
        p.gaps.some((g) => g.kind === "load_conflict"),
        conflict,
      );
      assert.deepEqual(
        r.requirements.map((row) => row.codes),
        conflict ? [[a]] : [],
      );
    },
  );
for (const start of ["1268", "1272"])
  test(
    (start === "1268" ? "inside" : "before") +
      " horizon, a missing in-progress hour value cannot independently establish 30 credits",
    () => {
      const f = prior(input([a, b], { start }));
      f.catalog.offerings = f.catalog.offerings.filter(
        (r) => r.code === b && r.term === "1268",
      );
      f.catalogs[0].offerings = f.catalogs[0].offerings.filter(
        (r) => r.code === a && r.term === "1272",
      );
      posted(f, b, "in-progress", "MNS", null);
      const p = solveReference(valid(f)),
        m = campusFeasibility(f, p).transition;
      assert.equal(p.budget.carry + p.budget.placed, 0);
      assert.deepEqual(
        [m.earned, m.projected, m.applyTerm, m.uncertain],
        [27, 0, null, true],
      );
    },
  );

function defaultActive(current) {
  const f = input([a]);
  posted(f, b, "in-progress");
  if (current) {
    record(f, c, "planned", "Autumn2026", 3, { userStatus: "registered" });
    Object.assign(f.plan.semesters.at(-1), {
      campus: "MNS",
      creditOrigin: "institutional",
    });
  }
  f.plan.catalogTerm = "Autumn2023";
  f.plan = planSchema.parse(f.plan);
  const s = initialStudy(f.plan, new Date(2026, 11, 15), f.tree);
  f.options = studyRequest(f.tree, s, prefs, 0).options;
  f.catalog.offerings = [a, b, c].map((code) => ({
    ...f.catalog.offerings[0],
    courseId: code,
    code,
    tags: [],
  }));
  f.catalogs[0].offerings = [];
  return { f, s, p: solveReference(f) };
}

for (const alsoRegistered of [false, true])
  test(
    (alsoRegistered
      ? "with another registration"
      : "control: in-progress only") +
      " default timeline retains the active semester without adding courses after the usual add deadline",
    () => {
      const { s, p } = defaultActive(alsoRegistered);
      assert.equal(s.entry, "1238");
      assert.equal(s.graduation, "1272");
      assert.equal(s.campus, "MNS");
      assert.deepEqual(
        [
          s.start,
          p.picks
            .filter((r) => r.term === "1268" && readyProposal(r))
            .map((r) => r.code),
        ],
        ["1272", []],
      );
    },
  );
