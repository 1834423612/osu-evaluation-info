// An isolated PostgreSQL 18 server. This script never reads an application database URL.
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import pg from "pg";
import { cluster } from "../../scripts/dev-db/cluster.mjs";
import { validHistoryPage } from "../../src/lib/planning/reference-http.ts";
import { referenceReader } from "../../src/lib/planning/reference-database.ts";
import { historyPageSize } from "../../src/lib/planning/reference-model.ts";

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const schema = "osu_planning_reference_20261212";
async function setup(db) {
  await db.query(await readFile("db/schemas/catalog.sql", "utf8"));
  const root = "db/migrations/catalog";
  for (const file of (await readdir(root))
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    await db.query(await readFile(join(root, file), "utf8"));
  }
  await db.query("CREATE SCHEMA " + schema);
  await db.query(
    "CREATE TABLE " +
      schema +
      ".course_definition(definition_id text PRIMARY KEY,code text,title text,description text,career text,status text)",
  );
  await db.query(
    "CREATE TABLE " +
      schema +
      ".course_offering(term_code text,campus_code text,course_id text,offering_number text,verification text,definition_id text,PRIMARY KEY(term_code,campus_code,course_id,offering_number))",
  );
}

async function snapshot(
  db,
  n,
  term,
  stamp,
  specs,
  { complete = true, broken = false, live = true } = {},
) {
  const items = specs.map(([course, number, status, opts = {}]) => ({
    course: String(course),
    number,
    status: Array.isArray(status) ? status : [status],
    campus: "COL",
    career: "Undergraduate",
    description: "Stable course",
    title: "Example " + number,
    active: "A",
    offering: "1",
    min: "3",
    max: "3",
    ...opts,
  }));
  const count = items.reduce((s, r) => s + r.status.length, 0);
  const params = [
    id(n),
    stamp,
    JSON.stringify([term]),
    count,
    JSON.stringify(items),
    term,
  ];
  await db.query(
    "INSERT INTO osu_catalog.sync_runs(id,status,terms,started_at,completed_at,expected_sections,fetched_hits,distinct_sections) VALUES($1,'complete',$3::jsonb,$2::timestamptz - interval '1 hour',$2,$4,$5,$6)",
    [
      ...params.slice(0, 4),
      complete ? count : count - 1,
      broken ? count + 1 : count,
    ],
  );
  await db.query(
    "INSERT INTO osu_catalog.sync_partitions (run_id,partition_key,query,complete,expected_sections,fetched_sections) VALUES($1,'all','{}',true,$2,$2)",
    [id(n), count],
  );
  await db.query(
    "INSERT INTO osu_catalog.snapshot_versions(run_id,published_at) VALUES($1,$2)",
    [id(n), live ? stamp : null],
  );
  const source =
    "WITH items AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(course text,number text,status jsonb,campus text,career text,description text,title text,active text,offering text,min text,max text)) ";
  const args = [params[4], term, id(n), stamp];
  await db.query(
    source +
      "INSERT INTO osu_catalog.course_snapshot_rows(term_code,course_id,offering_number,campus_code,subject,catalog_number,title,description,data,fetched_at,last_seen_run) SELECT $2,course,offering,campus,'TEST',number,title,description,jsonb_build_object('academicCareer',career,'effectiveStatus',active,'description',description,'minUnits',min,'maxUnits',max),$4,$3 FROM items",
    args,
  );
  await db.query(
    source +
      `INSERT INTO osu_catalog.section_snapshot_rows(term_code,class_number,course_id,offering_number,campus_code,subject,catalog_number,data,fetched_at,last_seen_run)
       SELECT $2,row_number() OVER()::text,course,offering,campus,'TEST',number,
         jsonb_build_object('student','PRIVATE_HISTORY_SENTINEL') ||
         CASE WHEN jsonb_typeof(s.state)='object' THEN s.state
              ELSE jsonb_build_object('enrollmentStatus',s.state) END,$4,$3
       FROM items CROSS JOIN LATERAL jsonb_array_elements(status) s(state)`,
    args,
  );
  await db.query(
    source +
      "INSERT INTO " +
      schema +
      ".course_definition SELECT $2::text||course||campus||offering,'TEST '||number,title,description,career,active FROM items ON CONFLICT DO NOTHING",
    args.slice(0, 2),
  );
  await db.query(
    source +
      "INSERT INTO " +
      schema +
      ".course_offering SELECT $2,campus,course,offering,'exact_match',$2::text||course||campus||offering FROM items ON CONFLICT DO NOTHING",
    args.slice(0, 2),
  );
}

