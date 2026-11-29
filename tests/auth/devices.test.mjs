import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import {
  readAccountDevices,
  accountDeviceToken,
} from "../../src/lib/auth/devices.ts";

test("device revocation token lookup refuses a device belonging to another account", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE TABLE session(id text, "userId" text, token text);
    INSERT INTO session VALUES ('owned','owner','owned-secret'),('other','other-owner','other-secret');`);
  assert.equal(await accountDeviceToken("owner", "owned", db), "owned-secret");
  assert.equal(await accountDeviceToken("owner", "other", db), null);
  assert.equal(await accountDeviceToken("owner", "missing", db), null);
});

test("device listing includes old active sessions, excludes expired and other accounts, and never exposes tokens", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE TABLE session(id text, "userId" text, token text, "ipAddress" text, "userAgent" text, "createdAt" timestamptz, "updatedAt" timestamptz, "expiresAt" timestamptz);
    INSERT INTO session VALUES
      ('old-active','owner','never-expose','127.0.0.1','Old browser',now()-interval '2 days',now(),now()+interval '1 day'),
      ('expired','owner','expired-secret','127.0.0.1','Expired browser',now()-interval '40 days',now(),now()-interval '1 day'),
      ('other','other-owner','other-secret','127.0.0.1','Other browser',now(),now(),now()+interval '1 day');`);
  const devices = await readAccountDevices("owner", db, async () => null);
  assert.deepEqual(
    devices.map((device) => device.id),
    ["old-active"],
  );
  assert.equal(devices[0].agent, "Old browser");
  assert.equal(Object.hasOwn(devices[0], "token"), false);
});

test("an unavailable optional location lookup cannot hide the account devices", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE TABLE session(id text, "userId" text, token text, "ipAddress" text, "userAgent" text, "createdAt" timestamptz, "updatedAt" timestamptz, "expiresAt" timestamptz);
    INSERT INTO session VALUES ('visible','owner','secret','8.8.8.8','Browser',now(),now(),now()+interval '1 day');`);
  const devices = await readAccountDevices("owner", db, async () => {
    throw Error("location offline");
  });
  assert.equal(devices[0].id, "visible");
  assert.equal(devices[0].location, null);
});
