// PUBLICATION_PG18_TEST=1 node --test tests/user-data/publication-postgres.test.mjs
import { publishPlanningShare } from "../../src/lib/planning/sharing.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFile, cp, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { Client, Pool } from "pg";
import {
  publicationRecorder,
  readPublicationEvidence,
  readPublicationGeo,
} from "../../src/lib/user-data/publication.ts";
import { saveFeedback } from "../../src/lib/feedback/reports.ts";
import { saveDiagnosticReport } from "../../src/lib/diagnostics/reports.ts";

import {
  manageShare,
  readShare,
  recordShareEvent,
} from "../../src/lib/user-data/sharing.ts";
import {
  recordShareIntent,
  shareIntentSchema,
} from "../../src/lib/user-data/share-intent.ts";
import { privateDigest } from "../../src/lib/user-data/rate-limit.ts";

async function contend(pool, first, others, check) {
  const entered = Promise.withResolvers(),
    release = Promise.withResolvers();
  const leader = first(async (...args) => {
    await recorder("leader-" + args[2])(...args);
    entered.resolve();
    await release.promise;
  });
  leader.then(
    () => entered.reject(Error("first write skipped audit")),
    entered.reject,
  );
  let followers;
  try {
    await entered.promise;
    const writes = others();
    followers = Promise.allSettled(writes);
    // Hold the first transaction open until every competing backend is waiting.
    const until = Date.now() + 3500;
    for (;;) {
      const { rows } = await pool.query(
        "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0",
      );
      if (rows.length === writes.length) break;
      assert.ok(
        Date.now() < until,
        "expected " + writes.length + " lock waiters, observed " + rows.length,
      );
      await delay(10);
    }
    await check();
  } finally {
    release.resolve();
    await Promise.allSettled([leader, followers]);
  }
  return [(await Promise.allSettled([leader]))[0], ...(await followers)];
}

const actor = {
  id: "u:account-a",
  accountId: "account-a",
  owners: ["u:account-a"],
};
const headers = new Headers({ "user-agent": "Test", "x-test": "192.0.2.77" });
function recorder(city) {
  const h = new Headers(headers);
  if (city)
    h.set(
      "x-waho-geo",
      "js." +
        Buffer.from(
          JSON.stringify({
            collectedAt: new Date().toISOString(),
            ipv4: { provider: "geojs", address: "8.8.8.8", geo: { city } },
            ipv6: null,
          }),
        ).toString("base64"),
    );
  return publicationRecorder(h, actor);
}

