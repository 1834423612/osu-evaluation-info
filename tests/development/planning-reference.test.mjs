import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  readFile,
  rm,
  writeFile,
  readdir,
  stat,
  truncate,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cluster } from "../../scripts/dev-db/cluster.mjs";
import { Client } from "pg";
import { sandboxEnvironment } from "../../scripts/dev-db/environment.mjs";
import {
  startSandbox,
  modeRoot,
  launcherRoots,
  launcherReference,
} from "../../scripts/dev-db/start.mjs";

import { Pool } from "pg";
import { readReference } from "../../src/lib/planning/reference-http.ts";
import { referenceReader } from "../../src/lib/planning/reference-database.ts";
import { educationReader } from "../../src/lib/planning/education-database.ts";
import { extendWorkload } from "../../src/lib/planning/reference-workload.ts";
import { sequenceHints } from "../../src/lib/planning/public-samples.ts";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { recommendCourses } from "../../src/lib/planning/recommendation.ts";
import { openRequirements } from "../../src/lib/catalog/recommendation-plan.ts";
import { loadStudyCatalog } from "../../src/lib/planning/study-catalog.ts";
import {
  initialStudy,
  studyRequest,
} from "../../src/lib/planning/study-settings.ts";
import { scenarioPlan } from "../../src/lib/planning/scenarios.ts";
import { campusFeasibility } from "../../src/lib/planning/campus-feasibility.ts";
import { syntheticEdition } from "../../src/lib/planning/reference-samples.ts";

test("DEV modes have separate data directories while an existing generation stays reachable", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "waho-mode-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const synthetic = "0123456789abcdef",
    archive = "123456789abcdef0";
  assert.deepEqual(launcherRoots(root), [
    root,
    join(root, "synthetic"),
    join(root, "reference"),
  ]);
  assert.equal(modeRoot(root, synthetic, false), join(root, "synthetic"));
  assert.equal(modeRoot(root, archive, true), join(root, "reference"));
  await writeFile(join(root, "ready-" + synthetic), "waho_abcdef012345");
  assert.equal(modeRoot(root, synthetic, false), root);
  assert.equal(modeRoot(root, archive, true), join(root, "reference"));
  assert.throws(() => modeRoot(root, "../unexpected", false), /generation/);
});

test("a UI flag cannot opt into demo completeness checks", async () => {
  const parent = process.env;
  try {
    const env = sandboxEnvironment({
      port: 50010,
      password: "a".repeat(64),
      secret: "b".repeat(64),
      name: "waho_0123456789ab",
    });
    for (const change of [
      { NODE_ENV: "production" },
      { NEXT_PUBLIC_WAHO_SANDBOX: "0" },
      { DATABASE_URL: "postgres://remote.invalid/live" },
    ]) {
      process.env = { ...env, ...change };
      assert.equal(
        await syntheticEdition({
          query() {
            assert.fail("unexpected query");
          },
        }),
        false,
      );
    }
    process.env = env;
    assert.equal(
      await syntheticEdition({
        async query() {
          return { rowCount: 0 };
        },
      }),
      false,
    );
  } finally {
    process.env = parent;
  }
});

