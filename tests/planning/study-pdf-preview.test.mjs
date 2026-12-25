import test from "node:test";
import assert from "node:assert/strict";
import { previewStudyPdf } from "../../src/lib/planning/study-pdf-preview.ts";
const pdf = new Blob(["%PDF-1.7\ntest"], { type: "application/pdf" });
test("preview cancellation or oversized data must stop before the renderer or a download", async () => {
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(previewStudyPdf(pdf, stop.signal), {
    name: "AbortError",
  });
  for (const bad of [
    new Blob(["wrong"]),
    new Blob(["wrong"], { type: "application/pdf" }),
    { size: 1000000000, type: "application/pdf" },
  ]) {
    await assert.rejects(
      previewStudyPdf(bad, new AbortController().signal),
      /invalid_study_pdf/,
    );
  }
});
