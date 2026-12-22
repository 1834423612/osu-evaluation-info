import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { copyPlanShare } from "../../src/lib/planning/share-snapshot.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";

const modulePath = "../../scripts/planning/pathway-fixture.mjs";
test("discover the same major by scenario and course with distinct timetables", async () => {
  assert.ok(
    existsSync(new URL(modulePath, import.meta.url)),
    "public major index available",
  );
  const { pathwayIndex, pathwayThemes } = await import(modulePath);
  const fisher = pathwayIndex.find((p) => p.code === "FINANCE-BS");
  assert.ok(fisher.courses.includes("MATH 1131"));
  assert.ok(fisher.variants.some((v) => v.theme === "math"));
  assert.ok(fisher.variants.some((v) => v.theme === "transfer"));
  for (const p of pathwayIndex) {
    assert.equal(new Set(p.variants.map((v) => v.id)).size, p.variants.length);
    assert.ok(p.variants.some((v) => v.id === "standard"));
    for (const v of p.variants)
      assert.ok(pathwayThemes.some((t) => t.id === v.theme));
  }
});
test("all published variants retain each course once, respect term loads and are copyable drafts", async () => {
  const { pathwayIndex } = await import(modulePath);
  const { readPathway, materialize, toPlanShare } = await import(modulePath);
  for (const p of pathwayIndex) {
    const data = readPathway(p.code);
    const seen = new Set();
    for (const v of p.variants) {
      const view = materialize(data, v.id);
      const rows = view.flatMap((t) => t.items.map((x) => x.code));
      const key = JSON.stringify(
        view.map((t) => [t.term, ...t.items.map((x) => x.code).sort()]),
      );
      assert.equal(seen.has(key), false, p.code + " " + v.id);
      seen.add(key);
      assert.equal(new Set(rows).size, rows.length);
      assert.deepEqual(
        new Set(v.courses),
        new Set(rows.filter((c) => !c.startsWith("@"))),
      );
      assert.deepEqual(
        v.options,
        Object.fromEntries(
          view.flatMap((t) =>
            t.items
              .filter((x) => x.options.length)
              .map((x) => [x.code, x.options]),
          ),
        ),
      );
      const available = new Set(rows);
      for (const t of view) {
        for (const item of t.items) {
          for (const alternate of item.options) {
            assert.ok(!available.has(alternate), p.code + " " + alternate);
            available.add(alternate);
            const choice = data.catalog[alternate].seasons[t.key.at(-1)];
            assert.equal(choice.credits, item.credits);
            assert.ok(
              !data.variants.find((x) => x.id === v.id).requirements[item.code],
            );
          }
        }
      }
      for (const t of view) {
        assert.ok(
          t.load <= 18 && (t.load >= 12 || t.term.startsWith("Summer")),
          p.code + v.id + t.term,
        );
        for (const x of t.items)
          if (!x.reserved) {
            assert.ok(x.title && x.observed, p.code + x.code);
            if (x.code === "FAES 3191") assert.equal(x.credits, 0);
            else assert.ok(x.credits > 0, p.code + x.code);
          }
      }
      const total = view.reduce((n, t) => n + t.load, 0);
      const ref = data.variants.find((x) => x.id === v.id);
      assert.equal(
        total,
        ref.publishedHours +
          ref.estimatedHours +
          ref.reservedHours +
          ref.pendingHours,
      );
      assert.ok(total >= data.minimum);
      if (v.theme === "transfer") {
        assert.equal(ref.transfer.status, "pending");
        assert.equal(
          ref.pendingHours,
          ref.transfer.target === "STAT 1430.01" ? 4 : 3,
        );
        assert.equal(ref.transfer.term, ref.changes[ref.transfer.target]);
        assert.equal(ref.transfer.fallback, data.base[ref.transfer.target]);
      }
      const share = toPlanShare(view, "My plan");
      let seq = 0;
      const workspace = copyPlanShare(
        emptyPlan(),
        share,
        "my-scenario",
        () => "course-" + ++seq,
      );
      assert.equal(workspace.semesters.length, 0);
      const copied = workspace.scenarios[0].plan.semesters.flatMap(
        (t) => t.courses,
      );
      assert.equal(copied.length, rows.length);
      assert.ok(
        copied.every((x) => x.status === "planned" && x.credits === null),
      );
    }
  }
});
test("GE choices preserve both civic and foundation tags, never replace a core; transfer is conditional", async () => {
  const { readPathway, materialize } = await import(modulePath);
  const data = readPathway("FINANCE-BS");
  const rows = (v, changes) =>
    materialize(data, v, changes).flatMap((t) => t.items);
  const civic = rows("standard").find((x) => x.code === "HISTORY 2003");
  assert.ok(civic.options.length >= 3);
  for (const option of civic.options) {
    const items = rows("standard", { "HISTORY 2003": option });
    assert.ok(
      items.some(
        (x) =>
          x.code === option && x.tags.includes("CIV") && x.tags.includes("F4"),
      ),
    );
    assert.ok(!items.some((x) => x.code === "HISTORY 2003"));
  }
  assert.throws(() => rows("standard", { "MATH 1131": "ART 2100" }));
  assert.throws(() => rows("standard", { "HISTORY 2003": "ART 2100" }));
  assert.throws(() => rows("invalid"));
  assert.throws(() => readPathway("__proto__"));
  const transfer = rows("transfer");
  assert.equal(transfer.filter((x) => x.transfer).length, 1);
  assert.equal(transfer.find((x) => x.transfer).code, "ACCTMIS 2300");
  assert.ok(!transfer.some((x) => x.code === "ACCT 1212"));
});
test("standalone downloads distinguish the reference audit, selections, pending hours and institutional evidence", async () => {
  const { readPathway, materialize } = await import(modulePath);
  const { pathwayDocument } =
    await import("../../src/lib/lists/pathway-document.ts");
  const p = readPathway("FINANCE-BS"),
    v = p.variants.find((v) => v.id === "statistics");
  const terms = materialize(p, v.id, { "HISTORY 2003": "CIVICLL 2120" });
  const x = pathwayDocument(p, v, terms, "Test");
  assert.equal(x.reviewRequired, true);
  assert.equal(x.selection["HISTORY 2003"], "CIVICLL 2120");
  assert.equal(x.referenceVariant.pendingHours, 4);
  assert.equal(
    x.loadHours,
    terms.reduce((n, t) => n + t.load, 0),
  );
  assert.equal(x.manualTransferReview.choices[0].hostHours, 4);
  assert.ok(x.courseEvidence["CIVICLL 2120"].metrics);
  assert.ok(x.transferLookup.guides["STAT 1430.01"].length >= 4);
  assert.equal(x.referenceVariant.transfer.status, "pending");
});
test("external study prioritizes documented fully remote sections without converting another term into an offer", async () => {
  const { transferOptions: options, transferGuide: guide } =
    await import("../../src/lib/lists/pathway-transfer.ts");
  const { readPathway, materialize, toPlanShare } = await import(modulePath);
  const data = readPathway("FINANCE-BS");
  const {
    pathwaySource: { transfers },
  } = await import(modulePath);
  const transferGuide = (code) => guide(transfers, code);
  const transferOptions = (code, term) => options(transfers, code, term);
  assert.equal(transferGuide("ACCTMIS 2200").length, 6);
  assert.ok(
    transferGuide("MATH 1151").some(
      (g) => g.school === "CSU" && g.course === "MTH 181 + 182",
    ),
  );
  assert.equal(
    transferGuide("ECON 2001.01").some((g) => g.school === "Sinclair"),
    false,
  );
  assert.ok(
    transferGuide("ENGLISH 1110.01").some(
      (g) => g.school === "Tri-C" && g.target === "ENGLISH 1110",
    ),
  );
  assert.equal(transferOptions("ACCTMIS 2200", "1274")[0].hostHours, 4);
  assert.deepEqual(transferGuide("__proto__"), []);
  const stats = materialize(data, "statistics")
    .find((t) => t.key === "1274")
    .items.find((i) => i.transfer);
  assert.equal(stats.observed, "1272");
  assert.equal(stats.credits, 4);
  assert.equal(transferOptions(stats.code, "1274")[0].course, "MATH 2130");
  assert.ok(
    data.variants
      .find((x) => x.id === "financial")
      .transfer.successors.includes("ACCTMIS 2300"),
  );
  assert.ok(
    data.variants
      .find((x) => x.id === "macro")
      .transfer.successors.includes("BUSOBA 2321"),
  );
  assert.ok(
    readPathway("CSENG-BS").variants[0].degree.some(
      (d) => d.key === "embedded",
    ),
  );
  assert.ok(
    readPathway("HISTORY-BA").variants[0].degree.some((d) => d.key === "BA"),
  );
  const targets = transferOptions("ACCTMIS 2300", "1274");
  assert.equal(targets[0].mode, "online");
  assert.equal(targets[0].sameTerm, true);
  assert.equal(targets.find((x) => x.school === "Tri-C").mode, "draft");
  assert.equal(targets.find((x) => x.school === "CSU").section, "1481");
  assert.equal(targets.find((x) => x.school === "CSCC").mode, "campus");
  assert.ok(transferOptions("BUSML 3250", "1284").every((t) => !t.sameTerm));
  assert.deepEqual(transferOptions("MATH 2568", "1274"), []);
  const draft = toPlanShare(materialize(data, "transfer"), "Finance");
  assert.equal(
    draft.semesters
      .flatMap((s) => s.courses)
      .some((c) => c.subject === "ACCTMIS" && c.number === "2300"),
    false,
  );
  assert.deepEqual(
    draft.semesters.find((s) => s.term === "Summer2027").placeholders,
    [{ title: "Transfer review · ACCTMIS 2300", credits: null }],
  );
});