async function inspectMansfield(workspace, tree, request, archive) {
  const plan = scenarioPlan(workspace, "mansfield");
  const form = initialStudy(plan, new Date("2026-12-15T12:00:00Z"));
  assert.deepEqual(
    [form.entry, form.start, form.graduation, form.campus],
    ["1268", "1272", "1302", "MNS"],
  );
  assert.equal(plan.programs.length, 1);
  assert.equal(plan.programs[0].reference.programId, tree.program.id);
  assert.deepEqual(
    plan.semesters.map((s) => s.term),
    ["Autumn2026", "Spring2027"],
  );
  assert.equal(plan.semesters[0].reportedCredits, 16);
  assert.equal(plan.semesters[1].reportedCredits, null);
  const { catalog, catalogs } = await loadStudyCatalog(
    tree,
    form.campus,
    ["COL"],
    new AbortController().signal,
    request,
  );
  const at = (term, code, source = catalog) =>
    source.offerings.find((c) => c.term === term && c.code === code);
  assert.deepEqual(catalog.terms, ["1268", "1272"]);
  assert.equal(at("1268", "CIVICLL 2120"), undefined);
  assert.equal(at("1272", "ACCTMIS 2200"), undefined);
  assert.equal(at("1268", "BUSOBA 2320"), undefined);
  assert.equal(at("1272", "BUSOBA 2320").credits, 3);
  assert.equal(at("1268", "EXP 1100.02").credits, 1);
  assert.equal(at("1272", "EXP 1100.02"), undefined);
  assert.equal(at("1272", "GENED 4001"), undefined);
  assert.deepEqual(at("1272", "GENED 4001", catalogs[0]).tags, ["S2"]);
  assert.deepEqual(at("1272", "CIVICLL 2120").tags, ["CIV", "F4"]);
  assert.deepEqual(at("1268", "GENED 1201").tags, ["S1"]);
  assert.deepEqual(at("1272", "KNHES 2995").tags, ["H2", "T3"]);
  if (archive) {
    const survey = at("1268", "EXP 1100.01");
    assert.equal(survey.offering, "3");
    assert.equal(survey.courseId, "160576");
    assert.ok(survey.rules.some((r) => /permission/i.test(r.text)));
  }
  for (const [i, semester] of plan.semesters.entries()) {
    const term = i ? "1272" : "1268";
    assert.equal(semester.campus, "MNS");
    for (const course of semester.courses) {
      const match = at(term, course.subject + " " + course.number);
      assert.ok(match?.verifiedRules);
      assert.equal(course.credits, match.credits);
      assert.equal(course.title, match.title);
      assert.equal(course.status, i ? "planned" : "completed");
    }
  }
  const study = studyRequest(
    tree,
    { ...form, move: "1278" },
    {
      pace: {},
      interests: [],
      sensitive: [],
      heavyLimit: 3,
    },
    16,
  );
  assert.ok(study.options.degree);
  const input = { plan, tree, catalog, catalogs, options: study.options };
  const preview = solveReference(input);
  assert.ok(!preview.blockedByExisting);
  const row = (key) => preview.degree.find((r) => r.key === key);
  assert.equal(row("survey").state, "completed");
  assert.deepEqual(row("survey").codes, ["EXP 1100.01"]);
  assert.equal(row("S1").state, "completed");
  assert.deepEqual(row("CIV").codes, ["CIVICLL 2120"]);
  assert.ok(["planned", "suggested"].includes(row("CIV").state));
  assert.equal(row("CIV").conditional, true);
  assert.equal(row("F4").state, row("CIV").state);
  assert.equal(
    preview.picks.some((p) => p.code === "BUSADM 1100"),
    false,
  );
  const review = campusFeasibility(input, preview);
  assert.deepEqual(
    review.phases.map((p) => p.home),
    ["MNS", "COL"],
  );
  assert.ok(
    review.selected.some(
      (r) =>
        r.code === "CIVICLL 2120" &&
        r.state === "published" &&
        r.campus === "MNS",
    ),
  );
  assert.ok(
    review.requirements.some(
      (r) => r.stay.state === "elsewhere" && r.current.state === "forecast",
    ),
  );
  assert.ok(
    preview.picks.some(
      (p) => p.term === "1272" && p.campus === "MNS" && p.credits !== null,
    ),
  );
  assert.ok(
    preview.picks.some(
      (p) => p.term >= "1278" && p.campus === "COL" && p.credits === null,
    ),
  );
}

