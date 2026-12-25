import assert from "node:assert/strict";
import test from "node:test";
import { clause, course, fixture, record } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { previewStudy } from "../../src/lib/planning/study-draft-move.ts";
import { studyAlternatives } from "../../src/lib/planning/study-alternatives.ts";
import { adjustStudy } from "../../src/lib/planning/study-adjustments.ts";
import { applyReferenceSchedule } from "../../src/lib/planning/reference-solver.ts";

const intro = "CSE 1223",
  stat = "STAT 1430.02",
  business = "BUSOBA 2320",
  next = "CSE 2123";
function transfer(campus = "MNS", code = intro) {
  const f = fixture(
    { children: [code, stat, business, next] },
    {
      terms: ["1268", "1272"],
      [stat]: { credits: 4 },
      [business]: { rules: [clause(course(stat))] },
      [next]: { rules: [clause(course(code))] },
    },
  );
  Object.assign(f.tree.program, {
    category: "major",
    degree: "Bachelor of Science",
    campuses: [campus, "COL"],
  });
  f.catalogs = [f.catalog];
  f.catalog = {
    ...f.catalog,
    campus,
    offerings: f.catalog.offerings
      .filter(
        (o) =>
          (o.code === stat && o.term === "1268") ||
          (o.code === business && o.term === "1272"),
      )
      .map((o) => ({ ...o, campus })),
  };
  Object.assign(f.options, {
    start: "1278",
    count: 4,
    limit: 18,
    forecast: true,
    campuses: { 1288: "COL", 1292: "COL" },
    degree: {
      entry: "1268",
      graduation: "1292",
      admission: "pending",
      education: "auto",
      complete: true,
    },
  });
  f.plan.schedule.campuses = { Autumn2027: campus, Spring2028: campus };
  record(f, code, "planned", "Autumn2027", null);
  record(f, business, "planned", "Spring2028", null);
  return f;
}

test("the original blocked draft still shows a Columbus lead with its exact season and a later fallback", () => {
  const f = transfer();
  const strict = solveReference(f);
  assert.equal(strict.blockedByExisting, true);
  assert.equal(strict.picks.length, 0);
  const before = structuredClone([f, strict]);
  const rows = studyAlternatives(f, strict);
  assert.deepEqual(
    rows.map((r) => [r.code, r.kind, r.term, r.campus, r.observedTerm]),
    [
      [intro, "other-campus", "1278", "COL", "1268"],
      [intro, "later", "1288", "COL", "1268"],
    ],
  );
  assert.equal(rows[0].scheduledCampus, "MNS");
  assert.equal(rows[0].forecast, true);
  assert.equal(rows[0].hours, 3);
  assert.deepEqual([f, strict], before);
});

test("a delayed draft can have a regional-year opportunity at Columbus even when approval is unknown", async () => {
  for (const campus of ["LMA", "MNS", "MRN", "NWK", "WST"]) {
    const f = transfer(campus, "ART 1234");
    const { input, preview, move } = await previewStudy(f, solveReference);
    assert.equal(move.to, "1288");
    const rows = studyAlternatives(input, preview);
    assert.deepEqual(
      rows.map((r) => [
        r.code,
        r.scheduledTerm,
        r.term,
        r.campus,
        r.home,
        r.kind,
      ]),
      [["ART 1234", "1288", "1278", "COL", campus, "earlier"]],
    );
  }
});

test("a saved visit identifies the teaching campus and a later route with no campus exception", async () => {
  const f = transfer();
  record(f, "TEST 1100", "completed", "Autumn2026", 15);
  record(f, "TEST 1200", "in-progress", "Spring2027", 15);
  const { input, preview, move } = await previewStudy(f, solveReference);
  assert.ok(move.visit);
  const rows = studyAlternatives(input, preview);
  assert.deepEqual(
    rows.map((r) => [r.code, r.kind, r.term, r.campus, r.home]),
    [
      [intro, "visit", "1278", "COL", "MNS"],
      [intro, "later", "1288", "COL", "COL"],
      // Additional rows retain their own alternatives after the prerequisite.
      [next, "earlier", "1282", "COL", "MNS"],
    ],
  );
});

test("ordinary suggested courses can surface earlier opportunities without moving their prerequisites", () => {
  const f = transfer();
  f.plan.semesters.shift();
  const preview = solveReference(f);
  assert.ok(preview.picks.some((p) => p.code === intro));
  const rows = studyAlternatives(f, preview);
  assert.deepEqual(
    rows.map((r) => [r.code, r.kind, r.term]),
    [[intro, "earlier", "1278"]],
  );
  const earlier = preview.terms.find((t) => t.term === "1278");
  assert.equal(rows[0].needsRoom, false);
  earlier.load = 14;
  earlier.reservedHours = 1.5;
  preview.terms.find((t) => t.term === "1282").load = 18;
  assert.equal(studyAlternatives(f, preview)[0].needsRoom, true);
});

test("no invented locations, course variants, online sections or alternate seasons", () => {
  for (const change of [
    (f) => (f.options.forecast = false),
    (f) => (f.options.degree.entry = "1278"),
    (f) => (f.plan.semesters[0].courses[0].userStatus = "registered"),
    (f) => (f.plan.semesters[0].courses[0].status = "in-progress"),
    (f) => (f.plan.semesters[0].courses[0].status = "completed"),
    (f) => f.catalogs[0].offerings.push({ ...f.catalogs[0].offerings[0] }),
    (f) => (f.catalogs[0].offerings[0].code = intro + ".01"),
    (f) => (f.catalogs[0].offerings[0].status = "inactive"),
    (f) => (f.catalogs[0].offerings[0].career = "Graduate"),
    (f) => (f.catalogs[0].offerings[0].verifiedRules = false),
    (f) => (f.catalogs[0].offerings[0].max = 4),
  ]) {
    const f = transfer();
    change(f);
    const alt = studyAlternatives(f, solveReference(f));
    assert.ok(
      !alt.some((r) => r.term === "1278" && r.code === intro),
      String(change),
    );
  }
});

