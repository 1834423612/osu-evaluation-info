import { createHash } from "node:crypto";
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { cluster } from "./cluster.mjs";

export function fingerprint() {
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
  return hash.digest("hex").slice(0, 16);
}
export async function startSandbox({ reset = false, root } = {}) {
  const pg = await cluster(root);
  try {
    const stamp = fingerprint();
    const pointer = join(pg.root, "ready-" + stamp);
    const existing =
      !reset && existsSync(pointer) ? readFileSync(pointer, "utf8") : undefined;
    const { db, name, env } = await pg.database(existing);
    try {
      if (!existing) {
        console.log("[dev] Preparing isolated data for " + stamp);
        execFileSync(process.execPath, ["scripts/dev-db/seed.mjs"], {
          env,
          stdio: "inherit",
        });
        writeFileSync(pointer + ".next", name, { mode: 0o600 });
        renameSync(pointer + ".next", pointer);
      }
      console.log("[dev] PostgreSQL 18 · local only · " + name + " · " + stamp);
    } finally {
      await db.end();
    }
    return { env, stop: pg.stop };
  } catch (error) {
    await pg.stop();
    throw error;
  }
}
