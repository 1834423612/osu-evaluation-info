import { guideHttpResponse } from "../../../lib/course-conversions/query-http.ts";
export const runtime = "nodejs";
export function GET(request: Request) {
  return guideHttpResponse(request);
}
export const HEAD = GET;
