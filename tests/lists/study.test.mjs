import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  materialize,
  pathwayIndex,
  readPathway,
  toPlanShare,
} from "../../scripts/planning/pathway-fixture.mjs";
import { equivalentContent } from "../../src/lib/lists/equivalence.ts";
import { mergeContent } from "../../src/lib/lists/merge.ts";
import {
  listContentSchema,
  mutationSchema,
  studySchema,
} from "../../src/lib/lists/model.ts";
import {
  compareSchedules,
  entryOf,
  mapSwaps,
  projectPathway,
} from "../../src/lib/lists/pathway-comparison.ts";
import {
  browseLists,
  mutateList,
  readList,
} from "../../src/lib/lists/store.ts";
import {
  authorPathway,
  studyCodes,
  studyFrom,
} from "../../src/lib/lists/study.ts";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";

function evidence({ meta, catalog, transfers }) {
  return { meta, catalog, transfers };
}

function content(study) {
  return listContentSchema.parse({
    title: study.program + " plan",
    major: study.program,
    description: "",
    career: "Undergraduate",
    year: "",
    term: "",
    session: "",
    groups: [],
    cover: {
      kind: "icon",
      icon: "lucide:folder",
      color: "#ffffff",
      background: "#334455",
    },
    study,
  });
}

test("published plans survive authoring, JSONB snapshots and all course substitutions", async (t) => {
  const previous = process.env.USER_DATA_SCHEMA;
  process.env.USER_DATA_SCHEMA = "study_list_test";
  const db = new PGlite();
  t.after(async () => {
    if (previous === undefined) delete process.env.USER_DATA_SCHEMA;
    else process.env.USER_DATA_SCHEMA = previous;
    await db.close();
  });
  await db.exec("CREATE SCHEMA study_list_test");
  for (const migration of [
    "20261211_lists",
    "20261213_list_history",
    "20261213_list_trash",
  ]) {
    await db.exec(
      domainSQL(readFileSync("db/migrations/" + migration + ".sql", "utf8")),
    );
  }
  let variants = 0,
    transfers = 0,
    swaps = 0;
  assert.equal(pathwayIndex.length, 30);
  for (const { code } of pathwayIndex) {
    const original = readPathway(code);
    const input = content(studyFrom(original, "en"));
    const action = mutationSchema.parse({
      action: "create",
      content: input,
      visibility: "public",
      author: "Planner",
    });
    const { id } = await db.transaction((tx) =>
      mutateList(tx, "owner", action, async () => {}),
    );
    const saved = await readList(db, null, id);
    assert.deepEqual(saved.content, input, code);
    assert.ok(equivalentContent(input, saved.content), code);
    const { study, title } = saved.content;
    assert.equal(saved.itemCount, study.versions[0].courses.length, code);
    assert.deepEqual(
      studyCodes(study).sort(),
      Object.keys(original.catalog).sort(),
      code,
    );
    const restored = authorPathway(title, study, evidence(original), original);
    assert.equal(restored.authorPlan, true);
    assert.deepEqual(restored.sources, original.sources, code);
    assert.equal(restored.assumptions, original.assumptions, code);
    assert.equal(restored.versionLabel, original.versionLabel, code);
    assert.equal(restored.variants.length, original.variants.length, code);
    for (const [i, expected] of original.variants.entries()) {
      variants++;
      const actual = restored.variants[i];
      const label = code + " " + expected.id;
      assert.equal(actual.title, expected.title, label);
      assert.deepEqual(actual.requirements, expected.requirements, label);
      assert.deepEqual(actual.checks, expected.checks, label);
      assert.deepEqual(actual.gaps, expected.gaps, label);
      assert.equal(actual.reservedHours, expected.reservedHours, label);
      assert.equal(actual.pendingHours, expected.pendingHours, label);
      assert.equal(
        actual.estimatedHours,
        expected.estimatedHours + expected.publishedHours,
        label,
      );
      assert.equal(actual.publishedHours, 0, label);
      assert.deepEqual(actual.transfer, expected.transfer, label);
      if (actual.transfer) transfers++;
      const terms = materialize(original, expected.id);
      assert.deepEqual(materialize(restored, actual.id), terms, label);
      for (const item of terms.flatMap((term) => term.items)) {
        for (const option of item.options) {
          swaps++;
          const selected = { [item.code]: option };
          assert.deepEqual(
            mapSwaps(restored, actual.id, [option]),
            selected,
            label,
          );
          assert.deepEqual(
            materialize(restored, actual.id, selected),
            materialize(original, expected.id, selected),
            label + " " + option,
          );
        }
      }
    }
  }
  assert.deepEqual(
    { variants, transfers, swaps },
    { variants: 189, transfers: 40, swaps: 1197 },
  );
  const { lists } = await browseLists(db, null, {
    scope: "public",
    q: "FINANCE-BS",
    offset: 0,
    kind: "recommendation",
  });
  const finance = lists.find((list) => list.major === "FINANCE-BS");
  assert.ok(finance.itemCount > 0);
  assert.equal("study" in finance, false);
});

const source = readPathway("FINANCE-BS");
function custom() {
  const study = studyFrom(source, "zh");
  study.versions = [
    study.versions.find((v) => v.transfer?.code === "STAT 1430.01"),
  ];
  return study;
}

