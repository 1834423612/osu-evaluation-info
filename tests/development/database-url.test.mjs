import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Client } from "pg";
import { sandboxEnvironment } from "../../scripts/dev-db/environment.mjs";
import { databaseUrl } from "../../src/lib/database-url.ts";

const source =
  "postgresql://example:p%40ss%3Aword@old.example:6543/waho?sslmode=disable";
const env = {
  DATABASE_URL: source,
  DATABASE_TLS_ENDPOINT: "db.example.org:6432",
};

test("explicit TLS endpoints reuse the database and credentials but cannot weaken identity checks", () => {
  const value = databaseUrl(env);
  const client = new Client({ connectionString: value });
  assert.equal(client.host, "db.example.org");
  assert.equal(client.port, 6432);
  assert.equal(client.database, "waho");
  assert.equal(client.user, "example");
  assert.equal(client.password, "p@ss:word");
  assert.equal(new URL(value).search, "?sslmode=verify-full");
  assert.ok(client.ssl);
  assert.notEqual(client.ssl.rejectUnauthorized, false);
  assert.equal(databaseUrl({ ...env, DATABASE_URL: value }), value);
  assert.equal(databaseUrl({ DATABASE_URL: source }), source);
  assert.equal(databaseUrl({}), undefined);
});

test("a bad override won't select another database, expose credentials or retry in plaintext", () => {
  for (const endpoint of [
    "db.example.org",
    "db.example.org:0",
    "db.example.org:65536",
    "db.example.org:6432/db",
    "a@db.example.org:1234",
    "https://db.example.org:6432",
    "db.example.org:6432?sslmode=disable",
    "127.0.0.1:1234",
    ".example:5432",
    "db..example:5432",
  ]) {
    assert.throws(
      () => databaseUrl({ ...env, DATABASE_TLS_ENDPOINT: endpoint }),
      /Invalid database TLS/,
    );
  }
  for (const url of [
    source + "&host=elsewhere",
    source + "&password=another",
    "http://name:secret@example.org/path",
    "postgres://secret:pass@bad:port/db",
  ]) {
    assert.throws(
      () => databaseUrl({ ...env, DATABASE_URL: url }),
      (error) =>
        error.message === "Invalid database TLS configuration" &&
        !("input" in error),
    );
  }
});

test("the isolated development launcher clears a parent's TLS endpoint", () => {
  const local = sandboxEnvironment(
    {
      port: 55432,
      password: "01".repeat(32),
      name: "waho_123456abcdef",
      secret: "ff".repeat(32),
    },
    env,
  );
  assert.equal(local.DATABASE_TLS_ENDPOINT, "");
  assert.equal(new URL(databaseUrl(local)).hostname, "127.0.0.1");
});