test(
  "history uses whole accepted terms across hot, packed, restored, interrupted and concurrent snapshots",
  { timeout: 90000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "waho-history-"));
    let local, primary, pool;
    t.after(async () => {
      await pool?.end();
      await primary?.db.end();
      await local?.stop();
      await rm(root, { recursive: true, force: true });
    });
    local = await cluster(root, { reference: true });
    primary = await local.database();
    pool = new pg.Pool({ connectionString: primary.env.DATABASE_URL, max: 3 });
    const db = primary.db;
    const version = (await db.query("show server_version_num")).rows[0]
      .server_version_num;
    assert.match(version, /^18\d{4}$/);
    t.diagnostic("PostgreSQL " + version);
    await setup(db);
    await db.query("CREATE ROLE history_fixture_reader NOLOGIN");
    await db.query(
      "GRANT USAGE ON SCHEMA osu_catalog," +
        schema +
        " TO history_fixture_reader",
    );
    await db.query(
      "GRANT SELECT ON osu_catalog.sync_runs,osu_catalog.sync_partitions,osu_catalog.snapshot_versions,osu_catalog.term_archives,osu_catalog.course_snapshots,osu_catalog.section_snapshots," +
        schema +
        ".course_definition," +
        schema +
        ".course_offering TO history_fixture_reader",
    );
    const restricted = {
      async connect() {
        const connection = await pool.connect();
        await connection.query("SET ROLE history_fixture_reader");
        return connection;
      },
    };
    const base = [
      [1, "1101.01H", ["Full", "Waitlist", "Open"]],
      [2, "1102", "Cancelled"],
      [3, "1103", []],
      [4, "1104", "Unspecified"],
      [5, "1105", "Open", { max: "4" }],
      [6, "1106", "Closed"],
      [7, "1107", "Open"],
      [8, "1108", "Open", { campus: "MNS" }],
      [9, "1109", "Open", { career: "Graduate" }],
      [10, "1110", "Open"],
      [11, "1110", "Open"],
      [12, "1111", "Open"],
      [13, "1112", "Open"],
      [14, "1113", "Open"],
      [15, "1114", ["Cancelled", "Full"]],
      [16, "1115", "Open", { active: "I" }],
      [17, "1116", "Open"],
      [18, "1117", "Open"],
      [19, "1118", "Open"],
      [20, "1120", "Open"],
      [21, "1121", "Open"],
      [22, "1122", "Closed"],
      [23, "1123", "Open"],
      [24, "1124", "Open"],
      [25, "1125", {}, { campus: "MRN" }],
      [26, "1126", {}],
      [27, "1127", { status: "A", career: "GRAD" }],
      [28, "1128", { status: "C", career: "GRAD" }],
      [29, "1129", { status: "A", enrollmentStatus: "Inactive" }],
      [30, "1130", { status: "A", career: "UGRD" }],
      [31, "1131", { status: "A", academicCareer: "Graduate" }],
      [
        32,
        "1132",
        [
          { status: "A", career: "GRAD" },
          { status: "C", career: "UGRD" },
        ],
      ],
    ];
    await snapshot(db, 1, "1248", "2024-09-01T00:00:00Z", base);
    await snapshot(db, 2, "1248", "2024-09-02T00:00:00Z", [
      [1, "1101.01H", "Cancelled"],
    ]);
    const prior = structuredClone(base);
    prior[0][2] = ["Closed", "Full"];
    prior[6][3] = { description: "Different former course" };
    prior[11][3] = { offering: "2" };
    prior[12][1] = "1199";
    prior[13][3] = { title: "Earlier title" };
    prior[16][0] = 1717;
    prior[17][3] = { description: "" };
    prior[18][3] = { min: "1", max: "1" };
    // Timetable snapshots store section activity separately from live seats.
    prior[19][2] = { status: "Active" };
    prior[20][2] = { classStatus: "Active" };
    prior[21][2] = { status: "Cancelled", enrollmentStatus: "Closed" };
    prior[22][2] = { status: "Inactive", enrollmentStatus: "Open" };
    prior[23][2] = { status: "Active", classStatus: "Cancelled" };
    await snapshot(db, 3, "1248", "2024-09-02T00:00:00Z", prior);
    await snapshot(db, 4, "1252", "2025-01-10T00:00:00Z", base, {
      complete: false,
    });
    await snapshot(db, 5, "1254", "2025-05-11T00:00:00Z", base, {
      broken: true,
    });
    await snapshot(db, 6, "1258", "2025-10-11T00:00:00Z", base, {
      live: false,
    });
    await snapshot(db, 7, "1268", "2026-10-11T00:00:00.000279Z", base);
    await snapshot(db, 20, "1262", "2026-01-01T00:00:00Z", base);
    await db.query(
      "UPDATE osu_catalog.sync_partitions SET complete=false WHERE run_id=$1",
      [id(20)],
    );
    await snapshot(db, 21, "1244", "2024-05-01T00:00:00Z", base);
    await db.query(
      "UPDATE osu_catalog.sync_runs SET status='failed' WHERE id=$1",
      [id(21)],
    );
    await db.query(
      "UPDATE " +
        schema +
        ".course_offering SET verification='unverified' WHERE term_code='1248' AND course_id='6'",
    );
    // A historic exact_match is not proof that a reused course ID still
    // denotes the same course in the current catalog.
    await db.query(
      "UPDATE " +
        schema +
        ".course_definition SET description='Different former course' WHERE definition_id='12487COL1'",
    );
    const reader = referenceReader(restricted);
    const first = await reader.history("COL", "UGRD", 0);
    assert.ok(validHistoryPage(first, "COL", "UGRD", 0));
    assert.equal(first.publication, id(7));
    assert.equal(first.asOf, "2026-10-11T00:00:00.000Z");
    assert.equal(first.terms.length, 9);
    assert.deepEqual(
      first.terms.filter((r) => r.complete).map((r) => r.term),
      ["1248", "1268"],
    );
    assert.equal(first.terms.find((r) => r.term === "1258").publishedAt, null);
    assert.ok(!JSON.stringify(first).includes("PRIVATE_HISTORY_SENTINEL"));
    const entries = first.entries.filter((x) => x.term === "1248");
    const state = (n) => entries.find((x) => x.courseId === String(n))?.state;
    assert.equal(entries.filter((x) => x.courseId === "1").length, 1);
    assert.deepEqual(
      entries.find((x) => x.courseId === "1"),
      {
        code: "TEST 1101.01H",
        courseId: "1",
        offering: "1",
        title: "Example 1101.01H",
        term: "1248",
        state: "offered",
        credits: 3,
      },
    );
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(state), [
      "offered",
      "absent",
      "unknown",
      "unknown",
      "unknown",
      "ambiguous",
      "ambiguous",
    ]);
    assert.deepEqual([8, 9, 10, 11, 12, 13].map(state), [
      undefined,
      undefined,
      "ambiguous",
      "ambiguous",
      "ambiguous",
      "ambiguous",
    ]);
    assert.equal(state(14), "ambiguous");
    assert.equal(state(15), "offered");
    assert.equal(state(16), "unknown");
    assert.equal(state(1717), "ambiguous");
    assert.equal(state(18), "ambiguous");
    assert.equal(state(19), "ambiguous");
    assert.deepEqual([20, 21, 22, 23, 24].map(state), [
      "offered",
      "offered",
      "absent",
      "unknown",
      "absent",
    ]);
    // A missing section status on one course stays unknown. If the whole
    // campus term lacks the field, the source cannot veto the catalog.
    assert.equal(state(26), "unknown");
    assert.deepEqual([27, 28, 29, 30, 31, 32].map(state), [
      "unknown",
      "unknown",
      "unknown",
      "offered",
      "unknown",
      "absent",
    ]);
    const missing = await reader.history("MRN", "UGRD", 0);
    assert.ok(missing.terms.every((r) => !r.complete));
    assert.deepEqual(missing.entries, []);
    const northern = await reader.history("MNS", "UGRD", 0);
    const grad = await reader.history("COL", "GRAD", 0);
    assert.equal(northern.version, first.version);
    assert.equal(grad.version, first.version);
    assert.deepEqual(
      northern.entries.map((x) => x.courseId),
      ["8", "8"],
    );
    assert.deepEqual(
      grad.entries.map((x) => x.courseId),
      ["9", "9"],
    );
    const none = await reader.history("WST", "UGRD", 0);
    assert.ok(none.terms.every((r) => !r.complete));
    assert.deepEqual(none.entries, []);
    await assert.rejects(reader.history("COL", "UGRD", 1), /not_found/);
    for (const kind of ["course", "section"]) {
      await db.query(
        "UPDATE osu_catalog." +
          kind +
          "_snapshot_rows SET payload_id=osu_catalog.intern_snapshot_payload(data),data=NULL WHERE last_seen_run=$1",
        [id(3)],
      );
      const n = await db.query(
        "SELECT osu_catalog.pack_snapshot_page($1,'1248',$2,1000) AS moved",
        [id(3), kind],
      );
      assert.ok(n.rows[0].moved > 0);
      assert.deepEqual(
        await referenceReader(restricted).history("COL", "UGRD", 0),
        first,
      );
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int n FROM osu_catalog." +
              kind +
              "_snapshot_rows WHERE last_seen_run=$1",
            [id(3)],
          )
        ).rows[0].n,
        0,
      );
    }
    assert.deepEqual(
      await referenceReader(pool).history("COL", "UGRD", 0),
      first,
    );
    const restored = await local.database();
    const archive = join(root, "history.dump");
    const socket = (await db.query("SHOW unix_socket_directories")).rows[0]
      .unix_socket_directories;
    const tools = {
      env: {
        PATH: process.env.PATH,
        PGHOST: socket,
        PGUSER: primary.env.PGUSER,
        PGPASSWORD: primary.env.PGPASSWORD,
        PGPORT: primary.env.PGPORT,
      },
      timeout: 25000,
    };
    try {
      execFileSync(
        "pg_dump",
        [
          "--format=custom",
          "--no-owner",
          "--no-privileges",
          "--file",
          archive,
          "--dbname",
          primary.name,
        ],
        tools,
      );
      execFileSync(
        "pg_restore",
        [
          "--single-transaction",
          "--exit-on-error",
          "--no-owner",
          "--no-privileges",
          "--dbname",
          restored.name,
          archive,
        ],
        tools,
      );
      const second = new pg.Pool({
        connectionString: restored.env.DATABASE_URL,
        max: 1,
      });
      try {
        assert.deepEqual(
          await referenceReader(second).history("COL", "UGRD", 0),
          first,
        );
      } finally {
        await second.end();
      }
    } finally {
      await restored.db.end();
    }
    t.diagnostic(
      "Independent pg_dump/pg_restore returned the same page from cold rows.",
    );
    while (
      (
        await db.query(
          "SELECT osu_catalog.restore_snapshot_block($1,'1248') AS n",
          [id(3)],
        )
      ).rows[0].n > 0
    ) {}
    assert.deepEqual(
      await referenceReader(pool).history("COL", "UGRD", 0),
      first,
    );
    t.diagnostic("All logical rows survived both packing and restoration.");
    const published = "2026-11-05T13:00:00Z";
    let injected = false;
    const interleaved = {
      async connect() {
        const client = await pool.connect();
        return {
          release: () => client.release(),
          async query(sql, args) {
            const result = await client.query(sql, args);
            if (!injected && /snapshot_versions/.test(sql)) {
              injected = true;
              assert.deepEqual(
                (
                  await client.query(
                    "SELECT current_setting('transaction_isolation') i,current_setting('transaction_read_only') r",
                  )
                ).rows[0],
                { i: "repeatable read", r: "on" },
              );
              await db.query("BEGIN");
              await snapshot(db, 8, "1268", published, [[2, "1102", "Open"]]);
              await db.query("COMMIT");
            }
            return result;
          },
        };
      },
    };
    assert.deepEqual(
      await referenceReader(interleaved).history("COL", "UGRD", 0),
      first,
    );
    assert.ok(injected);
    const after = await reader.history("COL", "UGRD", 0);
    assert.equal(after.publication, id(8));
    assert.notEqual(after.version, first.version);
    assert.equal(
      after.entries.find((x) => x.term === "1268" && x.courseId === "2").state,
      "offered",
    );
    assert.equal(
      after.entries.find((x) => x.courseId === "1" && x.term === "1248").state,
      "unknown",
    );
    // Quarantine of an older term must invalidate the cache for an unchanged head.
    await db.query(
      "UPDATE osu_catalog.sync_runs SET status='failed' WHERE id=$1",
      [id(3)],
    );
    const fallback = await reader.history("COL", "UGRD", 0);
    assert.equal(fallback.publication, after.publication);
    assert.notEqual(fallback.version, after.version);
    assert.equal(fallback.entries.filter((r) => r.term === "1248").length, 1);
    await snapshot(
      db,
      9,
      "1268",
      "2026-12-01T00:00:00Z",
      Array.from({ length: historyPageSize + 1 }, (_, i) => [
        10000 + i,
        String(2000 + i),
        "Open",
      ]),
    );
    const page = await reader.history("COL", "UGRD", 0),
      last = await reader.history("COL", "UGRD", 1);
    assert.ok(validHistoryPage(page, "COL", "UGRD", 0));
    assert.ok(
      validHistoryPage(last, "COL", "UGRD", 1, new Set(), page.entries.at(-1)),
    );
    assert.equal(page.entries.length, historyPageSize);
    assert.equal(page.nextPage, 1);
    assert.equal(last.nextPage, null);
    assert.equal(page.version, last.version);
    assert.deepEqual(page.terms, last.terms);
    const keys = [...page.entries, ...last.entries].map((x) =>
      [x.term, x.code, x.courseId, x.offering].join("|"),
    );
    assert.equal(new Set(keys).size, keys.length);
    assert.deepEqual([...keys].sort(), keys);
    await snapshot(db, 10, "1268", "9999-01-01T00:00:00Z", base);
    // A future publication must neither replace nor hide the accepted page.
    const unchanged = await reader.history("COL", "UGRD", 0);
    assert.equal(unchanged.publication, page.publication);
    assert.equal(unchanged.version, page.version);
    assert.equal(unchanged.entries.length, page.entries.length);
    for (const [i, row] of page.entries.entries()) {
      assert.deepEqual(unchanged.entries[i], row);
    }
    // Published versions are immutable. Check the future-only case in
    // its own database instead of rewriting any accepted publication.
    const futureOnly = await local.database();
    const futurePool = new pg.Pool({
      connectionString: futureOnly.env.DATABASE_URL,
      max: 1,
    });
    try {
      await setup(futureOnly.db);
      await snapshot(futureOnly.db, 1, "1268", "9999-01-01T00:00:00Z", base);
      await assert.rejects(
        referenceReader(futurePool).history("COL", "UGRD", 0),
        /unavailable/,
      );
    } finally {
      await futurePool.end();
      await futureOnly.db.end();
    }
  },
);

