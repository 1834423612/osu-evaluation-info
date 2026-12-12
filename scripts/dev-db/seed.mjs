import { Client } from "pg";
import { validateSandbox } from "./environment.mjs";
import { scenarios, verifyScenario } from "./scenarios.mjs";

validateSandbox(process.env);
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const {
    rows: [{ local }],
  } = await db.query(
    "SELECT current_user='waho_local' AND inet_server_addr() = '127.0.0.1'::inet AND current_database()=$1 AND to_regclass('public.waho_sandbox') IS NULL AS local",
    [new URL(process.env.DATABASE_URL).pathname.slice(1)],
  );
  if (!local) throw Error("Expected a fresh, isolated dev database");
  await db.query(
    "CREATE TABLE public.waho_sandbox (created_at timestamptz DEFAULT now()); INSERT INTO public.waho_sandbox DEFAULT VALUES",
  );
  for (const { seed: section, minimum } of scenarios) {
    const { seed } = await import("./" + section + ".mjs");
    await seed(db);
    await verifyScenario(db, minimum);
    console.log("[dev] Loaded " + section);
  }
} finally {
  await db.end();
  await global.osuEvaluationPool?.end();
  for (const pool of global.osuAccountPools?.values() ?? []) await pool.end();
}
