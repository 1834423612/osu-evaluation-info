import { open } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_ACADEMIC_GLOSSARY,
  MAX_GLOSSARY_BYTES,
  validateGlossaryEntries,
} from "../../src/lib/translation/glossary.ts";
import { createAcademicGlossaryStore } from "../../src/lib/translation/glossary-store.ts";
import { createTranslationStatePool } from "../../src/lib/translation/postgres-state.ts";

/** Local files only; validate the entire replacement before acquiring any write transaction. */
export async function runGlossaryCommand(args, store) {
  const [command = "show", file, ...rest] = args;
  if (
    rest.length ||
    !["seed", "show", "validate", "apply"].includes(command) ||
    (["validate", "apply"].includes(command) ? !file : Boolean(file))
  )
    throw Error(
      "Usage: glossary.mjs seed | show | validate <local.json> | apply <local.json>",
    );
  if (command === "seed") return DEFAULT_ACADEMIC_GLOSSARY;
  if (command === "show") return store.read();
  const handle = await open(file, "r");
  let payload;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_GLOSSARY_BYTES + 2048)
      throw Error("Academic glossary file exceeds its byte budget.");
    payload = JSON.parse(await handle.readFile("utf8"));
  } finally {
    await handle.close();
  }
  if (
    !payload ||
    !Number.isSafeInteger(payload.revision) ||
    payload.revision < 0
  )
    throw Error("Academic glossary JSON must include the exported revision.");
  const entries = validateGlossaryEntries(payload.entries);
  return command === "validate"
    ? { valid: true, revision: payload.revision, terms: entries.length }
    : store.replace(entries, payload.revision);
}

async function main() {
  let pool;
  try {
    const args = process.argv.slice(2);
    if (!["seed", "validate"].includes(args[0])) {
      if (!process.env.DATABASE_URL?.trim())
        throw Error(
          "DATABASE_URL is required for live glossary reads and updates.",
        );
      pool = createTranslationStatePool();
    }
    const result = await runGlossaryCommand(
      args,
      pool ? createAcademicGlossaryStore(pool) : null,
    );
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(
      error.code
        ? `Academic glossary command failed (${error.code}).`
        : error.message,
    );
    process.exitCode = 1;
  } finally {
    await pool?.end().catch(() => undefined);
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await main();
