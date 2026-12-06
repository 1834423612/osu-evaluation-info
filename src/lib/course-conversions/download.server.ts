import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import {
  getCompressedConversions,
  getConversionManifest,
} from "./archive.server.ts";
import { ACTIVE_CONVERSION_EDITION as edition } from "./edition.ts";

const dataFile = "quarter-semester.jsonl";
const manifestFile = "manifest.json";
const readers = { getCompressedConversions, getConversionManifest };

function acceptsGzip(value: string) {
  const weights = new Map(
    value
      .toLowerCase()
      .split(",")
      .map((item) => {
        const [coding, ...params] = item.trim().split(";");
        const q = params.find((p) => p.trim().startsWith("q="));
        return [coding, q === undefined ? 1 : Number(q.trim().slice(2))];
      }),
  );
  return (weights.get("gzip") ?? weights.get("*") ?? 0) > 0;
}

export async function downloadConversions(
  request: Request,
  file: string,
  archive = readers,
) {
  const manifest = file === manifestFile;
  const gzFile = file === dataFile + ".gz";
  if (!manifest && !gzFile && file !== dataFile)
    return new Response(null, { status: 404 });
  const gzip =
    !manifest &&
    !gzFile &&
    acceptsGzip(request.headers.get("accept-encoding") || "");
  const hash = manifest ? edition.manifestSha256 : edition.datasetSha256;
  const etag = `W/"${hash}${gzFile ? "-gzip" : ""}"`;
  const headers = new Headers({
    "Content-Type": manifest
      ? "application/json; charset=utf-8"
      : gzFile
        ? "application/gzip"
        : "application/x-ndjson; charset=utf-8",
    "Cache-Control": "public, max-age=3600, s-maxage=86400",
    "X-Content-Type-Options": "nosniff",
    ETag: etag,
  });
  if (file === dataFile) headers.set("Vary", "Accept-Encoding");
  if (gzip) headers.set("Content-Encoding", "gzip");
  if (!manifest)
    headers.set("Content-Disposition", `attachment; filename="${file}"`);
  const validators = request.headers
    .get("if-none-match")
    ?.split(",")
    .map((t) => t.trim().replace(/^W\//, ""));
  if (validators?.includes("*") || validators?.includes(etag.slice(2)))
    return new Response(null, { status: 304, headers });
  try {
    if (manifest) {
      const { text } = await archive.getConversionManifest();
      return new Response(request.method === "HEAD" ? null : text, { headers });
    }
    const { gzip: packed, bytes } = await archive.getCompressedConversions();
    if (gzip || gzFile || request.method === "HEAD")
      headers.set(
        "Content-Length",
        String(gzip || gzFile ? packed.length : bytes),
      );
    if (request.method === "HEAD") return new Response(null, { headers });
    if (gzip || gzFile)
      return new Response(new Uint8Array(packed), { headers });
    const stream = Readable.from([packed]).pipe(createGunzip());
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers,
    });
  } catch {
    return Response.json(
      { error: "Course conversion archive unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
