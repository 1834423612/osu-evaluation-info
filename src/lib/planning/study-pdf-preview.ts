// The Blob belongs to this preview and is also the exact download. PDF.js
// may transfer the buffer to its worker, so never use that buffer to save.
export async function previewStudyPdf(blob: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  if (
    blob.type !== "application/pdf" ||
    blob.size > 32 * 1024 * 1024 ||
    blob.size < 5
  )
    throw Error("invalid_study_pdf");
  const data = new Uint8Array(await blob.arrayBuffer());
  signal.throwIfAborted();
  if (new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-")
    throw Error("invalid_study_pdf");
  const pdfjs = await import("pdfjs-dist");
  signal.throwIfAborted();
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const task = pdfjs.getDocument({
    data,
    useSystemFonts: false,
    disableFontFace: true,
  });
  const images: string[] = [];
  let dispose: Promise<void> | undefined;
  let cancelPage: (() => void) | undefined;
  function abort() {
    cancelPage?.();
    dispose ??= task.destroy();
    void dispose.catch(() => {});
  }
  signal.addEventListener("abort", abort, { once: true });
  try {
    const pdf = await task.promise;
    if (!pdf.numPages || pdf.numPages > 128) throw Error("invalid_study_pdf");
    // Render sequentially. Only compressed thumbnails survive page cleanup.
    const scale = Math.min(2, Math.sqrt(32 / pdf.numPages));
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(i);
      const canvas = document.createElement("canvas");
      try {
        signal.throwIfAborted();
        const viewport = page.getViewport({ scale });
        if (viewport.width * viewport.height > 5_000_000)
          throw Error("invalid_study_pdf");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const render = page.render({ canvas, viewport });
        cancelPage = () => render.cancel();
        await render.promise;
        signal.throwIfAborted();
        const url = canvas.toDataURL("image/png");
        if (!url.startsWith("data:image/png;base64,"))
          throw Error("invalid_study_pdf");
        images.push(url);
      } finally {
        cancelPage = undefined;
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
    return images;
  } finally {
    signal.removeEventListener("abort", abort);
    await (dispose ?? task.destroy());
    if (data.byteLength) data.fill(0);
  }
}
