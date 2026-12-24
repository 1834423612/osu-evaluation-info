import {
  solveReference,
  completionImpact,
  studySnapshot,
  type StudyInput,
} from "@/lib/planning/reference-solver";

// One local job per Worker. Unmounting, switching programs or cancelling
// terminates the worker. Only the generic reference is downloaded by the page.
self.onmessage = (
  event: MessageEvent<
    StudyInput | { input: StudyInput; timing: { code: string; at: number } }
  >,
) => {
  try {
    const data = event.data;
    const deadline = performance.now() + 40000;
    if ("timing" in data) {
      const { input, timing } = data;
      self.postMessage({
        ok: true,
        key: studySnapshot(input),
        result: completionImpact(input, timing.code, timing.at, { deadline }),
      });
    } else
      self.postMessage({
        ok: true,
        result: solveReference(data, { deadline }),
      });
  } catch {
    self.postMessage({ ok: false });
  }
};
