// Synthetic constraints for this scenario only, not institutional guidance.
import test from "node:test";
import assert from "node:assert/strict";
import { simulateSchedule } from "../../src/lib/planning/simulation.ts";
import { meetsMinimum } from "../../src/lib/planning/final-grades.ts";
import { campusFeasibility } from "../../src/lib/planning/campus-feasibility.ts";
import { referenceCampuses } from "../../src/lib/planning/reference-model.ts";
import {
  initialStudy,
  studyRequest,
} from "../../src/lib/planning/study-settings.ts";
import { fixture, clause, course, record } from "./reference-fixtures.mjs";
import {
  applyReferenceSchedule,
  readyProposal,
  solveReference,
  completionImpact,
} from "../../src/lib/planning/reference-solver.ts";
const math = "MATH 1131",
  target = "ACCTMIS 2200",
  capstone = "BUSFIN 3220";
const first = ["ENGLISH 1110", "ECON 2001.01", "COMM 1100", "GEOG 2200"];
const second = [target, "SOCIOLOGY 1101", "HISTORY 2200", "PHILOS 2100"];
const third = [capstone, "TEST 3211", "TEST 3230", "TEST 3240"];
function sample(grade, min = "C", campus = "MNS") {
  const courses = [math, ...first, ...second, ...third];
  const f = fixture(
    { children: courses },
    {
      campus,
      terms: ["1272", "1278", "1282"],
      options: {
        start: "1272",
        count: 3,
        limit: 15,
        sensitive: ["MATH", "STAT"],
        heavyLimit: 1,
        campuses: { 1278: "COL", 1282: "COL" },
        degree: {
          entry: "1268",
          graduation: "1282",
          admission: "pending",
          education: "legacy",
          pace: { quantitative: "gentle" },
        },
      },
      ...Object.fromEntries(
        courses.map((c) => [
          c,
          {
            terms: [
              second.includes(c) ? "1278" : third.includes(c) ? "1282" : "1272",
            ],
          },
        ]),
      ),
    },
  );
  Object.assign(f.tree.program, {
    title: "Information Systems (synthetic)",
    code: "INFOSYS-BS",
    career: "UGRD",
    campuses: ["COL"],
    category: "major",
    degree: "Bachelor of Science",
    college: "Business",
  });
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings
        .filter((o) => o.term !== "1272")
        .map((o) => ({
          ...o,
          campus: "COL",
          rules:
            o.code === target
              ? [
                  clause({
                    op: "minimum_grade",
                    grade: min,
                    arg: {
                      op: "any",
                      args: [course(math), course("MATH 1151")],
                    },
                  }),
                ]
              : o.code === capstone
                ? [clause(course(target))]
                : [],
        })),
    },
  ];
  f.catalog.offerings = f.catalog.offerings.filter((o) => o.term === "1272");
  f.plan.schedule.campuses = { Autumn2026: campus };
  if (campus === "COL") {
    f.catalog.offerings.push(...f.catalogs[0].offerings);
    f.catalogs = [];
  }
  return record(f, math, "completed", "Autumn2026", 3, { bdpGrade: grade });
}

