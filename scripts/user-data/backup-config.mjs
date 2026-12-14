export function authBackupTables(prefix) {
  if (prefix && !/^[a-z][a-z0-9_]{0,35}_$/.test(prefix))
    throw Error("Invalid auth prefix");
  return [
    ...[
      "user",
      "session",
      "account",
      "verification",
      "rate_limit",
      "passkey",
      "account_role",
      "account_role_audit",
      "admin_role_guard",
    ].map((name) => prefix + name),
  ];
}
/** Credentials go into child environment variables, never process arguments or output. */
export function backupConnectionEnv(raw, env = process.env) {
  const u = new URL(raw);
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    !u.hostname ||
    u.pathname.length < 2
  )
    throw Error("Invalid database URL");
  for (const key of u.searchParams.keys())
    if (
      ![
        "sslmode",
        "sslrootcert",
        "sslcert",
        "sslkey",
        "application_name",
        "connect_timeout",
      ].includes(key)
    )
      throw Error("Unsupported database connection option");
  const mode = u.searchParams.get("sslmode") || "prefer";
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (
    (env.NODE_ENV === "production" && !loopback && mode !== "verify-full") ||
    u.searchParams.getAll("sslmode").length > 1
  ) {
    throw Error(
      "Use one explicit sslmode=verify-full for a remote production backup",
    );
  }
  // libpq and Node have different defaults. Use an explicit bundle first.
  const trust =
    u.searchParams.get("sslrootcert") ||
    (mode === "verify-full"
      ? env.PGSSLROOTCERT?.trim() || "system"
      : undefined);
  return {
    PGHOST: u.hostname.replace(/^\[|\]$/g, ""),
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    PGSSLMODE: mode,
    PGAPPNAME: "waho-user-data-backup",
    PGCONNECT_TIMEOUT: "10",
    ...(trust ? { PGSSLROOTCERT: trust } : {}),
    ...(u.searchParams.get("sslcert")
      ? { PGSSLCERT: u.searchParams.get("sslcert") }
      : {}),
    ...(u.searchParams.get("sslkey")
      ? { PGSSLKEY: u.searchParams.get("sslkey") }
      : {}),
  };
}
