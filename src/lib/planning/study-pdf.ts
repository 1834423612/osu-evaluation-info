import type { StudyDocumentV2 } from "./study-export-v2.ts";
import {
  checkedSchedule,
  scheduleForStudy,
  type ScheduleDocument,
} from "./semester-export.ts";
import { readSyllabusAssetBytes } from "../syllabus/asset-policy.ts";
import { pdfFontHeightRatio } from "../syllabus/pdf-typography.ts";
import { studyPdfLayout, needsStudyCjk } from "./study-pdf-layout.ts";

type Engine = typeof import("pdfmake/build/pdfmake.js");
const cjkFile = "WahoStudySC-Regular.ttf";
let cjkReady = false;
let latinReady = false;

async function registerCjk(engine: Engine, signal?: AbortSignal) {
  if (cjkReady) return;
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetch("/fonts/noto-sans-sc-regular.woff2", {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    mode: "same-origin",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (response.status !== 200 || response.redirected)
    throw Error("study_pdf_font");
  const woff = await readSyllabusAssetBytes(response, 8_000_000);
  if (
    woff.length < 48 ||
    String.fromCharCode(...woff.subarray(0, 4)) !== "wOF2" ||
    new DataView(woff.buffer, woff.byteOffset).getUint32(16) > 24_000_000
  )
    throw Error("study_pdf_font");
  const { default: decompress } = await import("woff2-encoder/decompress");
  signal?.throwIfAborted();
  const bytes = await decompress(woff);
  if (bytes.length > 24_000_000 || !Number.isFinite(pdfFontHeightRatio(bytes)))
    throw Error("study_pdf_font");
  signal?.throwIfAborted();
  if (cjkReady) return;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  engine.addVirtualFileSystem({ [cjkFile]: btoa(binary) });
  engine.addFonts({
    WahoStudySC: {
      normal: cjkFile,
      bold: cjkFile,
      italics: cjkFile,
      bolditalics: cjkFile,
    },
  });
  cjkReady = true;
}

/** Only public projection data reaches the typesetter. The shared pdfmake
 * instance keeps its other fonts and table layouts, including syllabi. */
export async function createStudyPdf(
  document: StudyDocumentV2 | ScheduleDocument,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted();
  const [{ default: engine }, { default: fonts }] = await Promise.all([
    import("pdfmake/build/pdfmake.js"),
    import("pdfmake/build/vfs_fonts.js"),
  ]);
  signal?.throwIfAborted();
  if (!latinReady) {
    const normal = "WahoStudy-Regular.ttf",
      bold = "WahoStudy-Medium.ttf";
    engine.addVirtualFileSystem({
      [normal]: fonts["Roboto-Regular.ttf"],
      [bold]: fonts["Roboto-Medium.ttf"],
    });
    engine.addFonts({
      WahoStudy: { normal, bold, italics: normal, bolditalics: bold },
    });
    latinReady = true;
  }
  const doc =
    document.schema === "waho.study-plan.v2"
      ? scheduleForStudy(document)
      : checkedSchedule(document);
  if (needsStudyCjk(doc)) await registerCjk(engine, signal);
  signal?.throwIfAborted();
  const { measure, finish } = studyPdfLayout(doc);
  await engine.createPdf(measure).getBuffer();
  signal?.throwIfAborted();
  const blob = await engine.createPdf(finish()).getBlob();
  signal?.throwIfAborted();
  if (blob.type !== "application/pdf" || !blob.size)
    throw Error("study_pdf_invalid");
  return blob;
}