function spring(p) {
  return p.picks
    .filter((c) => c.term === "1272")
    .map((c, i) => {
      const [subject, catalogNumber] = c.code.split(" ");
      const row = {
        classNumber: String(1001 + i),
        section: "01",
        component: "Lecture",
        instructionMode: i === 3 ? "DL" : "P",
        availabilityState: "error",
        meetings: [
          {
            days: i === 3 ? [1, 3] : [i * 2],
            startTime: "10:00",
            endTime: "11:00",
            startDate: "2027-01-11",
            endDate: "2027-04-26",
          },
        ],
      };
      return {
        termCode: c.term,
        campusCode: c.campus,
        subject,
        catalogNumber,
        sections: [row],
      };
    });
}
test("Mansfield Information Systems example separates weekly campus-free days from blocked online meetings", () => {
  const f = sample("B");
  const r = solveReference(f);
  const rows = spring(r);
  assert.equal(rows.length, 4);
  assert.ok(rows.every((c) => c.campusCode === "MNS"));
  assert.ok(
    r.picks
      .filter((p) => p.term !== "1272")
      .every((p) => p.campus === "COL" && p.conditional),
  );
  assert.ok(r.terms.every((t) => t.load >= 12 && t.load <= 15 && t.heavy <= 1));
  const pref = { buffer: 10, compact: true, blocked: [] };
  const remote = simulateSchedule(rows, {}, pref, { minFreeWeekdays: 2 });
  assert.equal(remote.report.result, "feasible");
  const avoid = { ...pref, blocked: [{ days: [1, 3], start: 0, end: 1440 }] };
  const blocked = simulateSchedule(rows, {}, avoid);
  assert.equal(blocked.report.result, "infeasible");
  assert.ok(blocked.conflicts.some((c) => c.reason === "blocked"));
  const alternate = structuredClone(rows[3].sections[0]);
  Object.assign(alternate, { classNumber: "2011", section: "02" });
  Object.assign(alternate.meetings[0], {
    days: [0, 2],
    startTime: "12:00",
    endTime: "13:00",
  });
  rows[3].sections.push(alternate);
  const fixed = simulateSchedule(rows, {}, avoid);
  assert.equal(fixed.report.result, "feasible");
  assert.equal(fixed.choices[3].sections[0].classNumber, "2011");
});
test("Mansfield grade and version evidence controls support without waiving campus review or claiming a delay", () => {
  for (const [grade, minimum, support] of [
    [undefined, "C", undefined],
    ["D", "C", false],
    ["B", "C", true],
    ["B", "A", false],
  ]) {
    const f = sample(grade, minimum);
    if (minimum === "A") {
      f.tree.version.id = 103;
      f.tree.version.label = "AU2024";
      f.tree.version.treeId = "103.synthetic";
      f.catalog.versionId = f.catalogs[0].versionId = 103;
    }
    const r = solveReference(f);
    const picked = r.picks.find((p) => p.code === target);
    assert.equal(meetsMinimum(grade, minimum), support);
    assert.equal(!!picked, support !== false);
    assert.equal(
      r.picks.some((p) => p.code === capstone),
      support !== false,
    );
    if (support === undefined)
      assert.ok(picked.review.length && picked.conditional);
    if (support === true) {
      assert.ok(picked.conditional);
      assert.deepEqual(r.timing.find((t) => t.code === target).unlocks, [
        capstone,
      ]);
      assert.equal(completionImpact(f, target, 1).delay, null);
    }
    if (support === false) {
      assert.ok(r.gaps.some((g) => g.title === capstone));
      const repaired = solveReference(
        record(f, "MATH 1151", "completed", "Spring2026", 4, { bdpGrade: "A" }),
      );
      assert.ok(repaired.picks.some((p) => p.code === target && p.conditional));
    }
  }
  const missing = sample("B");
  missing.tree.version.state = "metadata_only";
  assert.throws(() => solveReference(missing), /reference_mismatch/);
});

