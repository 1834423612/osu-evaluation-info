import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  rmSync,
  readFileSync,
  statfsSync,
  existsSync,
} from "node:fs";
import { tmpdir, cpus, totalmem, availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { validateSandbox } from "../../scripts/dev-db/environment.mjs";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { latest } from "../../src/lib/planning/reference-offerings.ts";
import { referenceCampuses } from "../../src/lib/planning/reference-model.ts";
import { historyQuery } from "../../src/lib/history/query.ts";

// Only these repository commits are comparable. Never run a script from a ZIP.
const revisions = {
  parent: "47350f6186051c168a2cbda8d9269d086e75c67c",
  base: "531b17facef10d089dce57038948b9aef4dfd45c",
};

export async function readers(temp, versions) {
  const result = [];
  for (const id of versions) {
    const sha = revisions[id];
    let src = process.cwd();
    if (sha) {
      src = join(temp, id);
      mkdirSync(src);
      const input = execFileSync(
        "git",
        ["archive", sha, "src/lib", "package.json"],
        { maxBuffer: 64 * 1024 * 1024 },
      );
      execFileSync("tar", ["-x", "-C", src], { input });
      symlinkSync(resolve("node_modules"), join(src, "node_modules"));
    } else assert.equal(id, "work");
    const fingerprint = createHash("sha256");
    for (const name of [
      "reader",
      "review-store",
      "review-query",
      "history-sql",
    ])
      fingerprint.update(
        readFileSync(join(src, "src/lib/history/" + name + ".ts")),
      );
    const { readOfferingHistory } = await import(
      pathToFileURL(join(src, "src/lib/history/reader.ts"))
    );
    result.push({
      id,
      readerSHA256: fingerprint.digest("hex"),
      sha:
        sha ??
        execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      read: readOfferingHistory,
    });
  }
  return result;
}

async function sandbox(root) {
  const sb = await startSandbox({ root, referenceDump: "" });
  validateSandbox(sb.env);
  const pool = new pg.Pool({ connectionString: sb.env.DATABASE_URL, max: 6 });
  const stop = async () => {
    try {
      await pool.end();
    } finally {
      await sb.stop();
    }
  };
  try {
    const { rows } = await pool.query(
      `SELECT current_user='waho_local' AND inet_server_addr()='127.0.0.1'::inet
 AND current_database()=$1 AND current_setting('server_version_num')::int / 10000=18 AS local FROM public.waho_sandbox`,
      [sb.env.PGDATABASE],
    );
    assert.deepEqual(rows, [{ local: true }]);
    return { env: sb.env, pool, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

// Driver acquires no target URL or externally supplied sandbox pointer.
export async function fixture(fn, { synthetic: useSynthetic, scale }) {
  const zip = process.env.HISTORY_ZIP;
  if (!useSynthetic && (!zip || !existsSync(zip)))
    throw Error("BLOCKED: set HISTORY_ZIP to the verified v2 archive");
  assert(!process.env.USER_DATA_SCHEMA);
  if (!useSynthetic)
    assert.equal(
      createHash("sha256").update(readFileSync(zip)).digest("hex"),
      "b9fd1df984247c5f95501ec18edc1a184aa609145b7d4bbeaca828c1ad9d9ae0",
      "Not the reviewed v2 ZIP",
    );
  const temp = mkdtempSync(join(tmpdir(), "history-benchmark-"));
  const root = join(temp, "pg");
  let db;
  try {
    db = await sandbox(root);
    if (useSynthetic) await synthetic(db.pool);
    else
      execFileSync(
        process.execPath,
        [
          "scripts/history/cli.mjs",
          "apply",
          "--input",
          resolve(zip),
          "--batch",
          "osu-v2",
        ],
        { env: db.env, stdio: "inherit" },
      );
    const count = (
      await db.pool
        .query(`select (select count(*)::int from osu_history_dev.section) sections,
 (select count(*)::int from osu_history_dev.enrollment) enrollments,
 (select count(*)::int from osu_history_dev.source) sources`)
    ).rows[0];
    assert.deepEqual(
      count,
      useSynthetic
        ? { sections: 132000, enrollments: 15000, sources: 16 }
        : { sections: 110208, enrollments: 182852, sources: 8510 },
    );
    await expand(db.pool, Number(scale), count);
    await fn(temp, db.pool, async () => {
      await db.stop();
      db = undefined;
      db = await sandbox(root);
      return db.pool;
    });
  } finally {
    if (db) await db.stop();
    rmSync(temp, { recursive: true, force: true });
  }
}

export async function machine(pool) {
  const start = performance.now();
  await pool.query("ANALYZE");
  const analyzeMs = performance.now() - start;
  const all = async (sql) => (await pool.query(sql)).rows;
  const quota = (file) =>
    existsSync(file) ? readFileSync(file, "utf8").trim() : null;
  const disk = statfsSync(tmpdir());
  return {
    analyzeMs,
    cpu: cpus()[0].model,
    cores: availableParallelism(),
    ram: totalmem(),
    node: process.version,
    nodeFlags: process.execArgv.filter((a) =>
      a.startsWith("--max-old-space-size"),
    ),
    poolMax: pool.options.max,
    freeDisk: disk.bavail * disk.bsize,
    cpuQuota: quota("/sys/fs/cgroup/cpu.max"),
    memoryQuota: quota("/sys/fs/cgroup/memory.max"),
    settings: await all(
      "SELECT name,setting,unit FROM pg_settings WHERE name IN ('server_version','shared_buffers','work_mem','jit','max_parallel_workers_per_gather','max_parallel_workers','shared_preload_libraries')",
    ),
    pgStatStatements: await all(
      "SELECT extversion FROM pg_extension WHERE extname='pg_stat_statements'",
    ),
    views: await all(
      "SELECT viewname,definition FROM pg_views WHERE schemaname='osu_history_dev' ORDER BY 1",
    ),
    indexes:
      await all(`SELECT schemaname,relname,indexrelname,pg_relation_size(indexrelid)::float8 bytes FROM pg_stat_user_indexes
 WHERE schemaname IN ('osu_history_dev','osu_eval','osu_catalog') OR relname='course_conflict_review' ORDER BY 1,2,3`),
    sizes: await all(
      "SELECT relname,n_live_tup FROM pg_stat_user_tables WHERE schemaname IN ('osu_history_dev','osu_eval','osu_catalog') OR relname='course_conflict_review' ORDER BY 1",
    ),
  };
}

export async function scenarios(pool, profile, before = "1272") {
  const result = [];
  const head = await latest(pool);
  assert(head?.complete);
  for (const campus of profile === "screen" ? referenceCampuses : ["COL"]) {
    const rows = (
      await pool.query(
        `SELECT subject||' '||catalog code,count(*) FILTER(WHERE campus=$1)::int n
 FROM osu_history_dev.section GROUP BY subject,catalog ORDER BY n DESC,1 LIMIT 200`,
        [campus],
      )
    ).rows;
    assert.equal(rows.length, 200);
    const codes = rows.map((r) => r.code);
    const controls = new Set(rows.filter((r) => !r.n).map((r) => r.code));
    function add(name, n, options) {
      const query = historyQuery.parse({
        campus,
        codes: codes.slice(0, n),
        ...options,
      });
      result.push({ name: campus + "-" + name, query, controls });
    }
    for (const n of ["core", "scale"].includes(profile)
      ? [200]
      : [1, 10, 50, 200])
      add("card" + n, n, { latestBefore: before });
    add("detail", 1, { detail: true });
    if (profile === "scale") add("extended", 200, { latestBefore: "1998" });
    if (!["core", "scale"].includes(profile)) {
      add("batch", 50, {});
      add("planning", 50, {
        publication: head.run_id,
        career: "UGRD",
        through: "1268",
        excludeInferred: true,
      });
    }
  }
  return result;
}

// Synthetic controls use the unmodified views and indexes, not table replacements.
// A 15-autumn, 112,500-section high-fanout campus and five regional controls.
async function synthetic(pool) {
  await pool.query(`
 BEGIN;
 SET LOCAL search_path=osu_history_dev,pg_catalog;
 INSERT INTO batch(name,manifest,summary) VALUES ('synthetic',repeat('a',64),'{}');
 INSERT INTO source(doc,kind,url,sha256,labels,batch_id)
 VALUES(1,'A_E_only','https://foia.grades.llc/schools/osu/requests/c995479e',repeat('a',64),ARRAY['A','E'],1);
 INSERT INTO section(strm,class_number,campus,subject,catalog,grade_doc,grade_total,counts,source_lines,batch_id)
 SELECT term,'777'||i,CASE WHEN i<=7500 THEN 'COL' WHEN i<=7800 THEN 'LMA'
 WHEN i<=8100 THEN 'NWK' WHEN i<=8400 THEN 'MRN' WHEN i<=8700 THEN 'MNS' ELSE 'WST' END,
 'BENCH',(2000+i%1000)::text,1,16,ARRAY[14,2],ARRAY[i],1
 FROM generate_series(1128,1268,10) term CROSS JOIN generate_series(1,8800) i;
 INSERT INTO source(doc,kind,url,sha256,eari_check,batch_id)
 SELECT term,'eari','https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=BENCH&YrQtr=12345&strm='||term,repeat('b',64),'equal',1
 FROM generate_series(1128,1268,10) term;
 INSERT INTO enrollment(campus,subject,catalog,strm,doc,row_no,basis,enrolled_sections,enrollment,batch_id)
 SELECT 'COL','BENCH',(2000+i)::text,term,term,i+1,'report_current',8,120,1
 FROM generate_series(1128,1268,10) term CROSS JOIN generate_series(0,999) i;
 UPDATE publication SET revision=revision+1;
 COMMIT`);
}

// The diagnostic copies use fresh terms and physical keys. They reuse the
// verified label dictionaries for computation only. They are not publications.
// Two later cohorts keep the same code. Further cohorts use new subjects
// to grow table size independently of each selected course's fan-out.
async function expand(pool, scale, base) {
  if (scale === 1) return;
  const disk = statfsSync(tmpdir());
  assert(
    disk.bsize * disk.bavail > 8 * 1024 ** 3,
    "Insufficient free space for scale drill",
  );
  // Bound pending FK checks to one cohort at a time. The earliest
  // generated term is 1124 + 160, beyond the verified input window.
  for (let cohort = 1; cohort < scale; cohort++) {
    const cohorts = `CROSS JOIN (SELECT 160*(1+(k-1)%4) shift,k,
 CASE WHEN k<=2 THEN '' ELSE 'Z'||k END prefix FROM (SELECT $1::int AS k) n) c WHERE strm < 1284`;
    const sections = await pool.query(
      `INSERT INTO osu_history_dev.section(strm,class_number,campus,subject,catalog,
 grade_doc,grade_total,counts,source_lines,original_strm,schedule_doc,locator,enrolled,capacity,batch_id,disputed)
 SELECT strm+c.shift, '99'||c.k||class_number,campus,c.prefix||subject,catalog,grade_doc,grade_total,
 counts,source_lines,original_strm+c.shift,schedule_doc,locator,enrolled,capacity,batch_id,disputed
 FROM osu_history_dev.section ${cohorts}`,
      [cohort],
    );
    assert.equal(sections.rowCount, base.sections);
    const enrollments = await pool.query(
      `INSERT INTO osu_history_dev.enrollment(campus,subject,catalog,strm,
 doc,row_no,basis,enrolled_sections,enrollment,capacity,open_seats,batch_id)
 SELECT campus,c.prefix||subject,catalog,strm+c.shift,doc,row_no,basis,enrolled_sections,enrollment,capacity,open_seats,batch_id
 FROM osu_history_dev.enrollment ${cohorts}`,
      [cohort],
    );
    assert.equal(enrollments.rowCount, base.enrollments);
  }
  await pool.query(
    "UPDATE osu_history_dev.publication SET revision=revision+1",
  );
}