test("export title pages isolate exact approved semesters, campuses, and conflicting course identities", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "waho-title-"));
  const local = await cluster(root, { reference: true });
  const primary = await local.database();
  t.after(async () => {
    await primary.db.end();
    await local.stop();
    await rm(root, { recursive: true, force: true });
  });
  const db = primary.db;
  await setup(db);
  await snapshot(db, 1, "1268", "2026-10-10T03:04:05Z", [
    [1, "1010", "Open"],
    [2, "1010", "Open", { campus: "MNS", title: "Regional" }],
    [3, "1020", "Open"],
    [4, "1020", "Closed", { title: "Other" }],
  ]);
  const { readExportTitles } =
    await import("../../src/lib/planning/export-title-reader.ts");
  const page = (query) =>
    readExportTitles(
      new Request("http://localhost/api/planning/export-titles?" + query),
      () => db,
    );
  const response = await page("campus=COL&term=1268");
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).titles, [
    ["TEST 1010", "Example 1010"],
  ]);
  assert.deepEqual((await (await page("campus=MNS&term=1268")).json()).titles, [
    ["TEST 1010", "Regional"],
  ]);
  assert.deepEqual(
    (await (await page("campus=MNS&term=1258")).json()).titles,
    [],
  );
  await snapshot(db, 2, "1268", "9999-01-01T00:00:00Z", [
    [1, "1010", "Open", { campus: "MNS", title: "Future title" }],
  ]);
  const future = await (await page("campus=MNS&term=1288")).json();
  assert.equal(future.observedTerm, "1268");
  assert.deepEqual(future.titles, [["TEST 1010", "Regional"]]);
  for (const query of [
    "term=1268&campus=BAD",
    "term=1268&campus=COL&campus=MNS",
    "term=1268&campus=COL&codes=CSE1223",
    "term=1267&campus=COL",
  ]) {
    assert.equal((await page(query)).status, 400);
  }
});
