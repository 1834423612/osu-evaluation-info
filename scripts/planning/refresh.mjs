import { parseArgs } from "node:util";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const { values } = parseArgs({
  options: {
    apply: { type: "boolean" },
    "source-id": { type: "string" },
    college: { type: "string" },
    "request-budget": { type: "string" },
    "auto-retry": { type: "boolean" },
    offline: { type: "boolean" },
    out: { type: "string" },
    discovery: { type: "boolean" },
    refresh: { type: "boolean" },
    retry: { type: "boolean" },
    cache: { type: "string" },
    limit: { type: "string", default: "100" },
    delay: { type: "string", default: "2" },
    "archive-local": { type: "string" },
  },
});
if (
  !/^\d+$/.test(values.limit) ||
  Number(values.limit) < 1 ||
  Number(values.limit) > 2000 ||
  !Number.isFinite(Number(values.delay)) ||
  Number(values.delay) < 1
)
  throw Error("limit must be 1..2000 and delay at least 1 second");
values.cache ??= values.discovery
  ? ".planning-cache"
  : ".planning-cache/samples";
const root = fileURLToPath(new URL("../../", import.meta.url));
const filters = [];
for (const name of ["source-id", "college", "request-budget"]) {
  if (values[name] !== undefined) filters.push("--" + name, values[name]);
}
if (
  values["request-budget"] !== undefined &&
  (!/^[1-9]\d{0,3}$/.test(values["request-budget"]) ||
    Number(values["request-budget"]) > 8000)
)
  throw Error("Invalid request budget");
if (values.discovery && values.college)
  throw Error("College filtering requires registered samples");
if (values.offline) {
  if (
    !values.out ||
    values.apply ||
    values["archive-local"] ||
    values.discovery ||
    values.refresh ||
    values.retry ||
    values["request-budget"] ||
    values["auto-retry"]
  )
    throw Error(
      "Use --offline --out <external directory> without collection or archive options",
    );
  const { audit } = await import("./knowledge/audit.mjs");
  await audit({
    out: values.out,
    sourceId: values["source-id"],
    college: values.college,
  });
  process.exit(0);
}
if (values.out) throw Error("--out is only valid for --offline");
const filtered = values["source-id"] || values.college;
if (filtered && values["archive-local"])
  throw Error("Partial refresh cannot replace a complete archive");
const commands = values.discovery
  ? [
      [
        "python3",
        "scripts/planning/sync.py",
        "--output",
        values.cache,
        "--limit",
        values.limit,
        "--delay",
        values.delay,
        ...filters,
        ...(values.refresh ? ["--refresh"] : []),
        ...(values["auto-retry"] ? ["--auto-retry"] : []),
        ...(values.retry ? ["--retry"] : []),
      ],
      [process.execPath, "scripts/planning/extract-public.mjs", values.cache],
      ["python3", "scripts/planning/inventory.py", "--cache", values.cache],
      [
        "python3",
        "scripts/planning/structure.py",
        "--cache",
        values.cache,
        "--output",
        `${values.cache}/discovery-curricula.json`,
      ],
    ]
  : [
      [
        "python3",
        "scripts/planning/samples.py",
        "fetch",
        "--cache",
        values.cache,
        "--delay",
        values.delay,
        ...filters,
        ...(values.refresh ? ["--refresh"] : []),
      ],
      [process.execPath, "scripts/planning/extract-public.mjs", values.cache],
      [
        "python3",
        "scripts/planning/samples.py",
        "structure",
        "--cache",
        values.cache,
      ],
    ];
if (filtered) commands.splice(1);
if (values["archive-local"])
  for (const [action, ...files] of [
    ["init"],
    [
      "archive",
      values.discovery
        ? "data/planning/directory.json"
        : "data/planning/sample-directory.json",
    ],
    [
      "curricula",
      values.discovery
        ? `${values.cache}/discovery-curricula.json`
        : "data/planning/curricula.json",
    ],
  ])
    commands.push([
      process.execPath,
      "scripts/planning/archive.mjs",
      action,
      ...files,
      "--cache",
      values.cache,
      "--local",
      values["archive-local"],
      "--apply",
    ]);
if (!values.apply)
  console.log(
    JSON.stringify({ apply: false, publicNetwork: true, commands }, null, 2),
  );
else
  for (const [command, ...args] of commands)
    await new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        cwd: root,
        stdio: "inherit",
        shell: false,
      });
      child.on("error", reject);
      child.on("exit", (code) =>
        code === 0
          ? resolve()
          : reject(Error("Public refresh stopped; checkpoint retained")),
      );
    });
