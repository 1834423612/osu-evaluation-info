import { getDatabasePool } from "@/lib/db";
import { educationReader } from "@/lib/planning/education-database";
import { readEducation } from "@/lib/planning/education-http";
export const runtime = "nodejs";
let cached: ReturnType<typeof educationReader> | undefined;
export function GET(request: Request) {
  return readEducation(
    request,
    () => (cached ??= educationReader(getDatabasePool())),
  );
}
