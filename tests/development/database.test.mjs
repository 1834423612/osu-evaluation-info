import assert from "node:assert/strict";
import test from "node:test";
import {
  sandboxEnvironment,
  validateSandbox,
} from "../../scripts/dev-db/environment.mjs";

const credentials = {
  port: 51780,
  password: "a".repeat(64),
  secret: "b".repeat(64),
  name: "waho_0a3b09c11866",
};
test("dev overrides every database and secret before Next loads .env.local", () => {
  const remote = "postgres://example.invalid/live";
  const env = sandboxEnvironment(credentials, {
    NODE_ENV: "development",
    DATABASE_URL: remote,
    AUTH_DATABASE_URL: remote,
    PLANNING_DATABASE_URL: remote,
    AUTH_SCHEMA: "osu_identity",
    SMTP_HOST: "mail.invalid",
    NEXT_PUBLIC_UMAMI_WEBSITE_ID: "production",
    KJCH_AI_SERVICES_API_URL: "https://example.invalid",
    PGOPTIONS: "-c search_path=public",
  });
  assert.equal(new URL(env.DATABASE_URL).hostname, "127.0.0.1");
  for (const name of ["AUTH_DATABASE_URL", "PLANNING_DATABASE_URL"])
    assert.equal(env[name], env.DATABASE_URL);
  for (const name of [
    "SMTP_HOST",
    "NEXT_PUBLIC_UMAMI_WEBSITE_ID",
    "KJCH_AI_SERVICES_API_URL",
    "PGOPTIONS",
  ])
    assert.equal(env[name], "");
  assert.equal(env.AUTH_SCHEMA, "osu_identity_dev");
  assert.equal(env.NODE_ENV, "development");
  assert.doesNotThrow(() => validateSandbox(env));
  for (const overrides of [
    { DATABASE_URL: remote },
    { NODE_ENV: "production" },
    { AUTH_SCHEMA: "osu_identity" },
    { SMTP_HOST: "example.invalid" },
    { PGOPTIONS: "-c search_path=osu_identity" },
    { KJCH_AI_SERVICES_API_URL: "https://example.invalid" },
    { DATABASE_URL: env.DATABASE_URL + "?host=remote" },
    { USER_DATA_SCHEMA: "osu_identity" },
    { PLANNING_DATABASE_URL: remote },
    { DATABASE_URL: env.DATABASE_URL.replace("127.0.0.1", "localhost") },
  ]) {
    assert.throws(() => validateSandbox({ ...env, ...overrides }));
  }
  assert.throws(() =>
    sandboxEnvironment(credentials, { NODE_ENV: "production" }),
  );
});
