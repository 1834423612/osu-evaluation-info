import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cluster } from "../../scripts/dev-db/cluster.mjs";

test("launcher flags stay out of the Next arguments with either package script syntax", async () => {
  const { devArguments } = await import("../../scripts/dev-session.mjs");
  const next = ["--port", "3120", "-H", "127.0.0.1", "--webpack"];
  assert.deepEqual(devArguments([]), { args: [], detectTailscale: true });
  assert.deepEqual(devArguments(next), { args: next, detectTailscale: true });
  for (const argv of [
    ["--no-tailscale", ...next],
    ["--", "--no-tailscale", ...next],
    [...next, "--no-tailscale"],
  ]) {
    assert.deepEqual(devArguments(argv), {
      args: next,
      detectTailscale: false,
    });
  }
});

test("a second dev launcher reports the active instance without disturbing its data", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "waho-dev-session-"));
  const running = await cluster(root);
  const { db, name } = await running.database();
  t.after(async () => {
    await db.end();
    await running.stop();
    await rm(root, { recursive: true, force: true });
  });
  await assert.rejects(cluster(root), /already running.+pnpm dev/i);
  const result = await db.query("SELECT current_database() AS name");
  assert.equal(result.rows[0].name, name);
});

test("the Next lock may only point to a live local process and a validated port", async (t) => {
  const { activeDev } = await import("../../scripts/dev-session.mjs");
  const folder = await mkdtemp(join(tmpdir(), "waho-dev-lock-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const lock = join(folder, "lock");
  assert.equal(activeDev(lock), null);
  await writeFile(lock, "{");
  assert.equal(activeDev(lock), null);
  const current = {
    pid: process.pid,
    port: 3001,
    appUrl: "http://example.invalid:3001/nope",
  };
  await writeFile(lock, JSON.stringify(current));
  assert.deepEqual(activeDev(lock), {
    pid: process.pid,
    url: "http://localhost:3001",
  });
  for (const invalid of [
    { pid: -1 },
    { pid: 99999999 },
    { port: 0 },
    { port: 65536 },
    { port: "3001" },
  ]) {
    await writeFile(lock, JSON.stringify({ ...current, ...invalid }));
    assert.equal(activeDev(lock), null);
  }
});