test(
  "PG18 publication migration and contended writes",
  {
    skip:
      process.env.PUBLICATION_PG18_TEST !== "1" || process.platform !== "linux",
  },
  async (t) => {
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    const root = await mkdtemp("/tmp/waho-publication-");
    const previous = process.env;
    const port = 55831;
    // The runner reads .env relative to cwd. Use a fresh cwd, clean environment
    // and a private Unix socket even when the caller has database credentials.
    process.env = {
      PATH: previous.PATH,
      HOME: root,
      NODE_ENV: "production",
      DATABASE_URL:
        "postgresql:///postgres?user=postgres&port=" +
        port +
        "&host=" +
        encodeURIComponent(root),
      AUTH_BASE_URL: "https://example.invalid",
      BETTER_AUTH_SECRET: randomUUID(),
      USER_DATA_SECRET: randomUUID(),
      PUBLICATION_AUDIT_SECRET: randomUUID(),
      USER_DATA_TRUSTED_PROXY_HEADER: "x-test",
      NEXT_PUBLIC_PUBLICATION_GEO: "1",
    };
    const server = new EmbeddedPostgres({
      databaseDir: join(root, "data"),
      port,
      user: "postgres",
      password: randomUUID(),
      authMethod: "trust",
      persistent: true,
      autoRehydrateSymlinks: true,
      initdbFlags: ["--encoding=UTF8", "--locale=C", "--no-sync"],
      postgresFlags: [
        "-c",
        "listen_addresses=",
        "-c",
        "unix_socket_directories=" + root,
        "-c",
        "unix_socket_permissions=0700",
      ],
      onLog() {},
      onError() {},
    });
    const config = {
      connectionString: process.env.DATABASE_URL,
      statement_timeout: 8000,
      connectionTimeoutMillis: 3000,
    };
    const pool = new Pool(config);
    // pool.end() can resolve while idle clients are still closing their sockets.
    const disconnected = [];
    pool.on("connect", (client) => {
      disconnected.push(new Promise((done) => client.once("end", done)));
    });
    const previousPool = globalThis.osuEvaluationPool;
    globalThis.osuEvaluationPool = pool;
    let running = false;
    t.after(async () => {
      try {
        await pool.end();
        await Promise.all(disconnected);
        if (running) await server.stop();
      } finally {
        process.env = previous;
        globalThis.osuEvaluationPool = previousPool;
      }
      await rm(root, { recursive: true, force: true });
    });
    assert.equal(new Client(config).host, root);
    await server.initialise();
    await server.start();
    running = true;
    const [db] = (
      await pool.query(
        "select current_setting('server_version_num') as version,current_setting('listen_addresses') as listen,current_setting('data_directory') as dir",
      )
    ).rows;
    assert.match(db.version, /^18\d{4}$/);
    assert.equal(db.listen, "");
    assert.equal(db.dir, join(root, "data"));
    await t.test(
      "failed DDL rolls back, upgrade retains legacy evidence and reruns cleanly",
      async () => {
        const migrate = (file, ...flags) =>
          promisify(execFile)(
            process.execPath,
            [resolve("scripts/user-data/" + file + ".mjs"), ...flags],
            { cwd: root, env: process.env, timeout: 30000 },
          );
        const geo = "db/migrations/20261213_publication_geo.sql";
        await cp("db/migrations", join(root, "db/migrations"), {
          recursive: true,
        });
        await migrate("auth-migrate", "--apply");
        await appendFile(join(root, geo), "\nSELECT 1/0;\n");
        await assert.rejects(migrate("migrate", "--apply"), /division by zero/);
        assert.deepEqual(
          (
            await pool.query(
              "select to_regclass('osu_identity.publication_event') as event, to_regclass('osu_identity.schema_migration') as ledger",
            )
          ).rows,
          [{ event: null, ledger: null }],
        );
        await cp(geo, join(root, geo));
        await migrate("migrate", "--apply");
        // Reconstruct the previous release with the original publication SQL hash.
        await pool.query(`ALTER TABLE osu_identity.publication_event DROP COLUMN geo_digest;
 DROP TABLE osu_identity.publication_geo;
 DELETE FROM osu_identity.schema_migration WHERE name='20261213_publication_geo.sql';`);
        const target = randomUUID();
        await recorder()(pool, "feedback.submit", target);
        // New clients must not commit unaudited reports before the Geo DDL lands.
        const id = randomUUID();
        await assert.rejects(
          saveFeedback(
            {
              id,
              category: "correction",
              route: "/courses",
              message: "test",
              annotations: [],
            },
            actor.id,
            headers,
            pool,
            recorder("premature"),
          ),
          (e) => e.code === "42P01",
        );
        assert.equal(
          (
            await pool.query(
              "SELECT id FROM osu_diagnostics.diagnostic_feedback WHERE id=$1",
              [id],
            )
          ).rowCount,
          0,
        );
        await appendFile(join(root, geo), "\nSELECT 1/0;\n");
        await assert.rejects(migrate("migrate", "--apply"), /division by zero/);
        assert.equal(
          (
            await pool.query(
              "SELECT to_regclass('osu_identity.publication_geo') AS geo",
            )
          ).rows[0].geo,
          null,
        );
        await cp(geo, join(root, geo));
        assert.match(
          (await migrate("migrate")).stdout,
          /publication_geo.sql.*pending/,
        );
        assert.match(
          (await migrate("migrate", "--apply")).stdout,
          /publication_geo.sql.*applying/,
        );
        assert.doesNotMatch(
          (await migrate("migrate", "--apply")).stdout,
          /applying/,
        );
        await recorder()(pool, "feedback.submit", target);
        const { rows } = await pool.query(
          "SELECT * FROM osu_identity.publication_event",
        );
        assert.equal(rows.length, 2);
        for (const row of rows) {
          assert.equal(row.geo_digest, null);
          assert.equal(readPublicationEvidence(row).target, target);
        }
      },
    );

    const auditRows = async () =>
      (
        await pool.query("SELECT * FROM osu_identity.publication_event")
      ).rows.map((row) => ({
        action: row.action,
        ...readPublicationEvidence(row),
      }));
    const locations = async () =>
      (await pool.query("SELECT * FROM osu_identity.publication_geo")).rows.map(
        (row) => readPublicationGeo(row).ipv4.geo.city,
      );
    for (const [action, save, table, body, changed] of [
      [
        "feedback.submit",
        saveFeedback,
        "diagnostic_feedback",
        {
          category: "correction",
          route: "/courses",
          message: "test",
          annotations: [],
        },
        { message: "changed" },
      ],
      [
        "diagnostic.submit",
        saveDiagnosticReport,
        "diagnostic_report",
        {
          version: 1,
          capturedAt: new Date().toISOString(),
          consent: "selected-report-v1",
          results: [
            {
              id: "h_ua",
              status: "available",
              source: "server",
              value: "Test",
              duration: 0,
            },
          ],
        },
        { capturedAt: "2026-01-01T00:00:00.000Z" },
      ],
    ]) {
      for (const rollback of [false, true]) {
        await t.test(
          action +
            " waits for " +
            (rollback ? "rollback" : "commit") +
            " and records exactly one winner",
          async () => {
            const id = randomUUID();
            const count = async () =>
              (
                await pool.query(
                  "SELECT id FROM osu_diagnostics." + table + " WHERE id=$1",
                  [id],
                )
              ).rowCount;
            const evidence = async () =>
              (await auditRows()).filter((e) => e.target === id);
            const before = (await locations()).length;
            const submit = (audit, owner = actor.id, extra = {}) =>
              save({ id, ...body, ...extra }, owner, headers, pool, audit);
            const [leader, ...rest] = await contend(
              pool,
              (audit) =>
                submit(async (...args) => {
                  await audit(...args);
                  if (rollback) throw Error("simulated failure");
                }),
              () => [
                ...Array.from({ length: 3 }, () =>
                  submit(recorder("retry-" + id)),
                ),
                ...(rollback
                  ? []
                  : [
                      submit(recorder("other"), "other"),
                      submit(recorder("altered"), actor.id, changed),
                    ]),
              ],
              async () => {
                assert.equal(await count(), 0);
                assert.deepEqual(await evidence(), []);
                assert.equal((await locations()).length, before);
              },
            );
            if (rollback)
              assert.match(leader.reason.message, /simulated failure/);
            else {
              for (const error of rest.splice(3))
                assert.equal(error.reason.status, 409);
              rest.push(leader);
            }
            for (const result of rest) {
              assert.equal(result.status, "fulfilled");
              assert.equal(result.value.id, id);
              assert.deepEqual(result.value, rest[0].value);
            }
            assert.equal(await count(), 1);
            assert.deepEqual(
              (await evidence()).map((e) => [e.action, e.accountId]),
              [[action, actor.accountId]],
            );
            const cities = await locations();
            assert.equal(cities.length, before + 1);
            assert.ok(cities.includes((rollback ? "retry-" : "leader-") + id));
          },
        );
      }
    }
    await t.test(
      "planning share retries under contention return the same capability and audit one creation",
      async () => {
        const snapshot = {
          version: 1,
          title: "Spring",
          semesters: [
            {
              term: "Spring2027",
              campus: "COL",
              courses: [{ subject: "MATH", number: "1151", credits: 5 }],
            },
          ],
        };
        const requestId = randomUUID();
        const publish = (audit, expiresIn = 604800) =>
          publishPlanningShare(
            actor.accountId,
            { requestId, snapshot, expiresIn },
            audit,
          );
        const count = async () =>
          (
            await pool.query(
              "SELECT count(*)::int n FROM osu_identity.planning_share WHERE owner_id=$1",
              [actor.accountId],
            )
          ).rows[0].n;
        const [first, retry, other, conflict] = await contend(
          pool,
          publish,
          () => [
            publish(recorder("retry")),
            publish(recorder("duplicate")),
            publish(recorder("mismatch"), 0),
          ],
          async () => assert.equal(await count(), 0),
        );
        assert.equal(first.status, "fulfilled");
        assert.notEqual(first.value.id, requestId);
        assert.deepEqual(retry, first);
        assert.deepEqual(other, first);
        assert.equal(conflict.reason.status, 409);
        assert.equal(await count(), 1);
        assert.deepEqual(
          (await auditRows())
            .filter(
              (row) =>
                row.action === "plan.create" && row.target === first.value.id,
            )
            .map((row) => row.accountId),
          [actor.accountId],
        );
      },
    );
    await t.test(
      "copy holds a shared row lock through audit, then revocation prevents any further copy",
      async () => {
        const id = randomUUID();
        await pool.query("INSERT INTO osu_identity.principal(id) VALUES($1)", [
          actor.id,
        ]);
        await pool.query(
          "INSERT INTO osu_identity.shared_collection(id,owner_id,title,snapshot,bytes,visibility,capability_digest,management_digest,expires_at,capability_seed) VALUES($1,$2,'test','{}',2,'link','digest','opaque',now()+interval '1 day',$3)",
          [id, actor.id, randomUUID()],
        );
        const actions = async () =>
          (await auditRows())
            .filter((e) => e.target === id)
            .map((e) => e.action)
            .sort();
        const copy = (audit) =>
          manageShare(actor, id, "copy", undefined, audit);
        const [copied, revoked] = await contend(
          pool,
          copy,
          () => [
            manageShare(actor, id, "revoke", undefined, recorder("revoke")),
          ],
          async () => assert.deepEqual(await actions(), []),
        );
        assert.equal(copied.value.capability.length, 43);
        assert.equal(revoked.value.capability, null);
        await assert.rejects(copy(recorder("denied")), (e) => e.status === 404);
        assert.deepEqual(await actions(), ["share.copy", "share.revoke"]);
      },
    );

    await t.test(
      "import and rotation serialize both ways and only a current proof can commit",
      async () => {
        const id = randomUUID();
        await pool.query(
          "INSERT INTO osu_identity.principal(id) VALUES($1) ON CONFLICT DO NOTHING",
          [actor.id],
        );
        await pool.query(
          "INSERT INTO osu_identity.shared_collection(id,owner_id,title,snapshot,bytes,visibility,capability_digest,management_digest,expires_at,capability_seed) VALUES($1,$2,'test','{}',2,'link','digest','opaque',now()+interval '1 day',$3)",
          [id, actor.id, randomUUID()],
        );
        const actions = async () =>
          (await auditRows())
            .filter((e) => e.target === id)
            .map((e) => e.action)
            .sort();
        const initial = await readShare(id, undefined, actor.owners);
        assert.ok(initial.intentProof);
        const complete = (receipt, audit) =>
          recordShareEvent(
            id,
            "import",
            actor.id,
            "receipt",
            1,
            "browser",
            audit,
            receipt,
          );
        const rotate = (audit) =>
          manageShare(actor, id, "rotate", undefined, audit);
        const [rotation, stale] = await contend(
          pool,
          rotate,
          () => [complete(initial.intentProof, recorder())],
          async () => assert.deepEqual(await actions(), []),
        );
        assert.equal(rotation.status, "fulfilled");
        assert.equal(stale.status, "rejected");
        assert.equal(stale.reason.status, 404);
        const live = await readShare(id, rotation.value.capability);
        const [accepted, replaced] = await contend(
          pool,
          (audit) => complete(live.intentProof, audit),
          () => [rotate(recorder())],
          async () => assert.deepEqual(await actions(), ["share.rotate"]),
        );
        assert.equal(accepted.status, "fulfilled");
        assert.equal(replaced.status, "fulfilled");
        assert.deepEqual(await actions(), [
          "share.import",
          "share.rotate",
          "share.rotate",
        ]);
      },
    );

    await t.test(
      "explicit sharing actions require a live audience, a matching link generation even for owners and a committed audit",
      async () => {
        const ids = Object.fromEntries(
          ["list", "calendar", "plan", "transfer", "share", "page"].map((k) => [
            k,
            randomUUID(),
          ]),
        );
        const seed = randomUUID();
        const viewer = { id: "g:" + randomUUID(), owners: [] };
        const proof = {
          share: privateDigest(ids.share + ":fixture-digest", "share-intent"),
          calendar: privateDigest(ids.calendar + ":" + seed, "calendar-intent"),
        };
        await pool.query(
          "INSERT INTO osu_identity.page_link(id,owner_id,href,title) VALUES ($1,$2,'/reference','test')",
          [ids.page, actor.id],
        );
        await pool.query(
          "INSERT INTO osu_identity.list_snapshot(digest,metadata,item_count) VALUES ('intent-test','{}',0)",
        );
        await pool.query(
          "INSERT INTO osu_identity.course_list(id,owner_id,visibility,head) VALUES ($1,$2,'public','intent-test')",
          [ids.list, actor.accountId],
        );
        await pool.query(
          "INSERT INTO osu_identity.shared_collection(id,owner_id,title,snapshot,bytes,visibility,capability_digest,management_digest,expires_at,capability_seed) VALUES($1,$2,'test','{}',2,'link','fixture-digest','opaque',now()+interval '1 day',$3)",
          [ids.share, actor.id, seed],
        );
        await pool.query(
          "INSERT INTO osu_identity.calendar_link(id,owner_id,selection_key,calendar_ids,categories,seed) VALUES($1,$2,'intent','[]','[]',$3)",
          [ids.calendar, actor.accountId, seed],
        );
        await pool.query(
          "INSERT INTO osu_identity.planning_share(id,owner_id,seed,snapshot,bytes) VALUES($1,$2,$3,'{}',2)",
          [ids.plan, actor.accountId, seed],
        );
        await pool.query(
          "INSERT INTO osu_identity.transfer(id,owner_id,request_digest,seed,snapshot,bytes,expires_at) VALUES ($1,$2,'test',$3,'{}',2,now()+interval '1 day')",
          [ids.transfer, actor.id, seed],
        );
        const request = (who, resource, intentProof, channel = "copy-link") =>
          recordShareIntent(
            who,
            { id: ids[resource], resource, channel, intentProof },
            publicationRecorder(headers, who),
          );
        const denied = (fn) => assert.rejects(fn, (e) => e.status === 404);
        for (const resource of Object.keys(ids)) {
          if (proof[resource]) await denied(request(actor, resource));
          assert.equal(
            (await request(actor, resource, proof[resource])).ok,
            true,
          );
          if (resource !== "list") await denied(request(viewer, resource));
        }
        await request(viewer, "list", undefined, "system-share");
        await request(viewer, "calendar", proof.calendar, "subscribe");
        await request(viewer, "share", proof.share);
        await request(viewer, "share", proof.share, "import-request");
        assert.equal(
          shareIntentSchema.safeParse({
            resource: "calendar",
            id: ids.calendar,
            channel: "import-request",
            intentProof: proof.calendar,
          }).success,
          false,
        );
        await denied(request(viewer, "share", proof.calendar));
        await pool.query(
          "UPDATE osu_identity.shared_collection SET capability_digest='replacement' WHERE id=$1",
          [ids.share],
        );
        await pool.query(
          "UPDATE osu_identity.calendar_link SET seed=$1 WHERE id=$2",
          [randomUUID(), ids.calendar],
        );
        for (const resource of ["calendar", "share"]) {
          await denied(request(viewer, resource, proof[resource]));
          await denied(request(actor, resource, proof[resource]));
          await denied(request(actor, resource));
        }
        await denied(request(actor, "share", proof.share, "import-request"));
        await pool.query(
          "UPDATE osu_identity.shared_collection SET visibility='public' WHERE id=$1",
          [ids.share],
        );
        await request(viewer, "share", undefined, "import-request");
        await request(viewer, "share");
        await pool.query(
          "UPDATE osu_identity.transfer SET completed_at=now() WHERE id=$1",
          [ids.transfer],
        );
        await pool.query(
          "UPDATE osu_identity.planning_share SET expires_at=now() WHERE id=$1",
          [ids.plan],
        );
        await pool.query(
          "UPDATE osu_identity.course_list SET visibility='private' WHERE id=$1",
          [ids.list],
        );
        for (const resource of ["transfer", "plan", "list"])
          await denied(request(actor, resource));
        assert.equal(
          shareIntentSchema.safeParse({
            resource: "page",
            id: ids.page,
            channel: "copy-link",
            href: "private",
          }).success,
          false,
        );
        const valid = { resource: "page", id: ids.page, channel: "copy-link" };
        await assert.rejects(
          recordShareIntent(actor, valid, async (tx, ...args) => {
            await recorder()(tx, ...args);
            throw Error("after insert");
          }),
          /after insert/,
        );
        const rows = (await auditRows()).filter((e) =>
          Object.values(ids).includes(e.target),
        );
        assert.equal(rows.length, 12);
        assert.equal(
          rows.filter((row) => row.action === "share.import-request").length,
          2,
        );
        assert.ok(
          rows.every(
            (e) => e.address === "192.0.2.77" && e.userAgent === "Test",
          ),
        );
        assert.equal(rows.filter((e) => e.guest && !e.accountId).length, 6);
        for (const value of [
          ...Object.values(proof),
          seed,
          viewer.id,
          "fixture-digest",
        ])
          assert(!JSON.stringify(rows).includes(value));
      },
    );
  },
);
