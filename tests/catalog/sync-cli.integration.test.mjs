import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { it } from "node:test";
import pg from "pg";
import { catalogTestUrl } from "./test-database.mjs";
import { selectRun } from "../../scripts/catalog/checkpoints.mjs";
import { FIND_CATALOG_SNAPSHOT_SQL } from "../../src/lib/catalog/snapshot-policy.ts";
const exec = promisify(execFile);

it(
  "executes checkpoint recovery and rejects corrupt data through the real CLI",
  { skip: process.env.CATALOG_DATABASE_TEST !== "1", timeout: 120000 },
  async (t) => {
    const schema = `catalog_cli_test_${randomUUID().replaceAll("-", "")}`;
    const client = new pg.Client({
      connectionString: catalogTestUrl(),
      application_name: "osu-catalog-cli-test",
      statement_timeout: 5000,
    });
    const directory = await mkdtemp(join(tmpdir(), "osu-catalog-cli-test-"));
    const root = new URL("../../", import.meta.url).pathname;
    let created = false;
    try {
      await client.connect();
      await client.query(`CREATE SCHEMA ${schema}`);
      created = true;
      for (const file of [
        "db/schemas/catalog.sql",
        "db/migrations/catalog/002-versioned-snapshots.sql",
        "db/migrations/catalog/004-term-archives.sql",
        "db/migrations/catalog/005-course-changes.sql",
        "db/migrations/catalog/006-search-artifacts.sql",
        "db/migrations/catalog/007-coverage-guard.sql",
        "db/migrations/catalog/008-shared-snapshot-payloads.sql",
        "db/migrations/catalog/009-shared-archive-blocks.sql",
        "db/migrations/catalog/010-change-checkpoints.sql",
        "db/migrations/catalog/011-search-artifact-chunks.sql",
        "db/migrations/catalog/012-term-archive-tiers.sql",
        "db/migrations/catalog/013-search-maintenance.sql",
        "db/migrations/catalog/016-scoped-coverage.sql",
      ])
        await client.query(
          (
            await readFile(
              new URL(file, new URL("../../", import.meta.url)),
              "utf8",
            )
          ).replaceAll("osu_catalog", schema),
        );
      await client.query(
        `CREATE TABLE ${schema}.schema_versions(version integer PRIMARY KEY);INSERT INTO ${schema}.schema_versions VALUES(16)`,
      );
      const preload = join(directory, "preload.mjs");
      await writeFile(
        preload,
        `
      import {createRequire} from 'node:module';
      const require=createRequire(${JSON.stringify(root + "package.json")});
      const pg=require('pg'), query=pg.Client.prototype.query;
      pg.Client.prototype.query=function(sql,values,...rest){
        if(typeof sql!=='string')throw new Error('Only scoped SQL strings allowed');
        const scoped=sql.replaceAll('osu_catalog',${JSON.stringify(schema)});
        if(/\\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\\b/i.test(scoped)&&!scoped.includes(${JSON.stringify(schema)}))throw new Error('Unscoped database mutation rejected');
        if(scoped.includes('pg_try_advisory_lock')||scoped.includes('pg_advisory_unlock'))values=[${randomInt(1000000000, 2000000000)}];
        if(process.env.CATALOG_CLI_MODE==='stop-before-publish'&&sql.includes('INSERT INTO osu_catalog.search_artifacts')){
          process.env.CATALOG_CLI_MODE='stopped';
          process.emit('SIGTERM');
        }
        return query.call(this,scoped,values,...rest);
      };
      let pageCalls=0;
      globalThis.fetch=async url=>{
        const parsed=new URL(url),mode=process.env.CATALOG_CLI_MODE??'normal';
        if(parsed.pathname.endsWith('searchableTermsV2'))return Response.json({data:{data:[{classSearch:'Y',strm:'1272',descr:'Spring'}]}});
        let counts=mode==='shift'?{math:3,physics:1}:mode==='keys'?{math:2,chem:2}:{math:2,physics:2};
        const subject=parsed.searchParams.get('subject'), page=parsed.searchParams.has('p');
        if(mode==='discovery-gap'&&!subject)counts={math:2};
        if(mode==='unavailable' && page && subject==='math') return Response.json({}, {status:404});
        let count=subject?counts[subject]:4;
        if(page){pageCalls++;if(mode==='drift-always'||mode==='drift-once'&&pageCalls===1)count++;}
        const subjects={math:'MATH',physics:'PHYSICS',chem:'CHEM'};
        let sections=Array.from({length:count},(_,i)=>({termCode:'1272',classNumber:String((subject==='math'?100:200)+i),courseId:subject==='math'?'1':'2',courseOfferingNumber:'1',secCampus:i===1?'MNS':'COL',enrollmentStatus:'Open',enrollmentTotal:9}));
        if(mode==='incomplete'&&page)sections.pop();
        if(mode==='bad-id'&&page)delete sections[0].classNumber;
        if(mode==='conflict'&&page&&subject==='physics')sections[0].classNumber='100';
        if(mode==='variants'&&page)sections[1]={...sections[1],courseOfferingNumber:'2',secCampus:'MNS'};
        const course={courseId:subject==='math'?'1':'2',subject:subjects[subject]??'MATH',catalogNumber:'1151',title:'Fixture',description:'Test',enrollmentTotal:5};
        if(mode==='wrong-campus'&&page&&subject==='math'){
          sections[1].secCampus='COL';
          return Response.json({data:{totalItems:2,totalPages:1,
            filters:[{slug:'campus',items:[{term:'col',count:1},{term:'mns',count:1}]}],
            courses:[{course,sections}]}});
        }
        if(mode.startsWith('overlap')&&page&&subject==='math'){
          if(mode.startsWith('overlap-session')){
            const session=parsed.searchParams.get('class-session');
            const items=['1s','4ws'].map(term=>({term,count:1,selected:term===session}));
            const row=sections[session==='4ws'?1:0];
            row.sessionCode=session?.toUpperCase()??(mode==='overlap-session-conflict'?'4WS':'1S');
            return Response.json({data:{totalItems:session?1:2,totalPages:session?1:2,
              filters:[{slug:'class-session',items}],courses:[{course,sections:[row]}]}});
          }
          const campus=parsed.searchParams.get('campus');
          const items=['col','mns'].map(term=>({term,count:1,selected:term===campus}));
          if(campus==='col'&&mode==='overlap-lost') sections[0].classNumber='999';
          return Response.json({data:{totalItems:campus?1:2,totalPages:campus?1:2,
            filters:mode==='overlap-unknown'?[]:[{slug:'campus',items}],
            courses:[{course,sections:[sections[campus==='mns'?1:0]]}]}});
        }
        if(mode==='section-identity'&&subject==='math'){
          course.subject='KNSFHP';course.catalogNumber='1155.03';
          for(const section of sections)Object.assign(section,{subject:'Mathematics',subjectDesc:'Mathematics',catalogNumber:'1151',secCatalogNumber:'1151',_parent:'1-1-1272'});
        }
        return Response.json({data:{totalItems:count,totalPages:1,filters:[{slug:'subject',items:Object.entries(counts).map(([term,count])=>({term,count,title:term==='math'?'Mathematics':'Physics',selected:mode==='section-identity'&&term===subject}))}],courses:page?[{course,sections}]:[]}});
      };
    `,
      );
      const run = (mode = "normal", args = []) =>
        exec(
          process.execPath,
          [
            "--import",
            preload,
            join(root, "scripts/catalog/sync_osu_catalog.mjs"),
            ...args,
          ],
          {
            cwd: root,
            env: {
              ...process.env,
              DATABASE_URL: catalogTestUrl(),
              CATALOG_CLI_MODE: mode,
            },
            timeout: 30000,
          },
        );
      const published = async () =>
        (
          await client.query(
            FIND_CATALOG_SNAPSHOT_SQL.replaceAll("osu_catalog", schema),
            ["1272", null],
          )
        ).rows[0]?.id;
      const latest = async () =>
        (
          await client.query(
            `SELECT * FROM ${schema}.sync_runs ORDER BY started_at DESC LIMIT 1`,
          )
        ).rows[0];
      const totalRuns = async () =>
        (
          await client.query(
            `SELECT count(*)::int AS n FROM ${schema}.sync_runs`,
          )
        ).rows[0].n;
      let stable;
      await t.test(
        "publishes verified section identities with provenance and compares the accepted archive read-only",
        async () => {
          assert.match(
            (await run("section-identity", ["--new-run"])).stdout,
            /Complete: 4 official hits/,
          );
          const normalized = (
            await client.query(
              `SELECT subject,catalog_number,data->'officialParentIdentity' AS source FROM ${schema}.course_snapshots WHERE last_seen_run=$1 AND course_id='1'`,
              [await published()],
            )
          ).rows;
          assert.ok(normalized.length > 0);
          assert.ok(
            normalized.every(
              (row) =>
                row.subject === "MATH" &&
                row.catalog_number === "1151" &&
                row.source.subject === "KNSFHP",
            ),
          );
          const result = await exec(
            process.execPath,
            [
              "--import",
              preload,
              join(root, "scripts/catalog/inspect-official.mjs"),
              "--term",
              "1272",
              "--subject",
              "math",
              "--compare-archive",
            ],
            {
              cwd: root,
              env: {
                ...process.env,
                DATABASE_URL: catalogTestUrl(),
                CATALOG_CLI_MODE: "normal",
              },
            },
          );
          const inspection = JSON.parse(result.stdout.trim());
          assert.equal(inspection.archive.readOnly, true);
          assert.equal(inspection.archive.parentLinkFailures, 0);
          assert.equal(inspection.archive.unchanged, 2);
          assert.equal(inspection.archive.changed.length, 0);
        },
      );
      await t.test(
        "publishes missing-parent-field and multi-campus/offer variants without volatile fields",
        async () => {
          assert.match(
            (await run("variants", ["--new-run"])).stdout,
            /Complete: 4 official hits/,
          );
          stable = await published();
          const courses = (
            await client.query(
              `SELECT * FROM ${schema}.course_snapshots WHERE last_seen_run=$1`,
              [stable],
            )
          ).rows;
          assert.equal(courses.length, 4);
          assert.ok(
            courses.every(
              (c) =>
                c.offering_number !== "undefined" &&
                c.campus_code &&
                !("enrollmentTotal" in c.data),
            ),
          );
        },
      );
      await t.test(
        "unchanged checkpoint resumes the same run and leaves publication intact until complete",
        async () => {
          await assert.rejects(
            run("normal", ["--new-run", "--max-pages", "1"]),
            (e) => e.code === 1 && e.stdout.includes("Checkpoint saved"),
          );
          const partial = await latest();
          assert.equal(await published(), stable);
          assert.match(
            (await run("normal", ["--resume"])).stdout,
            new RegExp(`Resuming run ${partial.id}`),
          );
          assert.equal(await published(), partial.id);
          stable = partial.id;
        },
      );
      await t.test(
        "a resumed overlapping page cannot hide the missing section or count a replay as another hit",
        async () => {
          await assert.rejects(
            run("overlap", ["--new-run", "--max-pages", "1"]),
            (e) => e.code === 1 && e.stdout.includes("Checkpoint saved"),
          );
          const partial = await latest();
          const result = await run("overlap", ["--resume"]);
          assert.match(result.stdout, /4 distinct sections/);
          assert.equal(await published(), partial.id);
          stable = partial.id;
          const check = await latest();
          assert.equal(check.fetched_hits, 4);
          assert.equal(check.distinct_sections, 4);
          assert.deepEqual(
            (
              await client.query(
                `SELECT class_number, campus_code FROM ${schema}.section_snapshots
        WHERE last_seen_run=$1 AND subject='MATH' ORDER BY 1`,
                [stable],
              )
            ).rows,
            [
              { class_number: "100", campus_code: "COL" },
              { class_number: "101", campus_code: "MNS" },
            ],
          );
        },
      );
      await t.test(
        "session recovery verifies persisted session codes before publishing the missing class",
        async () => {
          await assert.rejects(
            run("overlap-session-conflict", ["--new-run"]),
            (e) => e.code === 1 && /CATALOG_IDENTITY_CONFLICT/.test(e.stderr),
          );
          assert.equal(await published(), stable);
          const result = await run("overlap-session", ["--new-run"]);
          assert.match(result.stdout, /4 distinct sections/);
          stable = await published();
          const { rows } = await client.query(
            `SELECT class_number,data->>'sessionCode' AS session FROM ${schema}.section_snapshots
             WHERE last_seen_run=$1 AND subject='MATH' ORDER BY 1`,
            [stable],
          );
          assert.deepEqual(rows, [
            { class_number: "100", session: "1S" },
            { class_number: "101", session: "4WS" },
          ]);
        },
      );
      await t.test(
        "unproven replay or replacement of a staged class keeps the previous publication",
        async () => {
          for (const mode of ["overlap-unknown", "overlap-lost"]) {
            await assert.rejects(
              run(mode, ["--new-run"]),
              (e) =>
                e.code === 1 &&
                /CATALOG_(DATA_INVALID|IDENTITY_CONFLICT)/.test(e.stderr),
            );
            assert.equal(await published(), stable);
          }
        },
      );
      await t.test(
        "matching subject totals must agree with every complete campus facet",
        async () => {
          await assert.rejects(
            run("wrong-campus", ["--new-run"]),
            (e) => e.code === 1 && /campus/i.test(e.stderr),
          );
          assert.equal(await published(), stable);
        },
      );
      await t.test(
        "interruption during search preparation preserves the previous generation",
        async () => {
          await assert.rejects(
            run("stop-before-publish", ["--new-run"]),
            (e) =>
              e.code === 1 &&
              /publication deferred|CATALOG_INTERRUPTED/i.test(
                e.stderr + e.stdout,
              ),
          );
          assert.equal(await published(), stable);
          const paused = await latest();
          assert.match(
            (await run("normal", ["--resume"])).stdout,
            /Resuming run/,
          );
          assert.equal(await published(), paused.id);
          stable = paused.id;
        },
      );
      for (const mode of ["shift", "keys"]) {
        await t.test(
          `replaces stale ${mode} plan even though the overall total is unchanged`,
          async () => {
            await assert.rejects(
              run("normal", ["--new-run", "--max-pages", "1"]),
              (e) => e.code === 1 && e.stdout.includes("Checkpoint saved"),
            );
            const partial = await latest();
            assert.equal(await published(), stable);
            assert.match(
              (await run(mode, ["--resume"])).stdout,
              /Discarded stale run/,
            );
            assert.notEqual(await published(), partial.id);
            assert.equal(
              (
                await client.query(
                  `SELECT status FROM ${schema}.sync_runs WHERE id=$1`,
                  [partial.id],
                )
              ).rows[0].status,
              "failed",
            );
            stable = await published();
          },
        );
      }
      await t.test(
        "incomplete discovery performs no database writes",
        async () => {
          const before = await totalRuns();
          await assert.rejects(run("discovery-gap"), (e) =>
            e.stderr.includes("coverage mismatch"),
          );
          assert.equal(await totalRuns(), before);
          assert.equal(await published(), stable);
        },
      );
      await t.test(
        "a missing subject page leaves the old publication available and still collects the following subject",
        async () => {
          await assert.rejects(
            run("unavailable"),
            (e) =>
              e.code === 1 && e.stderr.includes("CATALOG_SOURCE_INCOMPLETE"),
          );
          assert.equal(await published(), stable);
          const partitions = await client.query(
            `SELECT query->>'subject' AS subject,complete FROM ${schema}.sync_partitions WHERE run_id=$1 ORDER BY subject`,
            [(await latest()).id],
          );
          assert.deepEqual(partitions.rows, [
            { subject: "math", complete: false },
            { subject: "physics", complete: true },
          ]);
        },
      );
      for (const [mode, error] of [
        ["bad-id", "class number"],
        ["conflict", "Conflicting static"],
        ["incomplete", "Coverage check failed"],
      ]) {
        await t.test(
          `rejects ${mode} and rolls back the offending page`,
          async () => {
            await assert.rejects(
              run(mode, ["--new-run"]),
              (e) => e.code === 1 && e.stderr.includes(error),
            );
            assert.equal(await published(), stable);
            const latestRun = await latest();
            assert.equal(latestRun.status, "failed");
            assert.equal(
              (
                await client.query(
                  `SELECT count(*)::int AS n FROM ${schema}.section_snapshots WHERE last_seen_run=$1 AND course_id='2'`,
                  [latestRun.id],
                )
              ).rows[0].n,
              0,
            );
          },
        );
      }
      await t.test(
        "live drift restarts once and can recover within the same invocation",
        async () => {
          assert.match(
            (await run("drift-once", ["--new-run"])).stdout,
            /Complete: 4 official hits/,
          );
          stable = await published();
        },
      );
      await t.test(
        "persistent live drift has a bounded restart count and preserves publication",
        async () => {
          const before = await totalRuns();
          await assert.rejects(run("drift-always", ["--new-run"]));
          assert.equal(await totalRuns(), before + 2);
          assert.equal(await published(), stable);
        },
      );
      await t.test(
        "invalid legacy staging identities are replaced even with an unchanged plan",
        async () => {
          await assert.rejects(
            run("normal", ["--new-run", "--max-pages", "1"]),
            (e) => e.code === 1 && e.stdout.includes("Checkpoint saved"),
          );
          const partial = await latest();
          await client.query(
            `UPDATE ${schema}.course_snapshot_rows SET offering_number='undefined' WHERE last_seen_run=$1`,
            [partial.id],
          );
          assert.match(
            (await run("normal", ["--resume"])).stdout,
            /Discarded stale run/,
          );
          assert.notEqual(await published(), partial.id);
          stable = await published();
        },
      );
      await t.test(
        "expired checkpoints are rebuilt instead of mixing arbitrarily old pages",
        async () => {
          await assert.rejects(
            run("normal", ["--new-run", "--max-pages", "1"]),
            (e) => e.code === 1 && e.stdout.includes("Checkpoint saved"),
          );
          const partial = await latest();
          await client.query(
            `UPDATE ${schema}.sync_runs SET started_at=now()-interval '7 hours' WHERE id=$1`,
            [partial.id],
          );
          assert.match(
            (await run("normal", ["--resume"])).stdout,
            /Discarded stale run/,
          );
          assert.notEqual(await published(), partial.id);
          stable = await published();
        },
      );
      await t.test(
        "replacement status, run and partitions roll back together on initialization failure",
        async () => {
          await assert.rejects(
            run("normal", ["--new-run", "--max-pages", "1"]),
            (e) => e.code === 1 && e.stdout.includes("Checkpoint saved"),
          );
          const before = await totalRuns(),
            partial = await latest();
          const scoped = {
            query(sql, values) {
              if (sql.includes("INSERT INTO osu_catalog.sync_partitions"))
                throw new Error("Injected partition initialization failure");
              return client.query(
                sql.replaceAll("osu_catalog", schema),
                values,
              );
            },
          };
          await assert.rejects(
            selectRun(
              scoped,
              ["1272"],
              { expectedTotal: 4, partitions: [] },
              true,
            ),
            /Injected/,
          );
          assert.equal(await totalRuns(), before);
          const after = await latest();
          assert.equal(after.id, partial.id);
          assert.equal(after.status, partial.status);
          assert.equal(after.error, partial.error);
          assert.equal(await published(), stable);
        },
      );
    } finally {
      if (created) await client.query(`DROP SCHEMA ${schema} CASCADE`);
      await client.end();
      await rm(directory, { recursive: true, force: true });
    }
  },
);
