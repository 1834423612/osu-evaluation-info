import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFile, writeFile, mkdir, rm, rmdir } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import pg from "pg";
import { loadCatalogEnvironment } from "./database.mjs";

const table = "osu_catalog.course_conversion_edition";
const schema = new URL(
  "../../db/schemas/course-conversion-archive.sql",
  import.meta.url,
);
const checksum = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fileNames = {
  pdf: "source.pdf",
  jsonl: "quarter-semester.jsonl",
  manifest: "manifest.json",
};

function checkPins(pins) {
  for (const key of ["sourceSha256", "datasetSha256", "manifestSha256"])
    if (!/^[a-f0-9]{64}$/.test(pins[key] ?? ""))
      throw Error("Expected a lowercase SHA-256 for " + key);
}

function verifyFiles(files, pins) {
  checkPins(pins);
  const { pdf, jsonl, manifest } = files;
  for (const [key, data] of [
    ["sourceSha256", pdf],
    ["datasetSha256", jsonl],
    ["manifestSha256", manifest],
  ])
    if (checksum(data) !== pins[key])
      throw Error("Archive digest mismatch: " + key);
  if (
    !pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
    !/%%EOF\s*$/.test(pdf.subarray(-1024).toString("latin1"))
  )
    throw Error("Invalid source PDF");
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  const metadata = JSON.parse(utf8.decode(manifest));
  if (
    metadata.schemaVersion !== 1 ||
    metadata.sourceSha256 !== pins.sourceSha256 ||
    metadata.datasetSha256 !== pins.datasetSha256
  )
    throw Error("Manifest version or edition digests do not match");
  if (!Number.isSafeInteger(metadata.pageCount) || metadata.pageCount < 1)
    throw Error("Invalid manifest page count");
  const groups = new Set();
  const text = utf8.decode(jsonl);
  const lines = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
  for (const line of lines) {
    const row = JSON.parse(line);
    if (
      typeof row.group !== "string" ||
      !row.group ||
      !Number.isSafeInteger(row.page) ||
      row.page < 1 ||
      row.page > metadata.pageCount
    )
      throw Error("Invalid JSONL group or page");
    groups.add(row.group);
  }
  if (lines.length !== metadata.rowCount || groups.size !== metadata.groupCount)
    throw Error("Manifest row or group count does not match JSONL");
  return {
    ...pins,
    sourceBytes: pdf.byteLength,
    datasetBytes: jsonl.byteLength,
    rows: lines.length,
    groups: groups.size,
    pages: metadata.pageCount,
  };
}

export async function readEdition(db, pins) {
  checkPins(pins);
  const result = await db.query(
    `SELECT source_pdf,dataset_gzip,manifest::text AS manifest_text,manifest_sha256,dataset_bytes FROM ${table}
    WHERE source_sha256=$1 AND dataset_sha256=$2`,
    [pins.sourceSha256, pins.datasetSha256],
  );
  const row = result.rows[0];
  if (!row) throw Error("Requested archive edition is missing");
  if (row.manifest_sha256 !== pins.manifestSha256)
    throw Error("Existing edition has a different manifest digest");
  const files = {
    pdf: Buffer.from(row.source_pdf),
    jsonl: gunzipSync(row.dataset_gzip, { maxOutputLength: row.dataset_bytes }),
    manifest: Buffer.from(row.manifest_text, "utf8"),
  };
  if (files.jsonl.length !== row.dataset_bytes)
    throw Error("Archived dataset size mismatch");
  const stats = verifyFiles(files, pins);
  return { ...files, stats, gzipBytes: row.dataset_gzip.byteLength };
}

export async function importEdition(db, files, pins) {
  verifyFiles(files, pins);
  const sql = await readFile(schema, "utf8");
  await db.query("BEGIN");
  try {
    await db.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('osu_catalog.course_conversion_edition',0))",
    );
    const installed = (
      await db.query(
        "SELECT to_regclass('osu_catalog.course_conversion_edition') IS NOT NULL AS installed",
      )
    ).rows[0].installed;
    if (!installed) {
      // PGlite and node-postgres both support a simple (multi-statement) SQL command.
      if (typeof db.exec === "function") await db.exec(sql);
      else await db.query(sql);
    }
    const key = [pins.sourceSha256, pins.datasetSha256];
    const existing = (
      await db.query(
        `SELECT manifest_sha256 FROM ${table} WHERE source_sha256=$1 AND dataset_sha256=$2`,
        key,
      )
    ).rows[0];
    if (existing && existing.manifest_sha256 !== pins.manifestSha256)
      throw Error("Existing edition has a different manifest digest");
    if (!existing)
      await db.query(
        `INSERT INTO ${table}(source_sha256,dataset_sha256,manifest_sha256,source_pdf,dataset_gzip,manifest,source_bytes,dataset_bytes)
        VALUES($1,$2,$3,$4,$5,$6::json,$7,$8)`,
        [
          ...key,
          pins.manifestSha256,
          files.pdf,
          gzipSync(files.jsonl, { level: 9 }),
          files.manifest.toString("utf8"),
          files.pdf.length,
          files.jsonl.length,
        ],
      );
    const { stats, gzipBytes } = await readEdition(db, pins);
    await db.query("COMMIT");
    return { status: existing ? "existing" : "inserted", ...stats, gzipBytes };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function readFiles(paths) {
  const entries = await Promise.all(
    Object.entries(paths).map(async ([key, file]) => [
      key,
      await readFile(file),
    ]),
  );
  return Object.fromEntries(entries);
}
export function readBackup(directory) {
  return readFiles(
    Object.fromEntries(
      Object.entries(fileNames).map(([key, name]) => [
        key,
        join(directory, name),
      ]),
    ),
  );
}

