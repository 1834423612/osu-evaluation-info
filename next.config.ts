import { validateSandbox } from "./src/lib/development/validate.ts";
import type { NextConfig } from "next";
import { buildSnapshot } from "./src/lib/layout/build-info.server.ts";

const build = buildSnapshot(process.env);

// Starting Next directly would otherwise pick up the deployment DSN in .env.local.
if (process.env.NODE_ENV === "development") validateSandbox(process.env);

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  env: {
    NEXT_PUBLIC_BUILD_SHA: build?.sha ?? "",
    NEXT_PUBLIC_BUILD_HASH: build?.sha.slice(0, 8) ?? "",
    NEXT_PUBLIC_BUILD_MESSAGE: build?.message ?? "",
    NEXT_PUBLIC_BUILD_UPDATED_AT: build?.updatedAt ?? "",
    NEXT_PUBLIC_BUILD_TIME_KIND: build?.timeKind ?? "commit",
  },
  allowedDevOrigins: [
    "127.0.0.1",
    "[::1]",
    ...(process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_WAHO_SANDBOX === "1"
      ? [
          "10.*.*.*",
          "192.168.*.*",
          "169.254.*.*",
          ...Array.from({ length: 16 }, (_, i) => `172.${i + 16}.*.*`),
          ...(process.env.NEXT_PUBLIC_WAHO_DEV_NAMES ?? "")
            .split(",")
            .filter(Boolean),
        ]
      : []),
    ...Array.from({ length: 64 }, (_, index) => `100.${index + 64}.*.*`),
  ],
  // Next 16.4 can replay a stale chunk list on every HMR subscription
  // after a restart, continuously reloading all open tabs (vercel/next.js#100251).
  // Keep in-process Fast Refresh and the production build cache intact.
  experimental: { turbopackFileSystemCacheForDev: false },
  devIndicators: false,
  typedRoutes: true,
  serverExternalPackages: ["pg"],
  outputFileTracingIncludes: {
    "/api/course-conversions": ["./data/planning/subjects.json"],
  },
};

export default nextConfig;
