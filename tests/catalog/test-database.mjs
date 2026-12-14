// Keep opt-in database tests independent of application .env files.
// Remote test clusters require their own explicit URL.
export function catalogTestUrl(env = process.env) {
  const dedicated = env.CATALOG_TEST_DATABASE_URL?.trim();
  const value = dedicated || env.DATABASE_URL?.trim();
  const parsed = value && URL.parse(value);
  if (parsed && ["postgresql:", "postgres:"].includes(parsed.protocol)) {
    if (dedicated) return dedicated;
    const safeHost = (host) =>
      ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host);
    if (
      safeHost(parsed.hostname) &&
      !env.PGHOSTADDR &&
      !parsed.searchParams.has("hostaddr") &&
      parsed.searchParams
        .getAll("host")
        .every((host) => safeHost(host) || host.startsWith("/"))
    )
      return value;
  }
  throw Error(
    "Pass a local disposable DATABASE_URL or an explicit CATALOG_TEST_DATABASE_URL for catalog tests.",
  );
}