export async function backupEdition(db, pins, directory) {
  const { pdf, jsonl, manifest, stats } = await readEdition(db, pins);
  const target = resolve(directory),
    parent = dirname(target);
  await mkdir(parent, { recursive: true });
  // Reserve the destination before writing. A second backup cannot replace it.
  await mkdir(target, { mode: 0o700 });
  try {
    for (const [key, data] of Object.entries({ pdf, jsonl, manifest }))
      await writeFile(join(target, fileNames[key]), data, {
        flag: "wx",
        mode: 0o600,
      });
    return { status: "backed-up", ...stats };
  } catch (error) {
    // Only the new directory created by this call contains these backup files.
    for (const name of Object.values(fileNames))
      await rm(join(target, name), { force: true });
    await rmdir(target).catch(() => {});
    throw error;
  }
}

const help = `Usage: node scripts/catalog/course-conversion-archive.mjs COMMAND --source-sha256 HEX --dataset-sha256 HEX --manifest-sha256 HEX [--production]
  import  --pdf SOURCE.pdf --jsonl DATA.jsonl --manifest MANIFEST.json
  verify
  backup  --directory NEW_DIRECTORY
  restore --directory BACKUP_DIRECTORY
Reads the named edition. import and restore require --production for DATABASE_URL or a dedicated COURSE_CONVERSION_DEV_DATABASE_URL.`;

export function archiveDatabaseUrl(command, production, env = process.env) {
  if (!production && env.COURSE_CONVERSION_DEV_DATABASE_URL)
    return env.COURSE_CONVERSION_DEV_DATABASE_URL;
  if (!production && ["import", "restore"].includes(command))
    throw Error(
      "Set COURSE_CONVERSION_DEV_DATABASE_URL for a development write, or use --production for the shared catalog",
    );
  if (!env.DATABASE_URL) throw Error("DATABASE_URL is required");
  return env.DATABASE_URL;
}

async function main(args) {
  if (args.includes("--help")) {
    console.log(help);
    return;
  }
  const [command, ...flags] = args;
  if (!["import", "verify", "backup", "restore"].includes(command))
    throw Error(help);
  const options = Object.fromEntries(
    [
      "source-sha256",
      "dataset-sha256",
      "manifest-sha256",
      ...(command === "import"
        ? ["pdf", "jsonl", "manifest"]
        : ["backup", "restore"].includes(command)
          ? ["directory"]
          : []),
    ].map((key) => [key, { type: "string" }]),
  );
  options.production = { type: "boolean", default: false };
  const { values } = parseArgs({ args: flags, options, strict: true });
  const pins = {
    sourceSha256: values["source-sha256"],
    datasetSha256: values["dataset-sha256"],
    manifestSha256: values["manifest-sha256"],
  };
  checkPins(pins);
  if (
    command === "import" &&
    (!values.pdf || !values.jsonl || !values.manifest)
  )
    throw Error(help);
  if (["backup", "restore"].includes(command) && !values.directory)
    throw Error(help);
  loadCatalogEnvironment();
  const url = archiveDatabaseUrl(command, values.production);
  const db = new pg.Client({
    connectionString: url,
    application_name: "osu-course-conversion-archive",
    connectionTimeoutMillis: 10000,
    statement_timeout: 90000,
    lock_timeout: 10000,
  });
  try {
    await db.connect();
    let result;
    if (command === "import" || command === "restore") {
      const files =
        command === "restore"
          ? await readBackup(values.directory)
          : await readFiles({
              pdf: values.pdf,
              jsonl: values.jsonl,
              manifest: values.manifest,
            });
      result = await importEdition(db, files, pins);
    } else {
      await db.query("BEGIN READ ONLY");
      if (command === "backup")
        result = await backupEdition(db, pins, values.directory);
      else {
        const { stats, gzipBytes } = await readEdition(db, pins);
        result = { status: "verified", ...stats, gzipBytes };
      }
      await db.query("COMMIT");
    }
    console.log(JSON.stringify(result));
  } finally {
    await db.end();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    // PostgreSQL details can contain a complete binary row; print only the
    // primary message, and never include connection strings or data payloads.
    console.error(
      String(error.message)
        .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[database]")
        .slice(0, 600),
    );
    process.exitCode = 1;
  }
}
