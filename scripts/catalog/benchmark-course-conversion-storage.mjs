/** Isolated PostgreSQL 18 storage comparison. Never connects to DATABASE_URL. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir, cpus, release } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { gzipSync, gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import pg from "pg";
import { createGuideIndex } from "../../src/lib/course-conversions/search.ts";
import { ACTIVE_CONVERSION_EDITION as edition } from "../../src/lib/course-conversions/edition.ts";
import { importEdition, readBackup } from "./course-conversion-archive.mjs";

const script = fileURLToPath(import.meta.url);
const hash = (data) => createHash("sha256").update(data).digest("hex");
const elapsed = (start) => performance.now() - start;
const fold = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const encode = (rows) =>
  Buffer.from(rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const sqlString = (s) => "'" + s.replaceAll("'", "''") + "'";
const csv = (fields) =>
  fields
    .map((v) => (v === null ? "" : '"' + String(v).replaceAll('"', '""') + '"'))
    .join(",");
const tableDefinitions = {
  packed: "edition_id integer, packed bytea NOT NULL",
  blocks:
    "gid integer, label text NOT NULL, page smallint NOT NULL, subject text NOT NULL, number text NOT NULL, title text NOT NULL, relation text NOT NULL, raw text NOT NULL, note text NOT NULL",
  links:
    "gid integer, ord integer, subject text, number text, title text, extra json",
  notes:
    "gid integer, pos smallint, subject text NOT NULL, number text NOT NULL, title text NOT NULL",
};
const keyIndexes = [
  "ALTER TABLE blocks ADD PRIMARY KEY(gid)",
  "ALTER TABLE links ADD PRIMARY KEY(gid,ord)",
  "ALTER TABLE notes ADD PRIMARY KEY(gid,pos)",
  "ALTER TABLE links ADD FOREIGN KEY(gid) REFERENCES blocks(gid)",
  "ALTER TABLE notes ADD FOREIGN KEY(gid) REFERENCES blocks(gid)",
  ...["blocks", "links", "notes"].map(
    (t) =>
      `CREATE INDEX ${t}_exact ON ${t}(lower(regexp_replace(subject,'[^A-Za-z0-9]','','g')),upper(btrim(number)),gid)`,
  ),
];

function relationalData(rows) {
  const data = { blocks: [], links: [], notes: [] };
  const seen = new Set();
  let current,
    signature,
    gid = 0;
  for (const [at, row] of rows.entries()) {
    const block = JSON.stringify([
      row.page,
      row.semester,
      row.relation,
      row.raw,
      row.note,
      row.noteReferences,
    ]);
    if (row.group !== current) {
      assert(!seen.has(row.group));
      seen.add(row.group);
      current = row.group;
      signature = block;
      gid++;
      data.blocks.push(
        csv([
          gid,
          current,
          row.page,
          row.semester.subject,
          row.semester.number,
          row.semester.title,
          row.relation,
          row.raw,
          row.note,
        ]),
      );
      for (const [pos, n] of row.noteReferences.entries())
        data.notes.push(csv([gid, pos, n.subject, n.number, n.title]));
    }
    assert.equal(block, signature);
    const q = row.quarter;
    const extra = q
      ? Object.fromEntries(
          Object.entries(q).filter(
            ([key]) => !["subject", "number", "title"].includes(key),
          ),
        )
      : {};
    data.links.push(
      csv([
        gid,
        at,
        q?.subject ?? null,
        q?.number ?? null,
        q?.title ?? null,
        Object.keys(extra).length ? JSON.stringify(extra) : null,
      ]),
    );
  }
  return data;
}
function reconstructionSQL(selected = "") {
  return `SELECT b.gid,b.label,b.page,b.subject AS ss,b.number AS sn,b.title AS st,b.relation,b.raw,b.note,
    l.ord,l.subject AS qs,l.number AS qn,l.title AS qt,l.extra,coalesce(refs.list,'[]'::json) AS refs
    FROM ${selected ? "hits JOIN blocks b USING(gid)" : "blocks b"} JOIN links l USING(gid)
    LEFT JOIN LATERAL (SELECT json_agg(json_build_object('subject',n.subject,'number',n.number,'title',n.title) ORDER BY n.pos) list
      FROM notes n WHERE n.gid=b.gid) refs ON true ORDER BY b.gid,l.ord`;
}
const lookupTable = { quarter: "links", semester: "blocks", note: "notes" };
function hitSQL(side) {
  const predicate =
    "lower(regexp_replace(subject,'[^A-Za-z0-9]','','g'))=$1 AND upper(btrim(number))=$2";
  const noteFilter =
    side === "note"
      ? ` AND NOT EXISTS(SELECT FROM blocks WHERE gid=n.gid AND ${predicate}) AND NOT EXISTS(SELECT FROM links WHERE gid=n.gid AND ${predicate})`
      : "";
  return `WITH hits AS (SELECT DISTINCT gid FROM ${lookupTable[side]} n WHERE ${predicate}${noteFilter}) ${reconstructionSQL("hits")}`;
}
function reconstruct(records) {
  return records.map((r) => ({
    group: r.label,
    page: r.page,
    quarter:
      r.qs === null
        ? null
        : { subject: r.qs, number: r.qn, title: r.qt, ...r.extra },
    semester: { subject: r.ss, number: r.sn, title: r.st },
    relation: r.relation,
    raw: r.raw,
    note: r.note,
    noteReferences: r.refs,
  }));
}
function groupOrder(a, b) {
  const numeric = (key) => key.slice(1).split("-").map(Number);
  const [ap, ag] = numeric(a),
    [bp, bg] = numeric(b);
  return ap - bp || ag - bg;
}
function matchMemory(index, spec) {
  const ids = new Set();
  for (const entry of index.byCourse.get(spec.code + ":" + spec.number) ?? []) {
    if (entry.side === spec.side && fold(entry.course.subject) === spec.code)
      for (const id of entry.groups) ids.add(id);
  }
  return [...ids].sort(groupOrder).flatMap((id) => index.groups.get(id));
}
function workload(rows) {
  const index = createGuideIndex(rows);
  const specs = [];
  for (const side of Object.keys(lookupTable)) {
    const entries = [...index.byCourse.values()]
      .flat()
      .filter((e) => e.side === side && !!e.course.subject);
    for (let i = 0; i < 12; i++) {
      const e = entries[Math.floor((i * entries.length) / 12)];
      const spec = {
        side,
        code: fold(e.course.subject),
        number: e.course.number.trim().toUpperCase(),
      };
      const evidence = matchMemory(index, spec);
      assert(evidence.length, JSON.stringify(spec));
      specs.push({ ...spec, digest: hash(encode(evidence)) });
    }
  }
  return specs;
}
function planIndexes(plan) {
  return [
    ...new Set([
      ...(plan["Index Name"] ? [plan["Index Name"]] : []),
      ...(plan.Plans ?? []).flatMap(planIndexes),
    ]),
  ];
}
async function explainLookups(db, specs) {
  const indexes = {};
  for (const side of Object.keys(lookupTable)) {
    const spec = specs.find((spec) => spec.side === side);
    const result = await db.query(
      "EXPLAIN (ANALYZE, FORMAT JSON) " + hitSQL(side),
      [spec.code, spec.number],
    );
    indexes[side] = planIndexes(result.rows[0]["QUERY PLAN"][0].Plan);
    assert(
      indexes[side].includes(lookupTable[side] + "_exact"),
      "Missing expected exact index for " + side,
    );
  }
  return indexes;
}
async function reader(storage, socket, workfile, database) {
  // Workers receive only a private Unix-socket path and always use read-only transactions.
  const pgClient = new pg.Client({
    host: socket,
    user: "benchmark",
    database,
    port: 5432,
  });
  await pgClient.connect();
  await pgClient.query("BEGIN READ ONLY");
  try {
    const specs = JSON.parse(await readFile(workfile, "utf8"));
    const vocabulary = JSON.parse(
      await readFile(
        new URL("../../data/planning/subjects.json", import.meta.url),
        "utf8",
      ),
    ).subjects;
    global.gc();
    const before = process.memoryUsage();
    const coldStart = performance.now();
    let index,
      fetchMs = null,
      decodeMs = null,
      indexMs = null;
    if (storage === "packed") {
      let start = performance.now();
      const data = (
        await pgClient.query("SELECT packed FROM packed WHERE edition_id=1")
      ).rows[0].packed;
      fetchMs = elapsed(start);
      start = performance.now();
      const jsonl = gunzipSync(data);
      assert.equal(hash(jsonl), edition.datasetSha256);
      const rows = jsonl
        .toString("utf8")
        .trimEnd()
        .split("\n")
        .map((s) => JSON.parse(s));
      decodeMs = elapsed(start);
      start = performance.now();
      index = createGuideIndex(rows, vocabulary);
      indexMs = elapsed(start);
    }
    const readExact = async (spec) =>
      storage === "packed"
        ? matchMemory(index, spec)
        : reconstruct(
            (await pgClient.query(hitSQL(spec.side), [spec.code, spec.number]))
              .rows,
          );
    const first = encode(await readExact(specs[0]));
    const coldMs = elapsed(coldStart);
    assert.equal(hash(first), specs[0].digest);
    global.gc();
    const heapDelta = process.memoryUsage().heapUsed - before.heapUsed;
    const rs = [];
    for (let cycle = 0; cycle < 6; cycle++)
      for (const spec of specs) {
        const start = performance.now();
        const body = encode(await readExact(spec));
        const ms = elapsed(start);
        assert.equal(hash(body), spec.digest, JSON.stringify(spec));
        if (cycle) rs.push(ms);
      }
    const fetchPacked = async () =>
      (await pgClient.query("SELECT packed FROM packed WHERE edition_id=1"))
        .rows[0].packed;
    const fetchRows = async () =>
      reconstruct((await pgClient.query(reconstructionSQL())).rows);
    const exportStart = performance.now();
    const exported =
      storage === "packed"
        ? gunzipSync(await fetchPacked())
        : encode(await fetchRows());
    const exportMs = elapsed(exportStart);
    assert.equal(hash(exported), edition.datasetSha256);
    const compressedStart = performance.now();
    const compressed =
      storage === "packed"
        ? await fetchPacked()
        : gzipSync(encode(await fetchRows()), { level: 9 });
    const compressedExportMs = elapsed(compressedStart);
    assert.equal(hash(compressed), edition.gzipSha256);
    return {
      coldMs,
      fetchMs,
      decodeMs,
      indexMs,
      heapDelta,
      hotMedianMs: median(rs),
      hotP95Ms: rs.toSorted((a, b) => a - b)[Math.ceil(0.95 * rs.length) - 1],
      exportMs,
      compressedExportMs,
      queries: rs.length,
    };
  } finally {
    await pgClient.end();
  }
}
async function editCost(db, storage) {
  await db.query("CHECKPOINT");
  const lsn = (await db.query("SELECT pg_current_wal_insert_lsn()::text lsn"))
    .rows[0].lsn;
  const start = performance.now();
  await db.query("BEGIN");
  if (storage === "packed") {
    const bytes = gunzipSync(
      (await db.query("SELECT packed FROM packed WHERE edition_id=1")).rows[0]
        .packed,
    );
    const end = bytes.indexOf(10),
      first = JSON.parse(bytes.subarray(0, end).toString());
    first.quarter.title += " [benchmark]";
    const changed = Buffer.concat([
      Buffer.from(JSON.stringify(first)),
      bytes.subarray(end),
    ]);
    hash(changed);
    await db.query("UPDATE packed SET packed=$1 WHERE edition_id=1", [
      gzipSync(changed, { level: 9 }),
    ]);
  } else
    await db.query(
      "UPDATE links SET title=title||' [benchmark]' WHERE gid=1 AND ord=0",
    );
  await db.query("COMMIT");
  const ms = elapsed(start);
  const wal = Number(
    (
      await db.query(
        "SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1::pg_lsn)::bigint bytes",
        [lsn],
      )
    ).rows[0].bytes,
  );
  return { ms, wal };
}
async function size(db, tables) {
  const { rows } = await db.query(
    "SELECT name,pg_total_relation_size(name::regclass)::bigint total,pg_indexes_size(name::regclass)::bigint indexes FROM unnest($1::text[]) name",
    [tables],
  );
  return {
    bytes: rows.reduce((s, r) => s + Number(r.total), 0),
    indexBytes: rows.reduce((s, r) => s + Number(r.indexes), 0),
    tables: rows.map((r) => ({
      name: r.name,
      bytes: Number(r.total),
      indexBytes: Number(r.indexes),
    })),
  };
}
async function load(db, storage, raw, directory) {
  const start = performance.now();
  const names =
    storage === "packed" ? ["packed"] : ["blocks", "links", "notes"];
  const csvData =
    storage === "packed"
      ? {
          packed: [
            csv([1, "\\x" + gzipSync(raw, { level: 9 }).toString("hex")]),
          ],
        }
      : relationalData(
          raw
            .toString("utf8")
            .trimEnd()
            .split("\n")
            .map((s) => JSON.parse(s)),
        );
  for (const name of names)
    await writeFile(
      join(directory, name + ".csv"),
      csvData[name].join("\n") + "\n",
    );
  const prepMs = elapsed(start),
    loadStart = performance.now();
  await db.query("BEGIN");
  for (const name of names) {
    await db.query(`CREATE TABLE ${name}(${tableDefinitions[name]})`);
    await db.query(
      `COPY ${name} FROM ${sqlString(join(directory, name + ".csv"))} WITH (FORMAT csv)`,
    );
  }
  await db.query("COMMIT");
  const loadMs = elapsed(loadStart),
    indexStart = performance.now();
  await db.query("BEGIN");
  for (const sql of storage === "packed"
    ? ["ALTER TABLE packed ADD PRIMARY KEY(edition_id)"]
    : keyIndexes)
    await db.query(sql);
  for (const name of names) await db.query("ANALYZE " + name);
  await db.query("COMMIT");
  return {
    prepMs,
    loadMs,
    indexMs: elapsed(indexStart),
    totalMs: elapsed(start),
    size: await size(db, names),
  };
}
async function main({ archive, output, pgBin }) {
  const files = await readBackup(archive);
  for (const [key, pin] of [
    ["pdf", "sourceSha256"],
    ["jsonl", "datasetSha256"],
    ["manifest", "manifestSha256"],
  ])
    assert.equal(hash(files[key]), edition[pin]);
  const rows = files.jsonl
    .toString("utf8")
    .trimEnd()
    .split("\n")
    .map((s) => JSON.parse(s));
  assert.equal(rows.length, 14128);
  const codeHashes = {};
  for (const path of [
    "./benchmark-course-conversion-storage.mjs",
    "../../src/lib/course-conversions/search.ts",
    "../../src/lib/search/analyzer.ts",
    "../../data/planning/subjects.json",
  ]) {
    codeHashes[path] = hash(await readFile(new URL(path, import.meta.url)));
  }
  assert.match(
    execFileSync(join(pgBin, "postgres"), ["--version"], { encoding: "utf8" }),
    /PostgreSQL\) 18\./,
  );
  const scratch = await mkdtemp(join(tmpdir(), "osu-conversion-benchmark-"));
  const socket = join(scratch, "socket"),
    dataDir = join(scratch, "pg"),
    log = join(scratch, "pg.log");
  const stats = {
    date: new Date().toISOString(),
    version: process.version,
    kernel: release(),
    cpu: cpus()[0].model,
    source: edition,
    codeHashes,
    fileBytes: {
      pdf: files.pdf.length,
      jsonl: files.jsonl.length,
      manifest: files.manifest.length,
      gzip: gzipSync(files.jsonl, { level: 9 }).length,
    },
    rows: rows.length,
    runs: [],
  };
  const specFile = join(scratch, "queries.json");
  const specs = workload(rows);
  await writeFile(specFile, JSON.stringify(specs));
  stats.keys = specs.length;
  stats.workload = specs;
  const env = {
    ...process.env,
    PGDATABASE: "postgres",
    PGUSER: "benchmark",
    PGHOST: socket,
    PGPORT: "5432",
  };
  const run = (exe, args) =>
    execFileSync(join(pgBin, exe), args, {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  await mkdir(socket, { mode: 0o700 });
  const ctl = (action) =>
    run("pg_ctl", [
      "-D",
      dataDir,
      ...(action === "start"
        ? [
            "-l",
            log,
            "-o",
            `-k ${socket} -c listen_addresses='' -c max_connections=12 -c shared_buffers=64MB -c autovacuum=off`,
          ]
        : ["-m", "fast"]),
      "-w",
      action,
    ]);
  let running = false;
  try {
    run("initdb", [
      "-D",
      dataDir,
      "--no-sync",
      "-A",
      "trust",
      "--locale=C",
      "-E",
      "UTF8",
      "-U",
      "benchmark",
    ]);
    ctl("start");
    running = true;
    for (let round = 0; round < 3; round++) {
      const database = "run_" + round,
        admin = new pg.Client({
          host: socket,
          user: "benchmark",
          database: "postgres",
          port: 5432,
        });
      await admin.connect();
      await admin.query("CREATE DATABASE " + database);
      await admin.end();
      // Each independent load and its read workers use a new database.
      const connect = async () => {
        const c = new pg.Client({
          host: socket,
          user: "benchmark",
          database,
          port: 5432,
        });
        await c.connect();
        return c;
      };
      let db = await connect();

      const runStats = {};
      try {
        const order =
          round % 2 ? ["relational", "packed"] : ["packed", "relational"];
        for (const storage of order)
          runStats[storage] = await load(db, storage, files.jsonl, scratch);
        await db.query(
          "CREATE TABLE common_edition(id integer PRIMARY KEY,source_sha text,dataset_sha text,manifest_sha text,pdf bytea,manifest json)",
        );
        await db.query(
          "INSERT INTO common_edition VALUES(1,$1,$2,$3,$4,$5::json)",
          [
            edition.sourceSha256,
            edition.datasetSha256,
            edition.manifestSha256,
            files.pdf,
            files.manifest.toString("utf8"),
          ],
        );
        runStats.common = await size(db, ["common_edition"]);
        if (!round) {
          await importEdition(db, files, edition);
          stats.actualArchive = await size(db, [
            "osu_catalog.course_conversion_edition",
          ]);
          stats.postgres = (
            await db.query(
              "SELECT current_setting('server_version') version,current_setting('fsync') fsync,current_setting('full_page_writes') full_page_writes,current_setting('synchronous_commit') synchronous_commit",
            )
          ).rows[0];
        }
        for (const storage of order) {
          await db.end();
          ctl("stop");
          running = false;
          ctl("start");
          running = true;
          db = await connect();
          const result = execFileSync(
            process.execPath,
            [
              "--expose-gc",
              script,
              "--reader",
              storage,
              socket,
              specFile,
              database,
            ],
            {
              env,
              encoding: "utf8",
            },
          );
          runStats[storage].read = JSON.parse(result);
        }
        if (!round) stats.observedIndexes = await explainLookups(db, specs);
        for (const storage of order)
          runStats[storage].edit = await editCost(db, storage);
        const editedRaw = gunzipSync(
          (await db.query("SELECT packed FROM packed WHERE edition_id=1"))
            .rows[0].packed,
        );
        assert.equal(
          hash(editedRaw),
          hash(encode(reconstruct((await db.query(reconstructionSQL())).rows))),
        );
        if (!round) {
          stats.editedSha256 = hash(editedRaw);
          stats.normalizedRows = (
            await db.query(
              "SELECT (SELECT count(*)::int FROM blocks) blocks,(SELECT count(*)::int FROM links) links,(SELECT count(*)::int FROM notes) notes",
            )
          ).rows[0];
        }
        stats.runs.push(runStats);
        console.error("Completed independent load " + (round + 1) + "/3");
      } finally {
        await db.end();
      }
    }
    stats.medians = {};
    for (const storage of ["packed", "relational"]) {
      const values = {};
      for (const field of [
        "prepMs",
        "loadMs",
        "indexMs",
        "totalMs",
        "size.bytes",
        "size.indexBytes",
        "read.coldMs",
        "read.fetchMs",
        "read.decodeMs",
        "read.indexMs",
        "read.heapDelta",
        "read.hotMedianMs",
        "read.hotP95Ms",
        "read.exportMs",
        "read.compressedExportMs",
        "edit.ms",
        "edit.wal",
      ]) {
        const numbers = stats.runs
          .map((run) =>
            field.split(".").reduce((node, key) => node[key], run[storage]),
          )
          .filter((value) => value !== null);
        if (numbers.length) values[field] = median(numbers);
      }
      stats.medians[storage] = values;
    }
    await writeFile(output, JSON.stringify(stats, null, 2) + "\n", {
      flag: "wx",
    });
  } finally {
    if (running) ctl("stop");
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--reader")
  console.log(JSON.stringify(await reader(...process.argv.slice(3))));
else {
  const { values } = parseArgs({
    options: {
      archive: { type: "string" },
      output: { type: "string" },
      "pg-bin": { type: "string" },
    },
  });
  if (!values.archive || !values.output || !values["pg-bin"])
    throw Error(
      "Use --archive BACKUP_DIRECTORY --output NEW_JSON_FILE --pg-bin POSTGRESQL_18_BIN",
    );
  await main({
    archive: resolve(values.archive),
    output: resolve(values.output),
    pgBin: resolve(values["pg-bin"]),
  });
}
