import { detectPlanLayout, parsePlanLines, type PdfLine } from "./parser";
import type { Plan } from "./model";
import { importLimits } from "./import-limits";
import { planningLines } from "./pdf-lines";
export async function extractPlan(
  file: File,
  _source: Plan["source"] | "auto",
  signal?: AbortSignal,
  _origin: Plan["pdfOrigin"] = "export",
  _auditMode: Plan["auditMode"] = "unknown",
) {
  void _auditMode; // The document body determines its view.
  if (file.size > importLimits.size) throw Error("size:" + file.size);
  const data = new Uint8Array(await file.arrayBuffer());
  try {
    if (new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-")
      throw Error("format");
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    const task = pdfjs.getDocument({
      data,
      useSystemFonts: false,
      disableFontFace: true,
    });
    const cancel = () => {
      void task.destroy();
    };
    signal?.addEventListener("abort", cancel, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      cancel();
    }, importLimits.seconds * 1000);
    const lines: PdfLine[] = [];
    try {
      if (signal?.aborted) throw Error("cancelled");
      const pdf = await task.promise;
      if (pdf.numPages > importLimits.pages)
        throw Error("pages:" + pdf.numPages);
      for (let n = 1; n <= pdf.numPages; n++) {
        if (signal?.aborted) throw Error("cancelled");
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        lines.push(...planningLines(content.items, n));
        page.cleanup();
        if (lines.length > importLimits.content)
          throw Error("content:" + lines.length);
      }
      const detected = detectPlanLayout(lines);
      if (!detected) throw Error("layout");
      const result = parsePlanLines(
        lines,
        detected,
        detected === "expanded-audit" ? "browser-print" : "export",
      );
      // Caller choices guide download instructions. Report contents own their scope.
      return result;
    } catch (error) {
      if (timedOut && !signal?.aborted) throw Error("timeout");
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      lines.length = 0;
      await task.destroy();
    }
  } finally {
    // PDF.js may transfer/detach this buffer. Wipe it when still owned here.
    // JavaScript strings and browser-internal copies cannot be securely zeroed.
    if (data.byteLength) data.fill(0);
  }
}
