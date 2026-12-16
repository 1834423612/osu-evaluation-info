import {
  campusIndex,
  draftReservation,
  sharedVariantRules,
} from "../../src/lib/planning/study-campus.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { fixture, record, course, clause } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { recordedHours } from "../../src/lib/planning/reference-profile.ts";
import { checkDegree } from "../../src/lib/planning/degree-check.ts";
import { planSchema } from "../../src/lib/planning/model.ts";
import { defaultTimeline } from "../../src/lib/planning/degree-policy.ts";
import { existingStudyRequest } from "../../src/lib/planning/study-settings.ts";
const terms = ["1268", "1272", "1278", "1282", "1288"];
const survey = { title: "University Survey", options: ["BUSADM 1100"] };
const guided = (
  spec = { children: [survey, "TEST 2210"] },
  opts = {},
  program = {},
) => {
  const f = fixture(spec, { terms, "BUSADM 1100": { credits: 1 }, ...opts });
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    category: "major",
    college: "Business",
    ...program,
  });
  Object.assign(f.options, {
    limit: 18,
    sensitive: [],
    heavyLimit: 20,
    degree: {
      entry: "1268",
      graduation: "1288",
      admission: "admitted",
      education: "auto",
      complete: true,
    },
  });
  return f;
};
const catalog = (f, code, fields = {}) =>
  f.catalog.offerings.push(
    ...fixture(code, { terms: f.catalog.terms, [code]: fields }).catalog
      .offerings,
  );
const restore = (f) => {
  f.plan = planSchema.parse(JSON.parse(JSON.stringify(f.plan)));
  return f;
};
const apply = (f, r, drafts = true, links = []) => {
  let n = 0;
  return applyReferenceSchedule(f, r, () => "q" + ++n, {
    acknowledge: true,
    drafts,
    links,
  });
};
const row = (r, key = "survey") => r.degree.find((x) => x.key === key);

