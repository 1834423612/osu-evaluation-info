import { getDatabasePool } from "@/lib/db";
import { referenceReader } from "@/lib/planning/reference-database";
import { readReference } from "@/lib/planning/reference-http";

export const runtime = "nodejs";
// Use the published catalog's existing pool. This edition and the live course
// identity tables belong together, independent of the historic PDF index.
let cached: ReturnType<typeof referenceReader> | undefined;
export function GET(request: Request) {
  return readReference(
    request,
    () => (cached ??= referenceReader(getDatabasePool())),
  );
}
