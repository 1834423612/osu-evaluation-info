import {
  studySnapshot,
  type CompletionImpact,
  type StudyPlan,
  type StudyInput,
} from "@/lib/planning/reference-solver";
import { searchReportSchema } from "@/lib/planning/solver-status";

export function runStudyWorker(
  input: StudyInput,
  signal: AbortSignal,
): Promise<StudyPlan> {
  const key = studySnapshot(input);
  return run<StudyPlan>(
    input,
    signal,
    ({ result }) =>
      result?.key === key &&
      result.publication === input.catalog.publication &&
      searchReportSchema.safeParse(result.report).success,
  );
}

export function runTimingWorker(
  input: StudyInput,
  timing: { code: string; at: number },
  signal: AbortSignal,
) {
  const snapshot = studySnapshot(input);
  return run<CompletionImpact>(
    { input, timing },
    signal,
    ({ result, key }) =>
      key === snapshot &&
      result?.code === timing.code &&
      result.at === timing.at &&
      !!result.current &&
      !!result.later &&
      Array.isArray(result.changed),
  );
}

function run<T>(
  input: unknown,
  signal: AbortSignal,
  accept: (reply: { result: T; key?: string }) => boolean,
): Promise<T> {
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
      if (!signal.aborted && e.data?.ok && accept(e.data))
        resolve(e.data.result);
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
