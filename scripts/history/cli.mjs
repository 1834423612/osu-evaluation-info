import { spawnSync } from "node:child_process";
import { domainSchema } from "../../src/lib/user-data/namespace.ts";

const args = process.argv.slice(2);
const local = args[0] === "local";
if (local) args.shift();
const production = args.includes("--production");
if (local && production)
  throw Error("Cannot mix a sandbox and a production target.");
async function openSandbox() {
  const { startSandbox, launcherReference } =
    await import("../dev-db/start.mjs");
  return startSandbox({ referenceDump: launcherReference() });
}
const sandbox = local ? await openSandbox() : null;
const schema = domainSchema("history_section", {
  NODE_ENV: production ? "production" : "development",
});
const env = {
  ...(sandbox?.env ?? process.env),
  WAHO_HISTORY_SCHEMA: schema,
  PYTHONDONTWRITEBYTECODE: "1",
};
// libpq must never inherit service, option, host or password overrides.
for (const k of Object.keys(env))
  if (k.startsWith("PG") && !(production && k === "PGSSLROOTCERT"))
    delete env[k];
try {
  const result = spawnSync(
    env.HISTORY_PYTHON || "python3",
    ["scripts/history/import_history.py", ...args],
    { env, stdio: "inherit" },
  );
  if (result.error) console.error("Python 3.11+ with psycopg 3 required");
  process.exitCode = result.status ?? 1;
} finally {
  await sandbox?.stop();
}
