import type { StudyPlan, StudyInput } from "@/lib/planning/reference-solver";

export function runStudyWorker(
  input: StudyInput,
  signal: AbortSignal,
): Promise<StudyPlan> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./study.worker.ts", import.meta.url), {
      type: "module",
    });
    function clean() {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      worker.terminate();
    }
    function stop() {
      clean();
      reject(Error("aborted"));
    }
    const timer = setTimeout(() => {
      clean();
      reject(Error("timeout"));
    }, 45000);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = (e) => {
      clean();
      if (e.data?.ok) resolve(e.data.result);
      else reject(Error("invalid"));
    };
    worker.onerror = () => {
      clean();
      reject(Error("worker"));
    };
    try {
      worker.postMessage(input);
    } catch {
      clean();
      reject(Error("worker"));
    }
  });
}
