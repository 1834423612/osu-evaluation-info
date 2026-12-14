import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { isAbsolute } from "node:path";
import { readFileSync, statSync } from "node:fs";

const schema = "osu_planning_reference_20261212";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const release =
  "688ab94eed7228a3a8ed12dac40420245b60c749b72b00daa4f730377bbba487";
// Sorted {table_name: row_count} from the independently validated release02 manifest.
const countsDigest =
  "30cdc9d79a9a375887824eb4f53b46ace2bea84c7a85eb2f63066eb35a18fabc";

export function readReferenceDump(path) {
  if (!path) return null;
  const invalid = new Error(
    "WAHO_PLANNING_REFERENCE_DUMP must be an absolute path to the verified release02 dump (SHA-256 " +
      release +
      ").",
  );
  if (!isAbsolute(path)) throw invalid;
  const file = statSync(path, { throwIfNoEntry: false });
  if (!file?.isFile() || file.size !== 42201577) throw invalid;
  const bytes = readFileSync(path);
  if (sha256(bytes) !== release) throw invalid;
  // pg_restore consumes these very bytes. A later replacement of the file is irrelevant.
  return { bytes, release };
}

async function complete(db) {
  const { rows } = await db.query(
    'SELECT relname, relkind FROM pg_catalog.pg_class WHERE relnamespace=to_regnamespace($1) ORDER BY relname COLLATE "C"',
    [schema],
  );
  const tables = rows.filter((r) => r.relkind === "r").map((r) => r.relname);
  if (
    tables.length !== 83 ||
    !tables.includes("edition") ||
    tables.some((name) => !/^[a-z_]+$/.test(name)) ||
    rows.filter((r) => r.relkind === "v").length !== 68 ||
    rows.filter((r) => r.relkind === "i").length !== 150
  )
    return false;
  const functions = await db.query(
    "SELECT count(*)::int AS n FROM pg_catalog.pg_proc WHERE pronamespace=to_regnamespace($1)",
    [schema],
  );
  if (functions.rows[0].n !== 3) return false;
  const edition = await db.query(
    "SELECT id, directory_total, directory_published, assembled_at = TIMESTAMPTZ '2026-12-13 06:43:35.524504+00' AS expected FROM " +
      schema +
      ".edition",
  );
  const e = edition.rows[0];
  if (
    edition.rowCount !== 1 ||
    e.id !== "osu-ref-20261212" ||
    e.directory_total !== 784 ||
    e.directory_published !== 2111 ||
    !e.expected
  )
    return false;
  const counts = await db.query(
    "SELECT " +
      tables
        .map(
          (name) =>
            "(SELECT count(*)::int FROM " +
            schema +
            '."' +
            name +
            '") AS "' +
            name +
            '"',
        )
        .join(","),
  );
  return sha256(JSON.stringify(counts.rows[0])) === countsDigest;
}

// Only the local cluster manager creates this connection and its private socket.
export async function ensureReference(db, archive, directory) {
  if (
    !/^\/tmp\/waho-ref-[a-zA-Z0-9]{6}$/.test(db.host) ||
    !/^waho_[0-9a-f]{12}$/.test(db.database) ||
    db.user !== "waho_local" ||
    sha256(archive.bytes) !== release
  )
    throw Error("Unverified planning sandbox");
  const {
    rows: [{ local }],
  } = await db.query(
    `SELECT inet_server_addr() IS NULL AND current_user='waho_local'
    AND current_database()=$1 AND current_setting('unix_socket_directories')=$2
    AND current_setting('data_directory')=$3 AND current_setting('server_version_num')::int / 10000=18
    AND EXISTS (SELECT FROM public.waho_sandbox) AS local`,
    [db.database, db.host, directory],
  );
  if (!local)
    throw Error(
      "Expected the managed PostgreSQL 18 sandbox on its private socket",
    );
  if (!(await complete(db))) {
    // --schema only selects the contents, so create the namespace explicitly.
    await db.query("CREATE SCHEMA IF NOT EXISTS " + schema);
    console.log("[dev] Restoring verified local planning reference release02");
    const restore = spawnSync(
      "pg_restore",
      [
        "--host=" + db.host,
        "--port=" + db.port,
        "--username=waho_local",
        "--dbname=" + db.database,
        "--no-password",
        "--schema=" + schema,
        "--single-transaction",
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
        "--exit-on-error",
      ],
      {
        input: archive.bytes,
        stdio: ["pipe", "ignore", "pipe"],
        env: {
          PATH: process.env.PATH,
          LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
          HOME: db.host,
          PGPASSWORD: db.password,
          PGCONNECT_TIMEOUT: "5",
        },
      },
    );
    if (restore.status !== 0)
      throw Error(
        "Planning reference restore failed. Check pg_restore 18, free space, and dependencies on the reference schema. The sandbox was not published.",
        { cause: restore.error },
      );
    if (!(await complete(db)))
      throw Error("Incomplete planning reference after restore");
  }
  console.log(
    "[dev] Verified osu-ref-20261212 release02 · 83 tables · 784 programs · 2111 versions",
  );
}