// Use the same route settings as the builder. The home-only variant has an
// invented program and catalog so this never asserts a real local degree.
function route(campus, { move = "", approved = false, local = false } = {}) {
  const f = sample("B", "C", campus);
  if (local && campus !== "COL") {
    Object.assign(f.tree.program, {
      code: "LOCAL-BS",
      title: "Synthetic local degree",
      campuses: [campus],
    });
    f.catalog.offerings.push(
      ...f.catalogs[0].offerings.map((row) => ({ ...row, campus })),
    );
  }
  const form = {
    ...initialStudy(f.plan, new Date("2026-12-20T12:00:00Z"), f.tree),
    campus,
    move,
    campusApproved: approved,
    entry: "1268",
    start: "1272",
    graduation: "1282",
    summer: false,
    education: "legacy",
    forecast: false,
    admission: "admitted",
    limit: "15",
    complete: false,
  };
  const request = studyRequest(
    f.tree,
    form,
    {
      sensitive: ["MATH", "STAT"],
      heavyLimit: 1,
      pace: { quantitative: "gentle" },
    },
    3,
  );
  assert.ok(request);
  assert.equal(request.compare.includes("COL"), campus !== "COL");
  f.options = request.options;
  return f;
}
function audit(f) {
  const preview = solveReference(f);
  const a = campusFeasibility(f, preview);
  const required = a.requirements.find((x) => x.codes.includes(target));
  return { preview, required, transition: a.transition, phases: a.phases };
}
function save(f, preview, drafts = false) {
  let n = 0;
  return applyReferenceSchedule(f, preview, () => "new" + ++n, {
    acknowledge: true,
    drafts,
  });
}
const campuses = ["COL", "LMA", "MNS", "MRN", "NWK", "WST"];
test("all supported planning campuses have a local and transition control", () => {
  assert.deepEqual([...referenceCampuses].sort(), campuses);
});
for (const campus of campuses) {
  test(
    campus +
      " keeps published local courses on the selected campus through save",
    () => {
      const f = route(campus, { local: true });
      const { preview, transition, required } = audit(f);
      assert.equal(transition.term, null);
      assert.equal(required.stay.state, "published");
      assert.equal(preview.picks.length, 12);
      assert.ok(
        preview.picks.every((p) => p.campus === campus && readyProposal(p)),
      );
      const saved = save(f, preview);
      assert.deepEqual(saved.schedule.campuses, {
        Autumn2026: campus,
        Spring2027: campus,
        Autumn2027: campus,
        Spring2028: campus,
      });
      assert.equal(f.plan.schedule.campuses.Spring2027, undefined);
    },
  );
  if (campus === "COL") continue;
  test(
    "Columbus requires explicit permission and the selected start term before using " +
      campus,
    () => {
      const f = route("COL");
      const regional = f.catalog.offerings.filter((o) => o.code === target);
      f.catalog.offerings = f.catalog.offerings.filter(
        (o) => o.code !== target,
      );
      f.catalogs = [
        {
          ...f.catalog,
          campus,
          offerings: regional.map((o) => ({ ...o, campus })),
        },
      ];
      const denied = (input) => {
        const preview = solveReference(input);
        assert.ok(
          !preview.picks.some((p) => p.code === target || p.code === capstone),
        );
      };
      denied(f);
      f.options.regional = [campus];
      f.options.regionalFrom = "1282";
      denied(f);
      f.options.regionalFrom = "1278";
      const preview = solveReference(f);
      const selected = preview.picks.find((p) => p.code === target);
      assert.equal(selected.campus, campus);
      assert.equal(selected.conditional, true);
      const saved = save(f, preview, true);
      assert.equal(saved.schedule.campuses.Autumn2027, "COL");
      const next = saved.semesters
        .flatMap((s) => s.courses)
        .find((c) => c.subject + " " + c.number === target);
      assert.deepEqual(next.draftCampus, {
        term: "Autumn2027",
        campus,
        homeCampus: "COL",
      });
      f.options.regional = [];
      assert.throws(() => save(f, preview, true), /stale_preview/);
    },
  );
  test(
    campus +
      " does not authorize Columbus courses from a comparison or unverified move",
    () => {
      const stay = audit(route(campus));
      assert.ok(stay.preview.blockedByExisting);
      assert.equal(stay.preview.picks.length, 0);
      assert.equal(stay.required.stay.state, "elsewhere");
      assert.equal(stay.transition.term, null);

      const f = route(campus, { move: "1278" });
      const { preview, transition, required, phases } = audit(f);
      assert.deepEqual(
        phases.map((p) => p.home),
        [campus, "COL"],
      );
      assert.equal(transition.term, "1278");
      assert.equal(transition.earned, 3);
      assert.equal(transition.projected, 12);
      assert.equal(transition.applyTerm, null);
      assert.equal(required.stay.state, "elsewhere");
      assert.equal(required.current.state, "published");
      assert.equal(preview.picks.length, 12);
      assert.ok(
        preview.picks.every(
          (p) =>
            p.campus === (p.term === "1272" ? campus : "COL") &&
            !readyProposal(p),
        ),
      );
      assert.throws(() => save(f, preview), /no_exact_placements/);
      const saved = save(f, preview, true);
      assert.equal(saved.schedule.campuses.Spring2027, campus);
      assert.equal(saved.schedule.campuses.Autumn2027, "COL");
      assert.ok(
        saved.semesters
          .flatMap((s) => s.courses)
          .every((c) => !c.catalogPlacement),
      );

      const approved = route(campus, { move: "1278", approved: true });
      assert.throws(() => save(approved, preview, true), /stale_preview/);
      const exact = audit(approved).preview.picks.filter(readyProposal);
      assert.equal(exact.length, 8);
      assert.ok(exact.every((p) => p.term >= "1278" && p.campus === "COL"));
    },
  );
  test(
    campus +
      " cannot borrow a Columbus seat before moving or infer its availability from absent evidence",
    () => {
      const f = route(campus, { move: "1278" });
      const main = f.catalogs[0];
      main.offerings.find((o) => o.code === target).term = "1272";
      const early = audit(f);
      assert.equal(early.required.phases[0].state, "elsewhere");
      assert.ok(
        !early.preview.picks.some(
          (p) => p.code === target || p.code === capstone,
        ),
      );

      f.catalogs = [];
      const unknown = audit(f);
      assert.equal(unknown.required.current.state, "review");
      assert.ok(
        unknown.preview.gaps.some(
          (g) => g.kind === "campus" && g.detail === "COL",
        ),
      );
      assert.ok(
        unknown.preview.picks.every(
          (p) => p.campus === campus && p.term === "1272",
        ),
      );
      assert.throws(
        () => completionImpact(f, target, 1),
        /invalid_timing_request/,
      );
      assert.equal(completionImpact(f, first[0], 0).delay, null);
    },
  );
}
test("A05 | a Columbus restriction before the move must not block ordinary local plans", () => {
  for (const campus of referenceCampuses) {
    const f = route(campus, { local: true }),
      base = solveReference(f);
    f.options.visitMode = "no_col";
    const p = solveReference(f);
    assert.deepEqual(p.picks, base.picks);
    assert.throws(() => save(f, base), /stale_preview/);
    assert.deepEqual(
      save(f, p).schedule.campuses,
      save(f, solveReference(f)).schedule.campuses,
    );
  }
});
