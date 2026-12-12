import { downloadConversions } from "../../../../lib/course-conversions/download.server.ts";
import { isDevSandbox } from "../../../../lib/development/sandbox.ts";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  if (isDevSandbox() && file === "source.pdf") {
    const { queryDatabase } = await import("../../../../lib/db.ts");
    const { ACTIVE_CONVERSION_EDITION: edition } =
      await import("../../../../lib/course-conversions/edition.ts");
    const { rows } = await queryDatabase<{ source_pdf: Buffer }>(
      "SELECT source_pdf FROM osu_catalog.course_conversion_edition WHERE source_sha256=$1 AND dataset_sha256=$2",
      [edition.sourceSha256, edition.datasetSha256],
    );
    if (!rows[0]) return new Response(null, { status: 404 });
    const bytes = rows[0].source_pdf;
    return new Response(
      request.method === "HEAD" ? null : new Uint8Array(bytes),
      {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": String(bytes.length),
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }
  return downloadConversions(request, file);
}
export const HEAD = GET;