async function inspectPlanning(env, archive) {
  const original = process.env;
  process.env = { ...env };
  const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
  try {
    assert.equal(await syntheticEdition(pool), !archive);
    const reader = referenceReader(pool),
      education = educationReader(pool);
    const request = (url) =>
      readReference(new Request("http://localhost" + url), () => reader);
    const get = async (query) => {
      const response = await request("/api/planning/reference?view=" + query);
      assert.equal(response.status, 200, query);
      return response.json();
    };
    const { programs } = await get("index");
    const { samples } = await get("examples");
    assert.equal(programs.length, archive ? 784 : 2);
    assert.equal(samples.length, archive ? 733 : 2);
    const crossCampus = archive
      ? "&program=1348&version=35255"
      : "&program=990001&version=991001";
    const releases = new Set();
    for (const campus of ["COL", "LMA", "MNS", "MRN", "NWK", "WST"]) {
      const catalog = await get("catalog" + crossCampus + "&campus=" + campus);
      assert.equal(catalog.campus, campus);
      assert.ok(catalog.publication);
      releases.add(catalog.publication);
      assert.ok(catalog.offerings.every((o) => o.campus === campus));
      const has = (term, code) =>
        catalog.offerings.some((o) => o.code === code && o.term === term);
      assert.ok(has("1272", "MATH 1151"), campus);
      assert.equal(has("1268", "MATH 1151"), campus !== "WST", campus);
      if (archive) assert.ok(has("1268", "PSYCH 1100"), campus);
    }
    assert.equal(releases.size, 1);
    const index = await education.index();
    assert.equal(index.categories.length, archive ? 23 : 6);
    assert.deepEqual(index.terms, ["1272", "1268"]);
    const math = await education.courses({
      scope: "UG",
      term: "1272",
      category: "F2",
      campus: "COL",
    });
    assert.ok(
      math.rows.some((r) => r.code === "MATH 1151" && r.state === "published"),
    );
    const { rows } = await pool.query(
      "SELECT split_part(account_id,'-',2) AS name,plan FROM osu_identity_dev.planning_backup ORDER BY name",
    );
    assert.deepEqual(
      rows.map((r) => r.name),
      ["alex", "jordan", "sam"],
    );
    for (const { plan } of rows) {
      assert.deepEqual(
        plan.schedule.calendars.map((c) => c.kind),
        ["simulation", "personal", "combined"],
      );
      assert.ok(
        plan.schedule.calendars[1].events.some(
          (e) => e.description && e.reminders?.length,
        ),
      );
      assert.ok(plan.scenarios.some((s) => s.id === "lighter"));
    }
    const saved = await pool.query(
      "SELECT item->>'kind' kind,count(*)::int n FROM osu_identity_dev.sync_item GROUP BY 1",
    );
    for (const kind of [
      "course",
      "section",
      "collection",
      "instructor",
      "syllabus",
    ])
      assert.ok(saved.rows.some((r) => r.kind === kind && r.n >= 3));
    const plan = rows[1].plan;
    const { id, reference: ref } = plan.programs[0];
    assert.equal(ref.programId, archive ? 918 : 990001);
    assert.ok(openRequirements(plan, id).length > 0);
    const params = "&program=" + ref.programId + "&version=" + ref.versionId;
    const tree = await get("tree" + params);
    await inspectMansfield(plan, tree, request, archive);
    const previous = tree.program.versions.find((v) => v.id !== ref.versionId);
    const older = await get(
      "tree&program=" + ref.programId + "&version=" + previous.id,
    );
    if (archive) assert.equal(older.version.state, "metadata_only");
    else {
      assert.ok(older.nodes.length && older.nodes.length !== tree.nodes.length);
      assert.match(tree.program.code, /^DEV-/);
      const example = samples.find((s) => s.programIds.includes(ref.programId));
      const sample = await get(
        "sample&example=" + example.id + "&program=" + ref.programId,
      );
      assert.equal(sample.periods.length, 8);
      assert.ok(sequenceHints(sample, tree).size >= 8);
    }
    const catalog = await extendWorkload(
      await get("catalog" + params + "&campus=COL"),
      "UGRD",
      plan,
      new AbortController().signal,
      request,
    );
    assert.ok(
      catalog.offerings.some(
        (o) =>
          o.code === "MATH 1151" &&
          o.term === "1272" &&
          o.credits === 5 &&
          o.verifiedRules &&
          o.rules.length,
      ),
    );
    const rec = recommendCourses(plan, {
      programId: id,
      currentTerm: "Autumn2026",
      targetTerm: "Spring2027",
      source: { tree, catalog },
      sampleYear: 2,
      maxCredits: 15,
      quantitativeSubjects: ["MATH"],
      maxQuantitative: 1,
    });
    assert.ok(rec.bundle.length);
    assert.equal(rec.blockedByExisting, false);
    assert.equal(rec.existingCredits, archive ? 3 : 5);
    assert.deepEqual(rec.locked, [archive ? "ECON 2002.01" : "MATH 1151"]);
    if (archive) {
      assert.ok(
        rec.bundle.some(
          (c) => c.key === "CSE 2123" && c.eligibility === "eligible",
        ),
      );
      assert.ok(
        rec.bundle.some(
          (c) => c.key === "STAT 1430.01" && c.eligibility === "conditional",
        ),
      );
    }
    const options = {
      count: 8,
      start: "1272",
      summer: false,
      forecast: false,
      limit: 15,
      heavyLimit: 1,
      sensitive: ["MATH"],
    };
    const input = { plan, tree, catalog, options };
    const preview = solveReference(input);
    assert.ok(preview.picks.length && !preview.blockedByExisting);
    let next = 0;
    applyReferenceSchedule(input, preview, () => "demo-" + ++next, {
      acknowledge: true,
    });
    const forecast = solveReference({
      ...input,
      options: { ...options, forecast: true },
    });
    assert.ok(forecast.picks.some((p) => p.credits === null));
    assert.equal(forecast.gaps.length, 0);
    if (!archive) {
      process.env = { ...env, NODE_ENV: "production" };
      await assert.rejects(
        referenceReader(pool).index(),
        /incomplete_reference/,
      );
      await assert.rejects(
        referenceReader(pool).examples(),
        /incomplete_samples/,
      );
      await assert.rejects(educationReader(pool).index(), /unknown_edition/);
    }
  } finally {
    process.env = original;
    await pool.end();
  }
}

