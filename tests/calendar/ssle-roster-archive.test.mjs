import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import {
  noPublishedSsleRoster,
  pendingSsleCalendar,
} from "../../scripts/calendar/ssle-roster-source.mjs";
import {
  applySsleRoster,
  prepareSsleRoster,
} from "../../scripts/calendar/ssle-roster-archive.mjs";

const schema = "osu_planning_test";
const accurateAsOf = "2026-12-01";
const row = {
  campus: "COL",
  department: "Eng",
  subject: "CSE",
  catalogNumber: "2231",
  component: "LEC",
  classNumber: "3823",
  firstName: "Jane",
  lastName: "Doe",
  activationDate: "2026-11-25",
  comments: "Combined section",
  accurateAsOf,
};
const snapshot = {
  term: "Autumn 2026",
  sourceUrl: "https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp",
  accurateAsOf,
  campuses: ["COL", "MNS"],
  departments: ["Eng", "Math"],
  partitions: [
    { campus: "COL", department: "Eng", rowCount: 3 },
    { campus: "COL", department: "Math", rowCount: 0 },
    { campus: "MNS", department: null, rowCount: 0 },
  ],
  rows: [row, row, { ...row, firstName: "Jo" }],
};
test("only complete official campus and department partitions enter a release", () => {
  for (const bad of [
    { sourceUrl: "https://example.com/" },
    { rows: [] },
    { partitions: snapshot.partitions.slice(0, 2) },
    { partitions: snapshot.partitions.filter((p) => p.department !== "Math") },
    { partitions: [...snapshot.partitions, snapshot.partitions[0]] },
    { rows: [row, row] },
    { rows: [row, row, { ...row, department: "Math" }] },
    { rows: [row, row, { ...row, accurateAsOf: "2026-12-02" }] },
  ])
    assert.throws(() => prepareSsleRoster({ ...snapshot, ...bad }));
});
test("an unpublished roster neither initializes the archive nor changes an existing publication", async () => {
  const db = new PGlite();
  const skip = () =>
    applySsleRoster(db, schema, async () => noPublishedSsleRoster);
  try {
    assert.equal((await skip()).skipped, true);
    assert.equal(
      (await db.query("SELECT to_regnamespace($1) AS name", [schema])).rows[0]
        .name,
      null,
    );
    const saved = await applySsleRoster(db, schema, async () => snapshot);
    assert.equal((await skip()).changed, false);
    assert.equal(
      await applySsleRoster(db, schema, async () => pendingSsleCalendar),
      pendingSsleCalendar,
    );
    assert.deepEqual(
      (
        await db.query(
          `SELECT snapshot_id FROM ${schema}.ssle_roster_publication`,
        )
      ).rows,
      [{ snapshot_id: saved.snapshotId }],
    );
  } finally {
    await db.close();
  }
});
test("atomic releases retain team teachers, duplicate public rows, previous terms and revision history", async () => {
  const db = new PGlite();
  const save = (input) => applySsleRoster(db, schema, async () => input);
  const query = async (sql) => (await db.query(sql)).rows;
  const heads = () =>
    query(
      `SELECT term,snapshot_id FROM ${schema}.ssle_roster_current ORDER BY term`,
    );
  try {
    const first = await save(snapshot);
    assert.equal(first.changed, true);
    const second = await save({
      ...snapshot,
      rows: [...snapshot.rows].reverse(),
      partitions: [...snapshot.partitions].reverse(),
      departments: [...snapshot.departments].reverse(),
      campuses: [...snapshot.campuses].reverse(),
    });
    assert.equal(second.changed, false);
    assert.equal(second.snapshotId, first.snapshotId);
    assert.deepEqual(
      await query(
        `SELECT first_name,comments,count(*)::int AS n FROM ${schema}.ssle_roster_row GROUP BY 1,2 ORDER BY 1`,
      ),
      [
        { first_name: "Jane", comments: "Combined section", n: 2 },
        { first_name: "Jo", comments: "Combined section", n: 1 },
      ],
    );
    const withdrawn = {
      ...snapshot,
      rows: [row, row],
      partitions: [
        { ...snapshot.partitions[0], rowCount: 2 },
        ...snapshot.partitions.slice(1),
      ],
    };
    const revised = await save(withdrawn);
    assert.notEqual(revised.snapshotId, first.snapshotId);
    assert.deepEqual(await heads(), [
      { term: snapshot.term, snapshot_id: revised.snapshotId },
    ]);
    assert.equal(
      (await save(snapshot)).changed,
      true,
      "same-day correction may return to an existing release",
    );
    assert.equal(
      (
        await query(
          `SELECT count(*)::int n FROM ${schema}.ssle_roster_publication`,
        )
      )[0].n,
      3,
    );
    assert.equal(
      (await query(`SELECT count(*)::int n FROM ${schema}.ssle_roster_row`))[0]
        .n,
      5,
    );
    const spring = await save({ ...snapshot, term: "Spring 2027" });
    assert.equal((await heads()).length, 2);
    await assert.rejects(
      save({
        ...snapshot,
        accurateAsOf: "2026-11-30",
        rows: snapshot.rows.map((r) => ({ ...r, accurateAsOf: "2026-11-30" })),
      }),
      /older/,
    );
    await db.exec(
      `ALTER TABLE ${schema}.ssle_roster_row ADD CHECK (first_name <> 'Invalid')`,
    );
    await assert.rejects(
      save({ ...snapshot, rows: [row, row, { ...row, firstName: "Invalid" }] }),
    );
    assert.equal(
      (
        await query(
          `SELECT count(*)::int n FROM ${schema}.ssle_roster_snapshot`,
        )
      )[0].n,
      3,
    );
    assert.deepEqual(await heads(), [
      { term: snapshot.term, snapshot_id: first.snapshotId },
      { term: "Spring 2027", snapshot_id: spring.snapshotId },
    ]);
    let attempts = 0;
    const synchronized = await applySsleRoster(db, schema, async () => {
      if (++attempts === 1) {
        await save(withdrawn);
        return snapshot;
      }
      return withdrawn;
    });
    assert.equal(attempts, 2);
    assert.equal(synchronized.changed, false);
    assert.equal((await heads())[0].snapshot_id, revised.snapshotId);
  } finally {
    await db.close();
  }
});
test(
  "two independent PostgreSQL writers refetch across first-time schema creation",
  {
    skip: !process.env.SSLE_ROSTER_TEST_DATABASE_URL,
  },
  async () => {
    const { Client } = await import("pg");
    const name = "osu_planning_test_ssle_" + randomUUID().replaceAll("-", "");
    const clients = [0, 1].map(
      () =>
        new Client({
          connectionString: process.env.SSLE_ROSTER_TEST_DATABASE_URL,
        }),
    );
    await Promise.all(clients.map((client) => client.connect()));
    try {
      assert.equal(
        (await clients[0].query("SELECT to_regnamespace($1) AS name", [name]))
          .rows[0].name,
        null,
      );
      let fetches = 0;
      const bothReading = Promise.withResolvers();
      const fetchRoster = async () => {
        if (++fetches === 2) bothReading.resolve();
        await bothReading.promise;
        return snapshot;
      };
      try {
        const settled = await Promise.allSettled(
          clients.map((client) => applySsleRoster(client, name, fetchRoster)),
        );
        const results = settled.map((result) => {
          if (result.status === "rejected") throw result.reason;
          return result.value;
        });
        assert.equal(
          fetches,
          3,
          "the writer that lost the bootstrap race must refresh its source",
        );
        assert.deepEqual(results.map((r) => r.changed).sort(), [false, true]);
        assert.equal(
          (
            await clients[0].query(
              `SELECT count(*)::int n FROM "${name}".ssle_roster_publication`,
            )
          ).rows[0].n,
          1,
        );
      } finally {
        await clients[0].query(`DROP SCHEMA IF EXISTS "${name}" CASCADE`);
      }
    } finally {
      await Promise.all(clients.map((client) => client.end()));
    }
  },
);
