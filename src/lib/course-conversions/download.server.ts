import { getEditionReaders } from "./archive.server.ts";
import {
  ACTIVE_CONVERSION_EDITION,
  conversionEditionPath,
  type ConversionEdition,
} from "./edition.ts";

const dataFile = "quarter-semester.jsonl";
const manifestFile = "manifest.json";

export async function downloadConversions(
  request: Request,
  file: string,
  archive = getEditionReaders(ACTIVE_CONVERSION_EDITION),
  edition: ConversionEdition = ACTIVE_CONVERSION_EDITION,
  pinned = false,
) {
  const manifest = file === manifestFile;
  const gzFile = file === dataFile + ".gz";
  if (!manifest && !gzFile && file !== dataFile)
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  const hash = manifest ? edition.manifestSha256 : edition.datasetSha256;
  const etag = `W/"${hash}${gzFile ? "-gzip" : manifest ? "" : "-jsonl"}"`;
  const canonical = conversionEditionPath(edition) + "/" + file;
  if (new URL(request.url).search) {
    return new Response(null, {
      status: 308,
      headers: {
        Location: pinned ? canonical : "/data/course-conversions/" + file,
        "Cache-Control": "no-store",
      },
    });
  }
  const edge = pinned
    ? "public, max-age=31536000, immutable"
    : "public, max-age=60, must-revalidate";
  const headers = new Headers({
    "Content-Type": manifest
      ? "application/json; charset=utf-8"
      : gzFile
        ? "application/gzip"
        : "application/x-ndjson; charset=utf-8",
    "Cache-Control": pinned ? edge : "public, max-age=0, must-revalidate",
    "CDN-Cache-Control": edge,
    "Cloudflare-CDN-Cache-Control": edge,
    "Content-Location": canonical,
    Link: "<" + canonical + '>; rel="canonical"',
    "X-Content-Type-Options": "nosniff",
    ETag: etag,
  });
  if (!manifest)
    headers.set("Content-Disposition", `attachment; filename="${file}"`);
  const validators = request.headers
    .get("if-none-match")
    ?.split(",")
    .map((t) => t.trim().replace(/^W\//, ""));
  try {
    const cached =
      validators?.includes("*") || validators?.includes(etag.slice(2));
    if (cached || request.method === "HEAD") {
      const gzipBytes = await archive.getGzipLength();
      if (cached) return new Response(null, { status: 304, headers });
      headers.set(
        "Content-Length",
        String(
          manifest
            ? edition.manifestBytes
            : gzFile
              ? gzipBytes
              : edition.datasetBytes,
        ),
      );
      return new Response(null, { headers });
    }
    if (manifest) {
      const { text } = await archive.getConversionManifest();
      return new Response(text, { headers });
    }
    if (gzFile) {
      const gzip = await archive.getGzip();
      headers.set("Content-Length", String(gzip.length));
      return new Response(new Uint8Array(gzip), { headers });
    }
    // Let the HTTP platform negotiate transfer encoding. Stream bounded slices
    // of the validated buffer with backpressure, including on large responses.
    const data = await archive.getData();
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset === data.length) {
          controller.close();
          return;
        }
        const chunk = data.subarray(offset, offset + 65536);
        offset += chunk.length;
        controller.enqueue(chunk);
      },
    });
    return new Response(stream, { headers });
  } catch {
    return Response.json(
      { error: "Course conversion archive unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