const addDateConflict = (f, code, credits, reverse) => {
  record(f, code, "completed", "Autumn2026", credits);
  record(f, code, "completed", "Summer2026", credits);
  if (reverse) f.plan.semesters.reverse();
  return restore(f);
};
for (const family of ["ENGR 1182", "ENGR 1182.XX", "ENGR 1182.01"]) {
  test("prior credit prevents a reverse ENGR order for " + family, () => {
    const code = "ENGR 1181.01";
    const f = guided(
      code,
      {
        [code]: {
          terms: ["1272"],
          rules: [
            clause(null, "exclusion", {
              parse: "mentions_only",
              mentions: [family],
              text:
                "Not open to students with credit for " +
                family.split(" ")[1].toLowerCase() +
                ".",
            }),
          ],
        },
      },
      { college: "Engineering", code: "CSENG-BS" },
    );
    record(f, "ENGR 1182.01", "completed", "Autumn2026", 2);
    const preview = solveReference(restore(f));
    if (preview.picks.some((p) => p.code === code)) {
      assert.throws(
        () => apply(f, preview, false),
        /invalid|no_exact/,
        "reverse ENGR order became a confirmed allocation",
      );
    }
    assert.ok(!preview.picks.some((p) => p.code === code));
  });
}
for (const reverse of [false, true]) {
  test(
    "disputed Survey dates are not a confirmed completion, reverse=" + reverse,
    () => {
      const f = addDateConflict(guided(), "EXP 1100.02", 1, reverse);
      const preview = solveReference(f);
      assert.ok(preview.gaps.some((g) => g.kind === "load_conflict"));
      for (const d of [
        row(preview),
        checkDegree(f).find((r) => r.key === "survey"),
      ]) {
        assert.notEqual(d.state, "completed");
        assert.equal(d.conditional, true);
      }
    },
  );
  test(
    "a repeat reservation cannot erase the actual prior course, reverse=" +
      reverse,
    () => {
      const f = guided(
        { children: ["TEST 1100", "TEST 2210"] },
        {
          "TEST 2210": {
            terms: ["1272"],
            rules: [clause(course("TEST 1100"))],
          },
        },
      );
      record(f, "TEST 1100", "completed", "Autumn2026", 3);
      record(f, "TEST 1100", "planned", "Autumn2027", null, {
        repeated: true,
        studySuggestion: {
          kind: "choice",
          term: "Autumn2027",
          observedTerm: "1278",
        },
      });
      if (reverse) f.plan.semesters.reverse();
      const preview = solveReference(restore(f));
      assert.equal(preview.terms[1].locked, 3);
      const next = preview.picks.find((p) => p.code === "TEST 2210");
      assert.equal(next?.term, "1272");
      assert.ok(
        !next.conditional,
        "the completed attempt supports the prerequisite on its own",
      );
      assert.equal(preview.budget.earned, 3);
      assert.equal(preview.budget.placed, 0);
    },
  );
}
test("a disputed completion date cannot advance standing before both possible dates", () => {
  const f = guided("TEST 2210", {
    "TEST 2210": {
      terms: ["1272"],
      rules: [
        clause({ op: "standing" }, "prerequisite", {
          text: "Prereq: Sophomore standing.",
        }),
      ],
    },
  });
  for (let n = 0; n < 9; n++)
    record(f, "TEST " + (1200 + n), "completed", "Autumn2026", 3);
  record(f, "TEST 1100", "completed", "Autumn2026", 3);
  record(f, "TEST 1100", "completed", "Autumn2027", 3);
  const preview = solveReference(restore(f));
  assert.ok(preview.gaps.some((g) => g.kind === "load_conflict"));
  assert.ok(
    !preview.picks.some((p) => p.code === "TEST 2210" && !p.conditional),
  );
  assert.equal(recordedHours(f.plan, "1272"), 27);
});
test("an explicitly unknown credit origin plus no date does not prove institutional Survey", () => {
  const f = guided();
  record(f, "EXP 1100.02", "completed", null, 1);
  f.plan.semesters[0].creditOrigin = "unknown";
  assert.notEqual(row(solveReference(restore(f))).state, "completed");
});
for (const [code, title] of [
  ["ENGR 1100.02", "Introduction to Ohio State and Aviation"],
  ["ENGR 1100.01", "Introduction to Ohio State and Engineering"],
  ["EXP 1100.02", "University Exploration Survey"],
]) {
  test(
    "a prior one-credit OSU Survey suppresses a second college's Survey: " +
      code,
    () => {
      const f = guided();
      record(f, code, "completed", "Autumn2026", 1, { title });
      f.plan.semesters[0].creditOrigin = "institutional";
      const preview = solveReference(restore(f));
      assert.ok(!preview.picks.some((p) => p.code === "BUSADM 1100"));
      f.plan.semesters[0].creditOrigin = "transfer";
      f.plan.semesters[0].term = null;
      assert.notEqual(row(solveReference(f)).state, "completed");
    },
  );
}
test("Aviation is a separately scheduled Reflection, not an embedded engineering reflection", () => {
  const f = guided(
    "AVIATN 2220",
    {},
    { college: "Engineering", code: "AVIATIO-BS" },
  );
  f.options.priorCredits = 100;
  f.tree.version.label = "AU2026";
  record(f, "GENED 1201", "completed", "Autumn2026", 1);
  catalog(f, "GENED 1201", { credits: 1, tags: ["S1"] });
  catalog(f, "GENED 4001", { credits: 1, tags: ["S2"] });
  const preview = solveReference(restore(f));
  assert.ok(preview.picks.some((x) => x.code === "GENED 4001"));
  assert.ok(!row(preview, "embedded"));
});
for (const code of ["STAT 1430", "STAT 1430.01"]) {
  test(
    "the common exclusion of every variant survives a shorthand reservation: " +
      code,
    () => {
      const attrs = {
        credits: 4,
        rules: [
          clause(course("MATH 1131")),
          clause(null, "exclusion", {
            text: "Not open to students with credit for Stat 2450.01.",
            mentions: ["STAT 2450.01"],
            parse: "mentions_only",
          }),
        ],
      };
      const f = guided(
        {
          children: [
            { options: ["STAT 1430.01", "STAT 1430.02"] },
            "BUSOBA 2320",
          ],
        },
        {
          terms: ["1268", "1272"],
          "STAT 1430.01": attrs,
          "STAT 1430.02": attrs,
          "BUSOBA 2320": {
            rules: [
              clause(course("STAT 1430"), "prerequisite", {
                text: "Prereq: Stat 1430.",
              }),
            ],
          },
        },
      );
      f.options.forecast = true;
      record(f, code, "planned", "Autumn2027", null);
      record(f, "STAT 2450.01", "completed", "Autumn2026", 3);
      const preview = solveReference(restore(f));
      assert.ok(preview.gaps.length, "no variant can be used");
      assert.ok(!preview.picks.some((p) => p.code === "BUSOBA 2320"));
    },
  );
}

