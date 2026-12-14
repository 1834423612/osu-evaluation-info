/** Do not accept a public UI flag as proof of database isolation. */
export function validateSandbox(env: Record<string, string | undefined>) {
  if (
    env.NODE_ENV !== "development" ||
    env.NEXT_PUBLIC_WAHO_SANDBOX !== "1" ||
    env.AUTH_SCHEMA !== "osu_identity_dev" ||
    !env.DATABASE_URL ||
    env.DATABASE_TLS_ENDPOINT ||
    env.SMTP_HOST ||
    env.SMTP_FROM ||
    env.KJCH_AI_SERVICES_API_URL ||
    env.DEVELOPMENT_PRODUCTION_ORIGIN ||
    env.SITE_URL ||
    env.NEXT_PUBLIC_UMAMI_WEBSITE_ID ||
    env.PGOPTIONS ||
    env.PGHOSTADDR ||
    env.PLANNING_SCHEMA !== "osu_planning_dev" ||
    env.RMP_ADMIN_SCHEMA !== "osu_rmp_dev" ||
    env.USER_DATA_SCHEMA ||
    env.AUTH_TABLE_PREFIX ||
    env.PLANNING_DATABASE_URL !== env.DATABASE_URL ||
    env.AUTH_DATABASE_URL !== env.DATABASE_URL ||
    !/^postgresql:\/\/waho_local:[0-9a-f]{64}@127\.0\.0\.1:[1-9]\d{3,4}\/waho_[0-9a-f]{12}$/.test(
      env.DATABASE_URL,
    ) ||
    new URL(env.DATABASE_URL).port === ""
  )
    throw Error(
      "Development requires the isolated database. Start with pnpm dev.",
    );
}
