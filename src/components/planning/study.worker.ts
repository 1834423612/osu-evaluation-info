import {
  solveReference,
  type StudyInput,
} from "@/lib/planning/reference-solver";

// One local job per Worker. Unmounting, switching programs or cancelling
// terminates the worker. Only the generic reference is downloaded by the page.
self.onmessage = (event: MessageEvent<StudyInput>) => {
  try {
    self.postMessage({ ok: true, result: solveReference(event.data) });
  } catch {
    self.postMessage({ ok: false });
  }
};
