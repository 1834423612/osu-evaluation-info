// Next writes its lock after our PostgreSQL process starts. Never delete either
// lock or infer a data reset from a failed start.
import { readFileSync } from "node:fs";
import { join } from "node:path";

// pnpm accepts the flags directly. Also support the optional npm-style separator.
export function devArguments(argv) {
  const passed = argv[0] === "--" ? argv.slice(1) : argv;
  return {
    args: passed.filter((arg) => arg !== "--no-tailscale"),
    detectTailscale: !passed.includes("--no-tailscale"),
  };
}

function live(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0); // Probe only. No signal is delivered.
    return true;
  } catch {
    return false;
  }
}

export function activeDev(lock = join(".next", "dev", "lock")) {
  try {
    const { pid, port, appUrl } = JSON.parse(readFileSync(lock, "utf8"));
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !live(pid))
      return null;
    const protocol =
      typeof appUrl === "string" && appUrl.startsWith("https://")
        ? "https"
        : "http";
    // Keep host names, escape sequences and credentials in a stale lock out of the console.
    return { pid, url: `${protocol}://localhost:${port}` };
  } catch {
    return null;
  }
}

export function activePostgres(dataDir) {
  try {
    const pid = Number(
      readFileSync(join(dataDir, "postmaster.pid"), "utf8").split("\n")[0],
    );
    return live(pid) ? pid : null;
  } catch {
    return null;
  }
}
