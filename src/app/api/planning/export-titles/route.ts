import { getDatabasePool } from "@/lib/db";
import { readExportTitles } from "@/lib/planning/export-title-reader";

export const runtime = "nodejs";

export function GET(request: Request) {
  return readExportTitles(request, getDatabasePool);
}
