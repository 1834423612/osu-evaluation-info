import { startSandbox } from "./start.mjs";
const local = await startSandbox({ reset: process.argv.includes("--reset") });
await local.stop();
