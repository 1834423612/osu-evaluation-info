import { downloadConversions } from "../../../../lib/course-conversions/download.server.ts";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  return downloadConversions(request, (await params).file);
}
export const HEAD = GET;
