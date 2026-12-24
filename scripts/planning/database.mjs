import { knowledgeSchemaSql } from "./knowledge/schema.mjs";
import { databaseUrl } from "../../src/lib/database-url.ts";
import { ssleRosterSchemaSql } from "./ssle-roster-schema.mjs";
import { pathwaySchemaSql } from "./pathway-schema.mjs";
import { backupConnectionEnv } from "../user-data/backup-config.mjs";
import { createHash, randomUUID } from "node:crypto";
import { publicCatalogSchema } from "../../src/lib/planning/public-catalog.ts";
import { link, open, readFile, unlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { Pool } from "pg";
import {
  planningSchema,
  planningTable,
} from "../../src/lib/planning/namespace.ts";
import { curriculumSchema } from "../../src/lib/planning/curriculum.ts";
const [action, file] = process.argv.slice(2);
const schema = planningSchema();
if (!["init", "import", "publish", "backup", "retention"].includes(action))
  throw Error(
    "Use init | import <candidate.json> | publish | backup <file> | retention; writes require --apply",
  );
if (!process.argv.includes("--apply")) {
  console.log(
    JSON.stringify({
      action,
      schema,
      apply: false,
      retention: "Keep all versions; no automatic deletion",
    }),
  );
  process.exit(0);
}
if (action === "retention") throw Error("No automatic deletion policy");
const connectionString = process.env.PLANNING_DATABASE_URL || databaseUrl();
if (!connectionString)
  throw Error("Configure DATABASE_URL or PLANNING_DATABASE_URL");
if (action === "backup") {
  if (!file || file.startsWith("--")) throw Error("Backup output required");
  if (schema.startsWith("osu_planning_reference_"))
    throw Error("The reference edition has its own release archive");
  // libpq expects individual fields in its environment. Do not pass a URI
  // in PGDATABASE, credentials in argv, or inherited service/proxy settings.
  const env = {
    PATH: process.env.PATH,
    LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
    SystemRoot: process.env.SystemRoot,
    ...backupConnectionEnv(connectionString),
    PGAPPNAME: "waho-planning-backup",
  };
  const temporary = file + "." + randomUUID() + ".partial";
  const output = await open(temporary, "wx", 0o600);
  try {
    try {
      const dump = spawnSync(
        "pg_dump",
        [
          "--no-password",
          "--format=custom",
          "--strict-names",
          "--schema=" + schema,
        ],
        { env, stdio: ["ignore", output.fd, "ignore"] },
      );
      if (dump.status !== 0) throw Error("Planning backup failed");
      await output.sync();
    } finally {
      await output.close();
    }
    const check = spawnSync(
      "pg_restore",
      [
        "--exit-on-error",
        "--file=" + (process.platform === "win32" ? "NUL" : "/dev/null"),
        temporary,
      ],
      { env, stdio: "ignore" },
    );
    if (check.status !== 0) throw Error("Planning archive verification failed");
    // Publish only a complete archive and never replace an existing path.
    await link(temporary, file);
  } finally {
    await unlink(temporary);
  }
  process.exit(0);
}
const pool = new Pool({
  connectionString,
  max: 1,
});
const client = await pool.connect().catch(() => {
  throw Error("Planning database connection failed");
});
try {
  await client.query("BEGIN");
  if (action === "init") {
    const sql = (
      await readFile(
        new URL("../../db/schemas/planning.sql", import.meta.url),
        "utf8",
      )
    ).replaceAll("osu_planning", '"' + schema + '"');
    await client.query(sql + "\n" + (await ssleRosterSchemaSql(schema)));
    await client.query(await pathwaySchemaSql());
    if (schema === "osu_planning_dev") {
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query(await knowledgeSchemaSql());
    }
  } else if (action === "publish") {
    const read = async (name) =>
      JSON.parse(
        await readFile(
          new URL(`../../data/planning/${name}.json`, import.meta.url),
          "utf8",
        ),
      );
    const [directory, curricula, subjects, sources] = await Promise.all([
      read("directory"),
      read("curricula"),
      read("subjects"),
      read("sample-sources"),
    ]);
    const catalog = publicCatalogSchema.parse({
      schemaVersion: 1,
      directory,
      curricula,
      subjects: subjects.subjects,
      sources: sources.sources,
    });
    const payload = JSON.stringify(catalog);
    const id = createHash("sha256").update(payload).digest("hex");
    await client.query(
      `INSERT INTO ${planningTable("catalog_release")} (id,catalog) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [id, payload],
    );
    console.log(
      JSON.stringify({
        templates: catalog.curricula.length,
        programs: catalog.directory.programs.length,
        documents: catalog.directory.documents.length,
        release: id,
      }),
    );
  } else {
    const candidate = curriculumSchema.parse(
      JSON.parse(await readFile(file, "utf8")),
    );
    const s = candidate.source;
    const sourceId = s.sha256 + ":" + s.url;
    await client.query(
      `INSERT INTO ${planningTable("source_document")} (id,source_url,sha256,fetched_at,validated_at,media_type) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      [sourceId, s.url, s.sha256, s.fetchedAt, s.validatedAt, s.mediaType],
    );
    await client.query(
      `INSERT INTO ${planningTable("curriculum_version")} (id,source_id,document_kind,program,specialization,campus,ge_system,version,applicable_from,applicable_until,evidence,curriculum,review_status,reviewed_at,reviewer,publication_status,plan_scope,academic_year) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) ON CONFLICT DO NOTHING`,
      [
        candidate.id,
        sourceId,
        candidate.documentKind,
        candidate.program,
        candidate.specialization,
        candidate.campus,
        candidate.geSystem,
        candidate.version,
        candidate.applicableFrom,
        candidate.applicableUntil,
        JSON.stringify(candidate.evidence),
        JSON.stringify(candidate.semesters),
        candidate.reviewStatus,
        candidate.reviewedAt,
        candidate.reviewer,
        candidate.publicationStatus,
        candidate.planScope,
        candidate.academicYear,
      ],
    );
  }
  await client.query("COMMIT");
  console.log(JSON.stringify({ action, schema, committed: true }));
} catch (error) {
  await client.query("ROLLBACK");
  console.error(error.code ?? error.name);
  throw Error("Planning database action failed; transaction rolled back");
} finally {
  client.release();
  await pool.end();
}