test("AU26 institutional completion retains the same entry and SP27 planning dates", () => {
  const f = guided();
  record(f, "TEST 1200", "in-progress", "Autumn2026", 3);
  f.plan.semesters[0].creditOrigin = "institutional";
  const now = new Date(2026, 11, 15);
  const expected = {
    entry: "1268",
    start: "1272",
    graduation: "1302",
    campus: "COL",
  };
  assert.deepEqual(defaultTimeline(restore(f).plan, now), expected);
  f.plan.semesters[0].courses[0].status = "completed";
  assert.deepEqual(defaultTimeline(restore(f).plan, now), expected);
});
for (const status of ["planned", "in-progress"]) {
  test(
    "the institutional Survey has its own status despite a same-code transfer: " +
      status,
    () => {
      const f = guided();
      record(f, "BUSADM 1100", "completed", null, 3);
      f.plan.semesters[0].creditOrigin = "transfer";
      record(
        f,
        "BUSADM 1100",
        status,
        "Spring2027",
        1,
        status === "planned" ? { userStatus: "registered" } : {},
      );
      f.plan.semesters[1].creditOrigin = "institutional";
      const p = solveReference(restore(f));
      assert.equal(p.terms[0].locked, 1);
      assert.equal(p.budget.earned, 3);
      assert.equal(p.budget.placed, 0);
      assert.equal(
        p.matches.find((m) => m.code === "BUSADM 1100")?.courseId,
        "course-2",
      );
      assert.equal(
        row(p).state,
        status === "planned" ? "registered" : "in-progress",
      );
      assert.ok(row(p).conditional);
    },
  );
}
for (const key of ["admission", "honors"]) {
  test(
    "a saved prerequisite cannot evade rechecking the student's new " +
      key +
      " setting",
    () => {
      const dep = key === "honors" ? "TEST 2200H" : "TEST 2200";
      const spec = { children: [dep, "TEST 3300"] };
      const criteria =
        key === "honors"
          ? []
          : [
              clause({ op: "program_condition" }, "prerequisite", {
                text: "Prereq: Admission to the Business Administration major.",
              }),
            ];
      const f = guided(spec, {
        [dep]: { terms: ["1272"], rules: criteria },
        "TEST 3300": { terms: ["1278"], rules: [clause(course(dep))] },
      });
      f.options.honors = true;
      f.options.count = 1;
      f.options.degree.graduation = "1272";
      const p = solveReference(restore(f));
      assert.deepEqual(
        p.picks.map((q) => q.code),
        [dep],
      );
      const saved = apply(f, p, false);
      f.options.count = 4;
      f.options.degree.graduation = "1288";
      if (key === "honors") f.options.honors = false;
      else f.options.degree.admission = "1282";
      assert.deepEqual(
        solveReference(f).picks,
        [],
        "the new setting disallows the prerequisite in SP27",
      );
      f.plan = saved;
      const r = solveReference(restore(f));
      assert.ok(
        !r.picks.some(
          (item) =>
            item.code === "TEST 3300" &&
            item.credits !== null &&
            !item.conditional,
        ),
        "an unsupported prerequisite let a dependent become a saveable published placement",
      );
      assert.ok(
        r.gaps.length ||
          r.blockedByExisting ||
          r.reservations?.some((q) => q.code === dep),
      );
    },
  );
}

