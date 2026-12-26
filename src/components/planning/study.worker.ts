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
import { compareStudy } from "../../lib/planning/study-portfolio.ts";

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
    let result;
    switch (job.type) {
      case "risk":
        result = probeRisks(job.input, job.preview, {
          // The client creates one dedicated worker per job. Its local clock
          // starts at creation, so startup and decoding consume the short
          // automatic budget too. Do not restart it after loading the module.
          deadline: job.request ? deadline : job.remainingMs,
          request: job.request,
        });
        break;
      case "compare":
        result = compareStudy(job.input, job.preview, {
          deadline,
          preferred: job.preferred,
        });
        break;
      case "timing":
        result = completionImpact(job.input, job.timing.code, job.timing.at, {
          deadline,
        });
        break;
      case "solve":
        result = solveReference(job.input, { deadline });
        break;
    }
    self.postMessage({ ...identity, ok: true, result });
  } catch {
    self.postMessage({ ...identity, ok: false, error: "worker" });
  }
};
