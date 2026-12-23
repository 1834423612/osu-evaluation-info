import { validateSandbox } from "../../src/lib/development/validate.ts";
export { validateSandbox };
import { createHmac } from "node:crypto";

// The same email signs in after a reset, but browser sync cursors and
// per-account planning workspaces belong to one database generation.
export function sampleId(login) {
  validateSandbox(process.env);
  return (
    "dev-" + login + "-" + new URL(process.env.DATABASE_URL).pathname.slice(-12)
  );
}

export function sandboxEnvironment(
  { port, password, secret, name },
  parent = process.env,
) {
  if (parent.NODE_ENV === "production")
    throw Error("Use the development launcher outside production.");
  const url =
    "postgresql://waho_local:" + password + "@127.0.0.1:" + port + "/" + name;
  const derive = (key) =>
    createHmac("sha256", secret)
      .update(name + ":" + key)
      .digest("hex");
  // Empty strings deliberately prevent Next from restoring deployed values from .env.local.
  const env = {
    ...parent,
    NODE_ENV: "development",
    DATABASE_URL: url,
    SSLE_BLUE_URL: "",
    DATABASE_TLS_ENDPOINT: "",
    PGSSLROOTCERT: "",
    PGREQUIREAUTH: "",
    AUTH_DATABASE_URL: url,
    PLANNING_DATABASE_URL: url,
    WAHO_PLANNING_REFERENCE_DUMP: "",
    WAHO_DEV_REFERENCE_MODE: "",
    PGHOST: "127.0.0.1",
    PGPORT: String(port),
    PGDATABASE: name,
    PGUSER: "waho_local",
    PGPASSWORD: password,
    PGPASSFILE: "",
    PGSERVICEFILE: "",
    PGOPTIONS: "",
    PGSSLMODE: "disable",
    PGSERVICE: "",
    PGHOSTADDR: "",
    AUTH_SCHEMA: "osu_identity_dev",
    USER_DATA_SCHEMA: "",
    AUTH_TABLE_PREFIX: "",
    RMP_ADMIN_SCHEMA: "osu_rmp_dev",
    PLANNING_SCHEMA: "osu_planning_dev",
    SMTP_HOST: "",
    SMTP_PORT: "",
    SMTP_USER: "",
    SMTP_PASSWORD: "",
    SMTP_FROM: "",
    NEXT_PUBLIC_UMAMI_WEBSITE_ID: "",
    NEXT_PUBLIC_UMAMI_TRACKER_URL: "",
    NEXT_PUBLIC_UMAMI_RECORDER_URL: "",
    UMAMI_API_KEY: "",
    KJCH_AI_SERVICES_API_URL: "",
    KJCH_AI_SERVICES_CF_CLIENT_ID: "",
    KJCH_AI_SERVICES_CF_CLIENT_SECRET: "",
    BETTER_AUTH_SECRET: derive("auth"),
    USER_DATA_SECRET: derive("data"),
    PUBLICATION_AUDIT_SECRET: derive("publication"),
    PUBLICATION_REQUIRE_IP: "",
    USER_DATA_TRUSTED_PROXY_HEADER: "",
    VERCEL: "",
    VERCEL_ENV: "",
    VERCEL_URL: "",
    VERCEL_BRANCH_URL: "",
    VERCEL_PROJECT_PRODUCTION_URL: "",
    VERCEL_TARGET_ENV: "",
    DEV_DEBUG_KEY: derive("debug"),
    WAHO_SEED_LOGIN: derive("seed"),
    AUTH_DEV_BASE_URL: "http://localhost:3000",
    AUTH_BASE_URL: "",
    SITE_URL: "",
    DEVELOPMENT_PRODUCTION_ORIGIN: "",
    NEXT_PUBLIC_WAHO_SANDBOX: "1",
    NEXT_PUBLIC_PUBLICATION_GEO: "0",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  validateSandbox(env);
  return env;
}