for (const origin of ["transfer", "exam", "institutional"]) {
  for (const status of ["in-progress", "registered"]) {
    test(
      "prior " +
        origin +
        " credit never erases the load of a same-code " +
        status +
        " seat",
      () => {
        const f = guided("TEST 2210", { "TEST 2210": { terms: ["1272"] } });
        f.options.limit = 7;
        record(
          f,
          "MATH 1151",
          "completed",
          origin === "institutional" ? "Autumn2026" : null,
          5,
        );
        f.plan.semesters[0].creditOrigin = origin;
        for (let i = 0; i < 2; i++) {
          record(
            f,
            "MATH 1151",
            status === "registered" ? "planned" : status,
            "Spring2027",
            5,
            status === "registered" ? { userStatus: "registered" } : {},
          );
          f.plan.semesters.at(-1).creditOrigin = "institutional";
        }
        catalog(f, "MATH 1151", { credits: 5 });
        const p = solveReference(restore(f));
        assert.equal(
          p.terms[0].locked,
          5,
          "a single enrollment imported twice consumes five hours",
        );
        assert.ok(!p.picks.some((q) => q.code === "TEST 2210"));
        assert.equal(p.budget.earned, 5);
        assert.equal(p.budget.placed, 0);
      },
    );
  }
}

test("reopening a saved goal recalculates recorded credits instead of injecting zero", () => {
  const f = guided();
  f.plan.catalogTerm = "Autumn 2026";
  record(f, "TEST 1100", "completed", "Autumn2026", 3);
  f.plan.semesters[0].creditOrigin = "institutional";
  const p = solveReference(restore(f));
  f.plan = apply(f, p, false);
  const request = existingStudyRequest(
    restore(f).plan,
    f.tree,
    new Date(2026, 11, 15),
  );
  assert.ok(request?.options.degree);
  const replay = solveReference({ ...f, options: request.options });
  assert.equal(replay.budget.earned, 3);
  assert.equal(replay.budget.projected, p.budget.projected);
});
test("a home campus with an impossible prerequisite does not consume an eligible opt-in slot", () => {
  const f = guided(
    "TEST 2210",
    { "TEST 2210": { terms: ["1272"] } },
    { campuses: ["COL", "MNS"] },
  );
  const regional = structuredClone(f.catalog);
  regional.campus = "MNS";
  for (const item of regional.offerings) item.campus = "MNS";
  f.catalogs = [regional];
  f.catalog.offerings[0].rules = [clause(course("TEST 1100"))];
  assert.deepEqual(solveReference(restore(f)).picks, []);
  f.options.regional = ["MNS"];
  f.options.regionalFrom = "1272";
  const p = solveReference(f);
  assert.equal(p.picks.find((v) => v.code === "TEST 2210")?.campus, "MNS");
  const written = apply(f, p, false)
    .semesters.flatMap((s) => s.courses)
    .find((c) => c.number === "2210");
  assert.equal(written?.catalogPlacement?.campus, "MNS");
  assert.equal(written?.catalogPlacement?.homeCampus, "COL");
});

