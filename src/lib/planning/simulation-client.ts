import type { CatalogCourse } from "../catalog/types";
import type { simulateSchedule, SimulationPreferences } from "./simulation";
import { readSimulation, type RunSettings } from "./simulation-protocol.ts";

let generation = 0;
export function runSimulation(
  courses: CatalogCourse[],
  fixed: Record<string, string[]>,
  preferences: SimulationPreferences,
  signal: AbortSignal,
  publication?: string,
  context: RunSettings = {},
) {
  return new Promise<ReturnType<typeof simulateSchedule>>((resolve, reject) => {
    signal.throwIfAborted();
    const input = { courses, fixed, preferences, publication, context };
    // For correlation only. Neither the input nor its checksum leaves this device.
    let checksum = 0;
    for (const c of JSON.stringify(input))
      checksum = (Math.imul(31, checksum) + c.charCodeAt(0)) | 0;
    const request = {
      ...input,
      generation: ++generation,
      fingerprint: String(checksum),
    };
    const worker = new Worker(
      new URL("./simulation.worker.ts", import.meta.url),
      { type: "module" },
    );
    const timeout = setTimeout(fail, 30000);
    function finish() {
      clearTimeout(timeout);
      worker.terminate();
      signal.removeEventListener("abort", abort);
    }
    function abort() {
      finish();
      reject(signal.reason);
    }
    function fail() {
      finish();
      reject(new Error("Local simulation failed"));
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = worker.onmessageerror = fail;
    worker.onmessage = (event) => {
      if (signal.aborted) return abort();
      let result;
      try {
        result = readSimulation(event.data, request);
      } catch {
        return fail();
      }
      if (!result) return fail();
      finish();
      resolve(result);
    };
    try {
      worker.postMessage(request);
    } catch {
      fail();
    }
  });
}
