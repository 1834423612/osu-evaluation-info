import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import { planningSchema } from "../../src/lib/planning/namespace.ts";
import { fetchSsleRoster } from "./ssle-roster-source.mjs";
import { applySsleRoster, prepareSsleRoster } from "./ssle-roster-archive.mjs";

const {
  values: { apply },
} = parseArgs({ options: { apply: { type: "boolean", default: false } } });
for (const path of [".env.local", ".env"])
  if (existsSync(path)) process.loadEnvFile(path);
const schema = planningSchema();
if (apply) {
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
      console.log(
        JSON.stringify({
          schema,
          apply,
          ...(await applySsleRoster(client, schema, fetchSsleRoster)),
        }),
      );
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
} else {
  const { metadata, rowCount, snapshotId } = prepareSsleRoster(
    await fetchSsleRoster(),
  );
  console.log(
    JSON.stringify({
      schema,
      apply,
      term: metadata.term,
      accurateAsOf: metadata.accurateAsOf,
      rowCount,
      partitions: metadata.partitions.length,
      snapshotId,
    }),
  );
}