test("author evidence stays tied to its published date and campus after moving an external course", () => {
  const study = studySchema.parse(custom());
  const data = authorPathway("My plan", study, evidence(source));
  assert.equal(data.track, source.trackZh);
  assert.equal(data.assumptions, source.assumptionsZh);
  const { id, transfer } = data.variants[0];
  assert.equal(transfer.referenceTerm, "1272");
  const shifted = projectPathway(data, "nwk", String(entryOf(data) + 1));
  assert.equal(shifted.target.campus, "NWK");
  assert.equal(shifted.meta.campus, "COL");
  const updated = shifted.variants[0].transfer;
  assert.equal(updated.term, String(Number(transfer.term) + 10));
  assert.equal(updated.fallback, String(Number(transfer.fallback) + 10));
  assert.equal(updated.referenceTerm, transfer.referenceTerm);
  assert.equal(updated.status, "pending");
  const terms = materialize(shifted, id);
  const target = terms
    .find((term) => term.key === updated.term)
    .items.find((row) => row.transfer);
  assert.equal(target.code, updated.target);
  assert.equal(
    target.observed,
    source.catalog[target.code].seasons["2"].observed,
  );
  assert.deepEqual(
    target.rules,
    source.catalog[target.code].seasons["2"].rules,
  );
  const share = toPlanShare(terms, "My plan", shifted.target.campus);
  assert.ok(share.semesters.every((term) => term.campus === "NWK"));
  assert.ok(
    share.semesters
      .flatMap((term) => term.placeholders)
      .some((row) => row.title.includes(updated.target)),
  );
  assert.ok(
    !share.semesters
      .flatMap((term) => term.courses)
      .some((row) => row.subject + " " + row.number === updated.target),
  );
});

test("the schema rejects unsafe sources, forged evidence and impossible study choices", () => {
  const input = custom();
  assert.ok(studySchema.safeParse(input).success);
  for (const link of [
    "javascript:alert(1)",
    "data:text/html,foo",
    "http://osu.edu",
    "https://user:pw@osu.edu",
    "https://127.0.0.1",
  ]) {
    assert.equal(
      studySchema.safeParse({ ...input, sources: [link] }).success,
      false,
      link,
    );
  }
  const version = input.versions[0];
  const a = version.courses[0];
  const alt = "TEST 9000";
  const invalid = [
    { period: "1263" },
    { hours: -1 },
    { observed: "1268" },
    { options: ["not a course"] },
    { options: [alt, alt] },
    { options: [version.courses[1].code] },
    { code: "@Practicum|2", hours: 3 },
    { code: "@Practicum|2", hours: 2, options: [alt] },
  ];
  for (const changes of invalid) {
    const study = structuredClone(input);
    Object.assign(study.versions[0].courses[0], changes);
    assert.equal(
      studySchema.safeParse(study).success,
      false,
      JSON.stringify(changes),
    );
  }
  const badVersions = [
    { courses: [...version.courses, a] },
    { transfer: { ...version.transfer, code: alt } },
    { transfer: { ...version.transfer, status: "approved" } },
    {
      courses: version.courses.map((c) =>
        c.code === version.transfer.code ? { ...c, options: [alt] } : c,
      ),
    },
  ];
  for (const changes of badVersions) {
    const study = { ...input, versions: [{ ...version, ...changes }] };
    assert.equal(studySchema.safeParse(study).success, false);
  }
});

test("a shared alternative fills only one slot, and a missing offering cannot invent official evidence", () => {
  const study = custom();
  const [a, b] = study.versions[0].courses;
  const code = "TEST 9000";
  a.options = [code];
  b.options = [code];
  b.hours = a.hours + 3;
  const plan = authorPathway(
    "My plan",
    studySchema.parse(study),
    evidence(source),
  );
  assert.equal(source.catalog[code], undefined);
  const id = plan.variants[0].id;
  const first = { [a.code]: code };
  assert.deepEqual(mapSwaps(plan, id, [code, code]), first);
  const terms = materialize(plan, id, first);
  const swapped = terms
    .flatMap((t) => t.items)
    .find((item) => item.code === code);
  assert.equal(swapped.observed, "");
  assert.equal(swapped.credits, a.hours);
  assert.equal(
    materialize(plan, id, { [b.code]: code })
      .flatMap((t) => t.items)
      .find((item) => item.code === code).credits,
    b.hours,
  );
  assert.deepEqual(swapped.rules, []);
  assert.deepEqual(swapped.tags, []);
  assert.deepEqual(
    compareSchedules(materialize(plan, id), terms).changes.map(
      (row) => row.original,
    ),
    [a.code],
  );
  assert.throws(
    () => materialize(plan, id, { ...first, [b.code]: code }),
    /Invalid alternative/,
  );
  assert.throws(
    () => materialize(plan, id, { [a.code]: "TEST 9999" }),
    /Invalid alternative/,
  );
  assert.throws(
    () => materialize(plan, id, { [code]: a.code }),
    /Unknown course/,
  );
});

test("reader comparison and merge distinguish study changes even when the regular groups are empty", () => {
  const base = content(custom());
  const local = structuredClone(base),
    incoming = structuredClone(base);
  incoming.study.versions[0].courses[0].hours++;
  assert.equal(equivalentContent(base, incoming), false);
  assert.deepEqual(mergeContent(base, local, incoming).content, incoming);
  local.study.sources = ["https://www.osu.edu/"];
  assert.equal(equivalentContent(base, local), false);
  const { changes } = mergeContent(base, local, incoming);
  assert.deepEqual(
    changes.map(({ key, conflict }) => [key, conflict]),
    [["study", true]],
  );
  assert.throws(() => mergeContent(base, local, incoming, {}), { status: 409 });
  assert.deepEqual(
    mergeContent(base, local, incoming, { study: "ours" }).content,
    local,
  );
  assert.deepEqual(
    mergeContent(base, local, incoming, { study: "theirs" }).content,
    incoming,
  );
  const regular = structuredClone(base);
  delete regular.study;
  assert.deepEqual(mergeContent(base, base, regular).content, regular);
});
