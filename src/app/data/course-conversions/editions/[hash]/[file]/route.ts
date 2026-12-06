import { getEditionReaders } from "../../../../../../lib/course-conversions/archive.server.ts";
import { CONVERSION_EDITIONS } from "../../../../../../lib/course-conversions/edition.ts";
import { downloadConversions } from "../../../../../../lib/course-conversions/download.server.ts";

export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ hash: string; file: string }> },
) {
  const { hash, file } = await params;
  const edition = CONVERSION_EDITIONS.find((e) => e.datasetSha256 === hash);
  if (!edition)
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  return downloadConversions(
    request,
    file,
    getEditionReaders(edition),
    edition,
    true,
  );
}
export const HEAD = GET;
