import type {
  CompletionImpact,
  StudyPlan,
  StudyInput,
} from "../../lib/planning/reference-solver.ts";
import type { StudyRisk } from "../../lib/planning/study-risk.ts";
import type { StudyPortfolio } from "../../lib/planning/study-portfolio.ts";
import {
  maxStudyMs,
  readStudyReply,
  studyJobKey,
  type RiskRequest,
  type StudyJob,
  type StudyTask,
  type TimingRequest,
} from "../../lib/planning/study-job.ts";

let nextJobId = 0;

export function runStudyWorker(
  input: StudyInput,
  signal: AbortSignal,
  remainingMs = maxStudyMs,
) {
  return run<StudyPlan>({ type: "solve", input }, signal, remainingMs);
}
export function runTimingWorker(
  input: StudyInput,
  timing: TimingRequest,
  signal: AbortSignal,
  remainingMs = maxStudyMs,
) {
  return run<CompletionImpact>(
    { type: "timing", input, timing },
    signal,
    remainingMs,
  );
}
export function runStudyRisk(
  input: StudyInput,
  preview: StudyPlan,
  signal: AbortSignal,
  remainingMs: number,
  request?: RiskRequest,
) {
  return run<StudyRisk[]>(
    { type: "risk", input, preview, request },
    signal,
    remainingMs,
  );
}

export function runStudyComparison(
  input: StudyInput,
  preview: StudyPlan,
  signal: AbortSignal,
  remainingMs = maxStudyMs,
  preferred?: string,
) {
  return run<StudyPortfolio>(
    { type: "compare", input, preview, preferred },
    signal,
    remainingMs,
  );
}

function run<T>(
  task: StudyTask,
  signal: AbortSignal,
  remainingMs: number,
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error("aborted"));
    if (!Number.isFinite(remainingMs) || remainingMs <= 0)
      return reject(Error("timeout"));
    const publication = task.input.catalog.publication;
    if (!publication) return reject(Error("invalid"));
    const job: StudyJob = {
      ...task,
      key: studyJobKey(task),
      publication,
      jobId: ++nextJobId,
      remainingMs: Math.min(maxStudyMs, remainingMs),
    };
    let worker: Worker;
    try {
      worker = new Worker(new URL("./study.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      return reject(Error("worker"));
    }
    let done = false;
    function finish(
      error?: "aborted" | "invalid" | "timeout" | "worker",
      result?: unknown,
    ) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      // A CPU-bound search cannot process messages until the search returns.
      worker.terminate();
      if (error) reject(Error(error));
      else resolve(result as T);
    }
    function stop() {
      finish("aborted");
    }
    const timer = setTimeout(
      () => finish("timeout"),
      job.remainingMs + (job.type === "risk" ? 250 : 5000),
    );
    signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = (e) => {
      if (done) return;
      if (signal.aborted) return stop();
      try {
        const reply = readStudyReply(job, e.data);
        if (reply?.ok) finish(undefined, reply.result);
        else finish(reply?.error ?? "invalid");
      } catch {
        finish("invalid");
      }
    };
    worker.onerror = worker.onmessageerror = () => finish("worker");
    try {
      worker.postMessage(job);
    } catch {
      finish("worker");
    }
  });
}
