/** Keep credentials in the hosting provider while rotating a public TLS endpoint. */
export function databaseUrl(env: NodeJS.ProcessEnv = process.env) {
  const raw = env.DATABASE_URL?.trim();
  const endpoint = env.DATABASE_TLS_ENDPOINT?.trim();
  if (!raw || !endpoint) return raw;

  const invalid = () => new Error("Invalid database TLS configuration");
  const parts = /^([a-z0-9.-]{1,253}):([1-9]\d{0,4})$/i.exec(endpoint);
  if (!parts || Number(parts[2]) > 65535) throw invalid();
  const labels = parts[1].split(".");
  if (
    labels.length < 2 ||
    !/^[a-z]/i.test(labels.at(-1)!) ||
    labels.some(
      (label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label),
    )
  )
    throw invalid();

  // URL errors can include credentials. Never propagate the original input.
  const url = URL.parse(raw);
  if (
    !url ||
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    url.pathname.length < 2 ||
    url.hash ||
    env.NEXT_PUBLIC_WAHO_SANDBOX === "1"
  )
    throw invalid();

  // pg accepts routing, credential and TLS overrides in the query string.
  for (const key of url.searchParams.keys()) {
    if (
      !["sslmode", "ssl", "connect_timeout", "application_name"].includes(key)
    )
      throw invalid();
  }
  url.host = endpoint;
  if (url.hostname !== parts[1] || url.port !== parts[2]) throw invalid();
  url.search = "?sslmode=verify-full";
  return url.href;
}
