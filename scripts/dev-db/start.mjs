import { createHash, randomUUID } from "node:crypto";
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { readReferenceDump } from "./planning-reference.mjs";
import { cluster, storage } from "./cluster.mjs";

export function fingerprint(release) {
  const hash = createHash("sha256");
  for (const folder of [
    "db/migrations",
    "db/schemas",
    "scripts/dev-db",
    "scripts/user-data",
  ]) {
    for (const name of readdirSync(folder, { recursive: true }).sort()) {
      if (
        name.endsWith(".sql") ||
        (name.endsWith(".mjs") &&
          ![
            "preview.mjs",
            "login.mjs",
            "prepare.mjs",
            "cluster.mjs",
            "start.mjs",
          ].includes(name))
      ) {
        hash
          .update(folder + "/" + name + "\0")
          .update(readFileSync(join(folder, name)));
      }
    }
  }
  for (const artifact of ["details", "index", "transfers"]) {
    const path = "data/planning/pathway-" + artifact + ".json";
    hash.update(path + "\0").update(readFileSync(path));
  }
  const substitutions = "data/planning/pathway-substitutions.jsonl";
  hash.update(substitutions + "\0").update(readFileSync(substitutions));
  if (release) hash.update("\0reference:" + release);
  return hash.digest("hex").slice(0, 16);
}
// Only the interactive development launchers read this per-checkout choice.
// Tests with an explicit temporary root and non-dev runtimes ignore it.
export function launcherReference(root = storage, env = process.env) {
  if (env.WAHO_PLANNING_REFERENCE_DUMP !== undefined)
    return env.WAHO_PLANNING_REFERENCE_DUMP;
  const path = join(root, "reference-default.json");
  if (!existsSync(path)) return "";
  const saved = JSON.parse(readFileSync(path, "utf8"));
  if (typeof saved.dump !== "string")
    throw Error(
      "Invalid local reference preference. Run pnpm dev:db --default-synthetic to reset it.",
    );
  return saved.dump;
}

// A reference restore needs its own private socket. Preparing it must not
// interrupt a running synthetic sandbox (or vice versa). Explicit temporary
// roots remain self-contained and ignore all per-checkout choices.
export function launcherRoots(root = storage) {
  return [root, join(root, "synthetic"), join(root, "reference")];
}

export function modeRoot(root, stamp, reference) {
  if (!/^[0-9a-f]{16}$/.test(stamp)) throw Error("Invalid DEV generation");
  // Reuse an existing pointer from before the split, including local edits.
  return existsSync(join(root, "ready-" + stamp))
    ? root
    : launcherRoots(root)[reference ? 2 : 1];
}

export async function startSandbox({
  reset = false,
  rememberReference = false,
  root,
  referenceDump = process.env.WAHO_PLANNING_REFERENCE_DUMP,
} = {}) {
  const archive = readReferenceDump(referenceDump);
  const stamp = fingerprint(archive?.release);
  const pg = await cluster(root ?? modeRoot(storage, stamp, !!archive), {
    reference: Boolean(archive),
  });
  try {
    const pointer = join(pg.root, "ready-" + stamp);
    const existing =
      !reset && existsSync(pointer) ? readFileSync(pointer, "utf8") : undefined;
    const { db, name, env, restoreReference } = await pg.database(existing);
    try {
      if (!existing) {
        console.log("[dev] Preparing isolated data for " + stamp);
        await db.query(
          "CREATE TABLE public.waho_sandbox (created_at timestamptz NOT NULL DEFAULT now(), generation text NOT NULL)",
        );
        await db.query(
          "INSERT INTO public.waho_sandbox (generation) VALUES ($1)",
          [stamp],
        );
      }
      // A misplaced pointer must never install the opt-in schema into a
      // different generation, even if that database is another local sandbox.
      const marker = await db.query(
        "SELECT generation FROM public.waho_sandbox",
      );
      if (marker.rowCount !== 1 || marker.rows[0].generation !== stamp)
        throw Error("Sandbox generation mismatch. Check the local ready file.");
      if (archive) await restoreReference(archive);
      if (!existing) {
        // The catalog and planning fixtures can now resolve the exact verified
        // identifiers. Keep the archive path out of the seed and application.
        execFileSync(process.execPath, ["scripts/dev-db/seed.mjs", stamp], {
          env: {
            ...env,
            WAHO_DEV_REFERENCE_MODE: archive ? "archive" : "synthetic",
          },
          stdio: "inherit",
        });
        writeFileSync(pointer + ".next", name, { mode: 0o600 });
        renameSync(pointer + ".next", pointer);
      }
      if (rememberReference) {
        const choice = join(root ?? storage, "reference-default.json");
        const temp = choice + "." + randomUUID();
        writeFileSync(
          temp,
          JSON.stringify({ dump: referenceDump ?? "" }) + "\n",
          { mode: 0o600, flag: "wx" },
        );
        renameSync(temp, choice);
        console.log(
          "[dev] Saved checkout default · " +
            (archive ? "release02" : "synthetic"),
        );
      }
      console.log("[dev] PostgreSQL 18 · local only · " + name + " · " + stamp);
    } finally {
      await db.end();
    }
    return {
      env: {
        ...env,
        NEXT_PUBLIC_WAHO_REFERENCE_SOURCE: archive ? "archive" : "synthetic",
      },
      stop: pg.stop,
    };
  } catch (error) {
    await pg.stop();
    throw error;
  }
}
