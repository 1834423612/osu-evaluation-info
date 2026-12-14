import { randomBytes, createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  readFileSync,
  writeFileSync,
  realpathSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { activePostgres } from "../dev-session.mjs";
import { ensureReference } from "./planning-reference.mjs";
import EmbeddedPostgres from "embedded-postgres";
import { sandboxEnvironment } from "./environment.mjs";

const id = createHash("sha256")
  .update(realpathSync("."))
  .digest("hex")
  .slice(0, 16);
export const storage = join(
  homedir(),
  ".local",
  "share",
  "osu-eval",
  id,
  "pg18",
);

async function freePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export async function cluster(root = storage, { reference = false } = {}) {
  if (process.env.NODE_ENV === "production") throw Error("Local dev only");
  if (!reference) return startCluster(root, "");
  if (process.platform === "win32")
    throw Error("Use Linux or WSL for a local reference restore.");
  const socket = mkdtempSync("/tmp/waho-ref-");
  try {
    const pg = await startCluster(root, socket);
    return {
      ...pg,
      stop: async () => {
        await pg.stop();
        rmdirSync(socket);
      },
    };
  } catch (error) {
    rmdirSync(socket);
    throw error;
  }
}
async function startCluster(root, socket) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const credentials = join(root, "credentials.json");
  if (!existsSync(credentials))
    writeFileSync(
      credentials,
      JSON.stringify({
        password: randomBytes(32).toString("hex"),
        secret: randomBytes(32).toString("hex"),
      }),
      { flag: "wx", mode: 0o600 },
    );
  const { password, secret } = JSON.parse(readFileSync(credentials, "utf8"));
  const port = await freePort();
  const databaseDir = join(root, "data");
  let locked = false;
  const server = new EmbeddedPostgres({
    databaseDir,
    user: "waho_local",
    password,
    port,
    persistent: true,
    authMethod: "scram-sha-256",
    autoRehydrateSymlinks: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: [
      "-h",
      "127.0.0.1",
      "-c",
      "unix_socket_directories=" + socket,
      "-c",
      "timezone=America/New_York",
    ],
    onLog: (message) => {
      if (
        message.includes("postmaster.pid") &&
        message.includes("already exists")
      )
        locked = true;
    },
    onError: () => {},
  });
  if (!existsSync(join(databaseDir, "PG_VERSION"))) {
    const mask = process.umask(0o077);
    try {
      await server.initialise();
    } finally {
      process.umask(mask);
    }
  }
  try {
    await server.start();
  } catch (error) {
    // The embedded driver rejects with undefined on a PostgreSQL startup exit.
    // Let PostgreSQL arbitrate stale locks and handle concurrent first starts.
    const pid = activePostgres(databaseDir);
    if (locked || pid) {
      throw Error(
        `Local PostgreSQL is already running${pid ? " (PID " + pid + ")" : ""}. Stop the other pnpm dev or dev:db process in this checkout before retrying. No data was changed.`,
      );
    }
    throw (
      error ??
      Error(
        "Local PostgreSQL exited before becoming ready. Check disk space and permissions for the local dev data directory.",
      )
    );
  }
  const stop = async () => {
    if (server.process?.exitCode === null && !server.process.signalCode)
      await server.stop();
  };
  return {
    stop,
    root,
    async database(existing) {
      const name = existing ?? "waho_" + randomBytes(6).toString("hex");
      if (!/^waho_[0-9a-f]{12}$/.test(name))
        throw Error("Invalid sandbox database pointer");
      const env = sandboxEnvironment({ port, password, secret, name });
      if (!existing) {
        const admin = server.getPgClient("postgres", "127.0.0.1");
        try {
          await admin.connect();
          await admin.query('CREATE DATABASE "' + name + '"');
        } finally {
          await admin.end();
        }
      }
      const db = server.getPgClient(name, "127.0.0.1");
      await db.connect();
      const info = await db.query(
        "SELECT current_database() AS db, inet_server_addr()::text AS host,current_user AS role",
      );
      if (
        info.rows[0]?.db !== name ||
        (info.rows[0].host !== "127.0.0.1/32" &&
          info.rows[0].host !== "127.0.0.1") ||
        info.rows[0].role !== "waho_local"
      ) {
        await db.end();
        throw Error("Not the embedded PostgreSQL server");
      }
      return {
        db,
        env,
        name,
        async restoreReference(archive) {
          if (!socket) throw Error("No private reference socket");
          const local = server.getPgClient(name, socket);
          try {
            await local.connect();
            await ensureReference(local, archive, realpathSync(databaseDir));
          } finally {
            await local.end();
          }
        },
      };
    },
  };
}
