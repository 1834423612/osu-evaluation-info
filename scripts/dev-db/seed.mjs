import { Client } from "pg";
import { validateSandbox } from "./environment.mjs";
import { scenarios, verifyScenario } from "./scenarios.mjs";
import { seedPublications } from "./publication.mjs";

validateSandbox(process.env);
const generation = process.argv[2];
if (!/^[a-f0-9]{16}$/.test(generation ?? ""))
  throw Error("Run the development launcher to seed an isolated generation.");
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const mode = process.env.WAHO_DEV_REFERENCE_MODE;
  if (mode !== "synthetic" && mode !== "archive")
    throw Error("Missing sandbox reference mode");
  const {
    rows: [{ local }],
  } = await db.query(
    `SELECT current_user='waho_local' AND inet_server_addr() = '127.0.0.1'::inet
      AND current_database()=$1
      AND (SELECT count(*)=1 AND bool_and(generation=$2) FROM public.waho_sandbox)
      AND to_regnamespace('osu_catalog') IS NULL
      AND to_regnamespace('osu_identity_dev') IS NULL
      AND (to_regnamespace('osu_planning_reference_20261212') IS NOT NULL)=$3 AS local`,
    [
      new URL(process.env.DATABASE_URL).pathname.slice(1),
      generation,
      mode === "archive",
    ],
  );
  if (!local) throw Error("Expected a fresh, isolated dev database");
  for (const { seed: section, minimum } of scenarios) {
    const { seed } = await import("./" + section + ".mjs");
    await seed(db);
    await verifyScenario(db, minimum);
    console.log("[dev] Loaded " + section);
  }
  await seedPublications(db);
  await verifyScenario(db, {
    "osu_identity_dev.publication_event": 100,
    "osu_identity_dev.publication_geo": 3,
  });
  console.log(
    "[dev] Loaded synthetic publication evidence (no external calls)",
  );
} finally {
  await db.end();
  await global.osuEvaluationPool?.end();
  for (const pool of global.osuAccountPools?.values() ?? []) await pool.end();
}
