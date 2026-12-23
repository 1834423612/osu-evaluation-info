import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import { planningSchema } from "../../src/lib/planning/namespace.ts";
import {
  fetchSsleRoster,
  noPublishedSsleRoster,
  skippedSsleRoster,
  pendingSsleCalendar,
} from "./ssle-roster-source.mjs";
import { applySsleRoster, prepareSsleRoster } from "./ssle-roster-archive.mjs";

const {
  values: { apply },
} = parseArgs({ options: { apply: { type: "boolean", default: false } } });
if (apply)
  for (const path of [".env.local", ".env"])
    if (existsSync(path)) process.loadEnvFile(path);
const schema = planningSchema();

async function archive() {
  const connectionString =
    process.env.PLANNING_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString)
    throw Error("Configure PLANNING_DATABASE_URL or DATABASE_URL");
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 10_000,
    max: 1,
  });
  try {
    const client = await pool.connect();
    try {
      return await applySsleRoster(client, schema, fetchSsleRoster);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

async function preview() {
  const roster = await fetchSsleRoster();
  if (skippedSsleRoster(roster)) return roster;
  const { metadata, rowCount, snapshotId } = prepareSsleRoster(roster);
  return {
    term: metadata.term,
    accurateAsOf: metadata.accurateAsOf,
    rowCount,
    partitions: metadata.partitions.length,
    snapshotId,
  };
}

const result = await (apply ? archive() : preview());
console.log(JSON.stringify({ schema, apply, ...result }));
if (result === noPublishedSsleRoster && process.env.GITHUB_ACTIONS === "true")
  console.warn(
    "::warning::The Registrar lists no SSLE campuses or departments outside the published survey period. Skipped without changing the archive.",
  );
if (result === pendingSsleCalendar && process.env.GITHUB_ACTIONS === "true")
  console.warn(
    "::warning::The roster has future activation dates beyond the published survey calendar. Retaining the previous archive until a term is verified.",
  );
