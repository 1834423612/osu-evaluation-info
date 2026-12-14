import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { hostname, networkInterfaces, release } from "node:os";
import { stripVTControlCharacters } from "node:util";
import { randomBytes } from "node:crypto";
import {
  startSandbox,
  launcherReference,
  launcherRoots,
} from "./dev-db/start.mjs";
import { join } from "node:path";
import { activeDev, activePostgres, devArguments } from "./dev-session.mjs";
import { createPreview } from "./dev-db/preview.mjs";

const require = createRequire(import.meta.url);
const isWsl = /microsoft/i.test(release());
const { args, detectTailscale } = devArguments(process.argv.slice(2));
const customHostname = args.some(
  (arg) =>
    arg.startsWith("-H") ||
    arg === "--hostname" ||
    arg.startsWith("--hostname="),
);

function run(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    timeout: 8_000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

let interfaces = [];
try {
  interfaces = Object.values(networkInterfaces()).flat().filter(Boolean);
} catch {
  // Restricted environments may not permit network-interface enumeration.
}

let tailscale;
const clients = [
  "tailscale",
  ...(isWsl
    ? ["tailscale.exe", "/mnt/c/Program Files/Tailscale/tailscale.exe"]
    : []),
];
for (const command of detectTailscale ? clients : []) {
  try {
    const ip = run(command, ["ip", "-4"]);
    if (
      /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(ip)
    ) {
      tailscale = { command, ip };
      break;
    }
  } catch {
    // Tailscale is optional; keep local development available if it is offline.
  }
}

const needsForwarding =
  tailscale && !interfaces.some(({ address }) => address === tailscale.ip);
const names = new Set([hostname().toLowerCase()]);
if (tailscale) {
  try {
    const self = JSON.parse(run(tailscale.command, ["status", "--json"])).Self;
    if (self?.DNSName) names.add(self.DNSName.replace(/\.$/, "").toLowerCase());
    if (self?.HostName) names.add(self.HostName.toLowerCase());
  } catch {
    /* A numeric address does not need MagicDNS. */
  }
}
const devNames = [...names]
  .filter((name) => /^[a-z0-9][-a-z0-9]*(?:\.[-a-z0-9]+)*$/.test(name))
  .join(",");
const forwards = [];
let stopping = false;

function removeForward() {
  for (const { port, target } of forwards.splice(0)) {
    try {
      const config = JSON.parse(
        run(tailscale.command, ["serve", "status", "--json"]),
      );
      // Remove only our own listener, and preserve all other Serve settings.
      if (config.TCP?.[port]?.TCPForward === target) {
        run(tailscale.command, ["serve", "--tcp", port, "off"]);
      }
    } catch (error) {
      console.error(
        `[dev] Could not remove Tailscale forwarding: ${error.message}`,
      );
    }
  }
}

function share(localUrl, label = "Tailscale") {
  if (!tailscale || customHostname || stopping) return;
  const url = new URL(localUrl);
  if (needsForwarding) {
    if (!isWsl || !tailscale.command.endsWith(".exe")) {
      console.warn(
        "[dev] Tailscale IP is not local; automatic forwarding is unavailable.",
      );
      return;
    }
    const port = url.port;
    // WSL NAT forwards Windows localhost to Linux. Direct access to the WSL
    // adapter address can be blocked by the Windows/Hyper-V firewall.
    const target = `127.0.0.1:${port}`;
    try {
      const config = JSON.parse(
        run(tailscale.command, ["serve", "status", "--json"]),
      );
      const configs = [config, ...Object.values(config.Foreground ?? {})];
      if (configs.some((entry) => entry.TCP?.[port]?.TCPForward === target)) {
        url.hostname = tailscale.ip;
        console.log(
          `  - ${label}:     ${url.origin} (existing WSL forwarding)`,
        );
        return;
      }
      if (configs.some((entry) => entry.TCP?.[port])) {
        console.warn(
          `[dev] Tailscale Serve port ${port} is already configured; leaving it unchanged.`,
        );
        return;
      }
      run(tailscale.command, [
        "serve",
        "--bg",
        "--yes",
        "--tcp",
        port,
        `tcp://${target}`,
      ]);
      forwards.push({ port, target });
      console.log(`[dev] Tailscale → WSL ${target} (removed on exit)`);
    } catch (error) {
      console.warn(
        `[dev] Tailscale forwarding failed: ${error.stderr?.toString().trim() || error.message}`,
      );
      return;
    }
  }
  url.hostname = tailscale.ip;
  console.log(`  - ${label}:     ${url.origin}`);
}

if (detectTailscale && !tailscale) {
  console.warn(
    "[dev] Tailscale IPv4 not detected; localhost remains available.",
  );
}

async function start() {
  const running = activeDev();
  if (
    running &&
    launcherRoots().some((root) => activePostgres(join(root, "data")))
  ) {
    console.log(
      `[dev] This checkout is already running at ${running.url} (PID ${running.pid}). Open it now, or stop the first pnpm dev with Ctrl+C to restart.`,
    );
    return;
  }
  const sandbox = await startSandbox({ referenceDump: launcherReference() });
  const preview = await createPreview(fetch, {
    privateNetwork:
      !customHostname ||
      args.includes("0.0.0.0") ||
      args.includes("--hostname=0.0.0.0"),
    names: devNames,
  });
  let cleanup;
  function shutdown() {
    preview.close();
    return (cleanup ??= sandbox.stop());
  }
  const next = spawn(
    process.execPath,
    [
      "--import",
      new URL("./rmp/dev-ingress.mjs", import.meta.url).href,
      require.resolve("next/dist/bin/next"),
      "dev",
      "--hostname",
      "0.0.0.0",
      ...args,
    ],
    {
      stdio: ["inherit", "pipe", "inherit"],
      env: {
        ...sandbox.env,
        NEXT_PUBLIC_WAHO_DEV_NAMES: devNames,
        NEXT_PUBLIC_WAHO_PREVIEW_PORT: String(preview.port),
        DEV_TAILSCALE_IP: tailscale?.ip ?? "",
        RMP_DEV_INGRESS_SECRET: randomBytes(32).toString("hex"),
      },
    },
  );

  // Read Next's actual URL, including automatic port fallback and HTTPS mode.
  let output = "";
  let shared = false;
  next.stdout.on("data", (chunk) => {
    process.stdout.write(chunk);
    if (shared) return;
    output += stripVTControlCharacters(chunk.toString());
    const match = output.match(/Local:\s+(https?:\/\/\S+)/);
    if (match) {
      shared = true;
      preview.attach(Number(new URL(match[1]).port));
      share(match[1]);
      share(preview.origin, "Tailscale (read-only preview)");
    }
  });

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      stopping = true;
      removeForward();
      next.kill(signal);
    });
  }
  next.on("error", (error) => {
    void shutdown();
    console.error(`[dev] ${error.message}`);
    process.exitCode = 1;
  });
  next.on("exit", (code, signal) => {
    void shutdown();
    removeForward();
    process.exitCode = stopping ? 0 : (code ?? (signal === "SIGINT" ? 130 : 1));
  });
}
try {
  await start();
} catch (error) {
  console.error(
    "[dev]",
    error instanceof Error
      ? error.message
      : "Development server failed to start.",
  );
  process.exitCode = 1;
}
