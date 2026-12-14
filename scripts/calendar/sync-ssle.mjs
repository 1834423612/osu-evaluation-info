import { existsSync } from "node:fs";
import { Pool } from "pg";
import { planningSchema } from "../../src/lib/planning/namespace.ts";
import { applyAcademicCalendar } from "./sync.mjs";
import { fetchSsleDates } from "./ssle-source.mjs";

for (const path of [".env.local", ".env"])
  if (existsSync(path)) process.loadEnvFile(path);
const apply = process.argv.includes("--apply");
const schema = planningSchema();
if (apply) {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10_000,
    max: 1,
  });
  try {
    const client = await pool.connect();
    try {
      const stats = await applyAcademicCalendar(
        client,
        schema,
        async () => ({ days: await fetchSsleDates() }),
        { ssle: true },
      );
      console.log(JSON.stringify({ schema, apply, ...stats }));
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
} else {
  console.log(JSON.stringify(await fetchSsleDates(), null, 2));
}