const schema = "osu_planning_reference_20261212";
const dump = process.env.WAHO_PLANNING_REFERENCE_DUMP;
const isolatedRoot = async (t) => {
  const root = await mkdtemp(join(tmpdir(), "waho-reference-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
};
test(
  "Mansfield, the campus change and degree checklist use the synthetic publication",
  {
    skip: process.env.DEV_MATRIX_TEST !== "1" || !!dump,
  },
  async (t) => {
    const root = await isolatedRoot(t);
    const sandbox = await startSandbox({ root, referenceDump: "" });
    try {
      await inspectPlanning(sandbox.env, false);
    } finally {
      await sandbox.stop();
    }
  },
);
test("the launcher remembers an explicitly chosen reference only after the sandbox succeeds", async (t) => {
  const root = await isolatedRoot(t);
  assert.equal(launcherReference(root, {}), "");
  await assert.rejects(
    startSandbox({ root, referenceDump: "invalid", rememberReference: true }),
    /WAHO_PLANNING_REFERENCE_DUMP/,
  );
  assert.equal(launcherReference(root, {}), "");
  assert.equal(
    launcherReference(root, { WAHO_PLANNING_REFERENCE_DUMP: "temporary" }),
    "temporary",
  );
});
test("sandbox publication secrets are local to a generation and deployment overrides stay empty", () => {
  const credentials = {
    port: 50011,
    password: "b".repeat(64),
    secret: "c".repeat(64),
    name: "waho_012345abcdef",
  };
  const blocked = [
    "PUBLICATION_REQUIRE_IP",
    "USER_DATA_TRUSTED_PROXY_HEADER",
    "VERCEL",
    "VERCEL_ENV",
    "VERCEL_URL",
    "WAHO_PLANNING_REFERENCE_DUMP",
    "PGHOSTADDR",
    "PGSERVICE",
    "PGOPTIONS",
  ];
  const env = sandboxEnvironment(credentials, {
    ...Object.fromEntries(blocked.map((key) => [key, "deployed"])),
    PUBLICATION_AUDIT_SECRET: "remote",
  });
  for (const key of blocked) assert.equal(env[key], "", key);
  assert.equal(env.PGHOST, "127.0.0.1");
  assert.equal(env.PGDATABASE, credentials.name);
  assert.equal(
    env.PUBLICATION_AUDIT_SECRET,
    createHmac("sha256", credentials.secret)
      .update("waho_012345abcdef:publication")
      .digest("hex"),
  );
  assert.notEqual(env.PUBLICATION_AUDIT_SECRET, env.USER_DATA_SECRET);
});
test("invalid reference inputs fail before PostgreSQL creates a local cluster", async (t) => {
  const root = await isolatedRoot(t);
  const invalid = join(root, "wrong.dump");
  await writeFile(invalid, "untrusted bytes");
  await truncate(invalid, 42201577);
  for (const path of ["relative.dump", invalid, root]) {
    await assert.rejects(
      startSandbox({ root, referenceDump: path }),
      /WAHO_PLANNING_REFERENCE_DUMP/,
    );
    assert.deepEqual(await readdir(root), ["wrong.dump"]);
  }
});
test(
  "opt-in dump stays isolated, repairs a damaged edition, and stays out of dev planning backups",
  { skip: !dump },
  async (t) => {
    const root = await isolatedRoot(t);
    async function launch(referenceDump, inspect) {
      const sandbox = await startSandbox({
        root,
        referenceDump,
        rememberReference: true,
      });
      assert.equal(launcherReference(root, {}), referenceDump ?? "");
      assert.equal(
        launcherReference(root, { WAHO_PLANNING_REFERENCE_DUMP: "" }),
        "",
      );
      assert.equal(
        (await stat(join(root, "reference-default.json"))).mode & 0o777,
        0o600,
      );
      assert.equal(sandbox.env.WAHO_PLANNING_REFERENCE_DUMP, "");
      const db = new Client({ connectionString: sandbox.env.DATABASE_URL });
      try {
        await db.connect();
        const {
          rows: [info],
        } = await db.query(
          "SELECT current_database() db, current_setting('unix_socket_directories') sockets, to_regnamespace($1) IS NOT NULL present",
          [schema],
        );
        return await inspect(db, info, sandbox.env);
      } finally {
        await db.end();
        await sandbox.stop();
      }
    }
    const synthetic = await launch("", async (db, info, env) => {
      assert.equal(info.present, true);
      assert.equal(
        (await db.query("SELECT id FROM " + schema + ".edition")).rows[0].id,
        "waho-dev-synthetic",
      );
      await inspectPlanning(env, false);
      assert.equal(info.sockets, "");
      return info.db;
    });
    const reference = await launch(dump, async (db, info, env) => {
      assert.notEqual(info.db, synthetic);
      assert.equal(info.present, true);
      assert.match(info.sockets, /^\//);
      assert.equal(env.WAHO_PLANNING_REFERENCE_DUMP, "");
      await inspectPlanning(env, true);
      const backup = join(root, "planning.dump");
      execFileSync(
        process.execPath,
        ["scripts/planning/database.mjs", "backup", backup, "--apply"],
        { env },
      );
      const toc = execFileSync("pg_restore", ["--list", backup], {
        encoding: "utf8",
      });
      assert.match(toc, /osu_planning_dev/);
      assert.ok(!toc.includes(schema));
      await db.query("CREATE TABLE public.local_note AS SELECT 42 AS n");
      await db.query("UPDATE " + schema + ".edition SET directory_published=1");
      await db.query(
        "CREATE VIEW public.local_dependency AS SELECT id FROM " +
          schema +
          ".edition",
      );
      return info.db;
    });
    // The test's dependent view makes a partial cleanup fail. A single
    // transaction must roll back the earlier drops and retain the ready generation.
    await assert.rejects(
      launch(dump, () => assert.fail("corrupt edition reused")),
      /Planning reference restore failed/,
    );
    const pg = await cluster(root);
    try {
      const { db } = await pg.database(reference);
      try {
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM " + schema + ".rule_course",
            )
          ).rows[0].n,
          98580,
        );
        assert.equal(
          (await db.query("SELECT id FROM public.local_dependency")).rows[0].id,
          "osu-ref-20261212",
        );
        await db.query("DROP VIEW public.local_dependency");
      } finally {
        await db.end();
      }
    } finally {
      await pg.stop();
    }
    await launch(dump, async (db, info) => {
      assert.equal(info.db, reference);
      assert.equal(
        (await db.query("SELECT n FROM public.local_note")).rows[0].n,
        42,
      );
      const result = await db.query(
        "SELECT id,directory_total,directory_published FROM " +
          schema +
          ".edition",
      );
      assert.deepEqual(result.rows, [
        {
          id: "osu-ref-20261212",
          directory_total: 784,
          directory_published: 2111,
        },
      ]);
    });
    // A misplaced ready file must not let an opt-in restore touch the default generation.
    const pointers = (await readdir(root)).filter((name) =>
      name.startsWith("ready-"),
    );
    let pointer;
    for (const file of pointers)
      if ((await readFile(join(root, file), "utf8")) === reference)
        pointer = join(root, file);
    assert.ok(pointer);
    await writeFile(pointer, synthetic);
    await assert.rejects(
      launch(dump, () => assert.fail("accepted wrong generation")),
      /generation mismatch/,
    );
    await launch("", async (_, info) => {
      assert.equal(info.db, synthetic);
      assert.equal(info.present, true);
    });
  },
);
