import {
  solveReference,
  completionImpact,
  studySnapshot,
  type StudyInput,
} from "../../lib/planning/reference-solver.ts";
import {
  maxStudyMs,
  readStudyJob,
  studyJobIdentity,
  type TimingRequest,
} from "../../lib/planning/study-job.ts";
import { probeRisks } from "../../lib/planning/study-risk.ts";

type Legacy = StudyInput | { input: StudyInput; timing: TimingRequest };

// The old untagged entry points remain available to already loaded clients.
// Never reinterpret an incomplete typed request as a legacy solver call.
function legacy(data: Legacy) {
  const deadline = performance.now() + maxStudyMs;
  if ("timing" in data) {
    const { input, timing } = data;
    return {
      ok: true,
      key: studySnapshot(input),
      result: completionImpact(input, timing.code, timing.at, { deadline }),
    };
  }
  return { ok: true, result: solveReference(data, { deadline }) };
}

self.onmessage = (event: MessageEvent) => {
  const data = event.data;
  const identity = studyJobIdentity(data);
  if (!identity) {
    try {
      if (
        !data ||
        typeof data !== "object" ||
        ["type", "key", "publication", "jobId", "remainingMs"].some(
          (k) => k in data,
        )
      )
        throw Error("invalid");
      self.postMessage(legacy(data));
    } catch {
      self.postMessage({ ok: false });
    }
    return;
  }
  try {
    const job = readStudyJob(data);
    if (!job) {
      self.postMessage({ ...identity, ok: false, error: "invalid" });
      return;
    }
    // performance.now() belongs to this context. Never transfer a deadline.
    const deadline = performance.now() + job.remainingMs;
    const result =
      job.type === "risk"
        ? probeRisks(job.input, job.preview, { deadline, request: job.request })
        : job.type === "timing"
          ? completionImpact(job.input, job.timing.code, job.timing.at, {
              deadline,
            })
          : solveReference(job.input, { deadline });
    self.postMessage({ ...identity, ok: true, result });
  } catch {
    self.postMessage({ ...identity, ok: false, error: "worker" });
  }
};