for (const [label, existing, tag, possible, otherTags] of [
  ["natural sciences", "EARTHSC 1105", "F5", "BIOLOGY 1113", ["F5"]],
  ["citizenship", "CIVICLL 2100", "T1", "POLITSC 2100", ["T1", "H1"]],
  ["same theme", "ENGLISH 2200", "T3", "HISTORY 3400", ["T3", "H1"]],
  [
    "an unlocked alternate theme",
    "ENGLISH 2200",
    "T3",
    "HISTORY 3400",
    ["T4", "H1"],
  ],
]) {
  test(
    "an existing partial GE cannot displace a complete eligible option for " +
      label,
    () => {
      const f = guided("TEST 2210");
      const key = tag === "T3" ? "choice" : tag;
      catalog(f, possible, { credits: 4, tags: otherTags });
      assert.ok(row(solveReference(f), key).codes.includes(possible));
      record(f, existing, "completed", "Autumn2026", 3);
      catalog(f, existing, { credits: 3, tags: [tag] });
      const preview = solveReference(restore(f));
      assert.equal(row(preview, key).state, "suggested");
      assert.deepEqual(row(preview, key).codes, [possible]);
      assert.ok(
        !preview.picks.some(
          (p) => p.code === possible && p.path.startsWith("degree/elective"),
        ),
      );
    },
  );
}

test("two imports of the same class section differ only in the repeat marker", () => {
  const f = guided("TEST 2210", { "TEST 2210": { terms: ["1272"] } });
  f.options.limit = 8;
  for (const repeated of [false, true]) {
    record(f, "MATH 1151", "in-progress", "Spring2027", 5, {
      repeated,
      section: "12345",
      session: "1",
    });
    Object.assign(f.plan.semesters.at(-1), {
      creditOrigin: "institutional",
      campus: "COL",
    });
  }
  catalog(f, "MATH 1151", { credits: 5 });
  const p = solveReference(restore(f));
  assert.equal(p.terms[0].locked, 5);
  assert.equal(p.terms[0].load, 8);
  assert.ok(p.picks.some((v) => v.code === "TEST 2210"));
});

test("reciprocal decimal exclusions preserve common prerequisite and external restrictions without choosing a section", () => {
  const choices = ["STAT 1430.01", "STAT 1430.02"];
  const opts = { terms: ["1268", "1272"] };
  for (const code of choices) {
    const other = choices.find((n) => n !== code);
    opts[code] = {
      credits: 4,
      rules: [
        clause(course("MATH 1131"), "prerequisite", {
          mentions: ["MATH 1131"],
        }),
        clause(null, "exclusion", {
          text:
            "Not open to students with credit for " + other + " or 2450.01.",
          mentions: [other, "STAT 2450.01"],
          parse: "mentions_only",
        }),
      ],
    };
  }
  const f = guided({ children: [{ options: choices }] }, opts);
  f.options.forecast = true;
  const before = structuredClone(f.catalog.offerings);
  const index = campusIndex(f);
  const r = draftReservation(f, index, "STAT 1430", "1278", "COL");
  assert.deepEqual(r.alternatives, choices);
  const common = sharedVariantRules(index, r);
  assert.equal(common.code, "STAT 1430");
  assert.deepEqual(common.rules[0].expression, course("MATH 1131"));
  assert.deepEqual(common.rules[1].mentions, ["STAT 2450.01"]);
  assert.deepEqual(f.catalog.offerings, before);
  const variant = index.at(choices[1], "1268", "COL");
  variant.rules[0].expression = course("MATH 1151");
  assert.equal(sharedVariantRules(index, r), null);
  variant.rules[0].expression = course("MATH 1131");
  variant.rules[1].mentions.push("STAT 3201");
  assert.equal(sharedVariantRules(index, r), null);
});

test("a proposed institutional survey remains a proposal after storage even with no credit origin", () => {
  const f = guided();
  const preview = solveReference(f);
  const plan = apply(f, preview);
  const stored = plan.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.subject === "BUSADM");
  assert.equal(stored.status, "planned");
  const r = checkDegree({ ...f, plan }).find((r) => r.key === "survey");
  assert.equal(r.conditional, true);
  assert.ok(["suggested", "planned"].includes(r.state), r.state);
});