test("a Columbus-only route never proposes an unselected regional campus", () => {
  const f = transfer();
  [f.catalog, f.catalogs[0]] = [f.catalogs[0], f.catalog];
  f.plan.semesters = [];
  f.plan.schedule.campuses = {};
  const preview = solveReference(f);
  assert.ok(preview.picks.length);
  assert.deepEqual(studyAlternatives(f, preview), []);
});

test("a published catalog entry is not labeled as a projection or proof of online delivery", () => {
  const f = transfer();
  f.options.start = "1268";
  f.options.degree.entry = "1258";
  f.options.campuses = { 1278: "COL", 1282: "COL" };
  f.options.degree.graduation = "1282";
  f.plan.semesters[0].term = "Autumn2026";
  f.plan.semesters[1].term = "Spring2027";
  f.plan.schedule.campuses = { Autumn2026: "MNS", Spring2027: "MNS" };
  const preview = solveReference(f);
  const alt = studyAlternatives(f, preview).find(
    (r) => r.kind === "other-campus",
  );
  assert.equal(alt.term, "1268");
  assert.equal(alt.observedTerm, alt.term);
  assert.equal(alt.forecast, false);
  assert.ok(!("online" in alt));
  assert.deepEqual(
    studyAlternatives(f, { ...preview, publication: "old" }),
    [],
  );
});
test("a route conflict is not a selected visiting course", () => {
  const f = transfer();
  f.plan.schedule.campuses.Autumn2027 = "COL";
  assert.ok(
    !studyAlternatives(f, solveReference(f)).some((r) => r.kind === "visit"),
  );
});
test("an earlier suggestion needs enough prior credit and prefers a term with room", () => {
  const f = transfer();
  f.plan.semesters.shift();
  const preview = solveReference(f);
  const pick = preview.picks.find((p) => p.code === intro);
  preview.terms.find((t) => t.term === "1278").load = 18;
  assert.equal(
    studyAlternatives(f, preview).find((r) => r.code === intro).term,
    "1282",
  );
  pick.minimumPrior = 60;
  assert.ok(!studyAlternatives(f, preview).some((r) => r.code === intro));
});

test("a requested second-year visit is scoped to one proposal and survives a new plan", async () => {
  for (const campus of ["LMA", "MNS", "MRN", "NWK", "WST"]) {
    const f = transfer(campus, "TEST 2121");
    f.plan.semesters.shift();
    f.plan.semesters[0].courses[0].id = "regional-course";
    record(f, "TEST 1100", "completed", "Autumn2026", 15);
    record(f, "TEST 1200", "in-progress", "Spring2027", 15);
    const initial = solveReference(f);
    const offers = studyAlternatives(f, initial, {}).filter(
      (o) => o.code === "TEST 2121",
    );
    assert.deepEqual(
      offers.map((o) => o.term),
      ["1278", "1282"],
    );
    const earlier = offers[0];
    const pin = {
      kind: "place",
      code: earlier.code,
      term: earlier.term,
      campus: earlier.campus,
      from: earlier.scheduledTerm,
    };
    const adjusted = await adjustStudy(
      f,
      [pin],
      solveReference,
      f.plan,
      "auto",
      initial,
    );
    assert.ok(
      adjusted.preview.picks.some(
        (p) =>
          p.term === "1278" && p.campus === "COL" && p.code === earlier.code,
      ),
    );
    assert.ok(
      !adjusted.preview.picks.some(
        (p) =>
          p.term === "1278" && p.campus === "COL" && p.code !== earlier.code,
      ),
    );
    let seq = 0;
    const copy = applyReferenceSchedule(
      adjusted.input,
      adjusted.preview,
      () => "copy-" + ++seq,
      { drafts: true, acknowledge: true },
    );
    assert.equal(copy.schedule.campuses.Autumn2027, campus);
    assert.equal(
      copy.semesters.flatMap((s) => s.courses).find((c) => c.number === "2121")
        .draftCampus.campus,
      "COL",
    );
    f.options.degree.entry = "1278";
    await assert.rejects(
      adjustStudy(f, [pin], solveReference, f.plan, "auto", initial),
    );
  }
});
test("an imported draft can choose the exact later term and return to the original visit", async () => {
  const f = transfer();
  record(f, "TEST 1100", "completed", "Autumn2026", 15);
  record(f, "TEST 1200", "in-progress", "Spring2027", 15);
  const initial = await previewStudy(f, solveReference);
  const pin = { kind: "draft", code: intro, term: "1288" };
  const delayed = await adjustStudy(
    f,
    [pin],
    solveReference,
    f.plan,
    "auto",
    initial.preview,
  );
  assert.equal(delayed.move.to, pin.term);
  const earlier = studyAlternatives(delayed.input, delayed.preview, {
    draft: delayed.move,
  }).find((r) => r.code === intro && r.kind === "earlier");
  assert.equal(earlier.term, "1278");
  const back = await adjustStudy(
    f,
    [{ ...pin, term: earlier.term }],
    solveReference,
    f.plan,
    "later",
    delayed.preview,
  );
  assert.equal(back.move.visit, true);
  assert.ok(back.preview.picks.length > 0);
});
