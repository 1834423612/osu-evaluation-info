import { startSandbox, launcherReference } from "./start.mjs";
const preferArchive = process.argv.includes("--default-reference");
const preferFixtures = process.argv.includes("--default-synthetic");
if (preferArchive && preferFixtures)
  throw Error("Choose one local reference mode");
if (preferArchive && !process.env.WAHO_PLANNING_REFERENCE_DUMP)
  throw Error(
    "Set WAHO_PLANNING_REFERENCE_DUMP to an absolute release02 dump path first.",
  );
const local = await startSandbox({
  reset: process.argv.includes("--reset"),
  referenceDump: preferFixtures ? "" : launcherReference(),
  rememberReference: preferArchive || preferFixtures,
});
await local.stop();
