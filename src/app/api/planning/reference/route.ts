import { getDatabasePool } from "@/lib/db";
import { referenceReader } from "@/lib/planning/reference-database";
import { readReference } from "@/lib/planning/reference-http";

export const runtime = "nodejs";
// Use the published catalog's existing pool. This edition and the live course
// identity tables belong together, independent of the historic PDF index.
let cached: ReturnType<typeof referenceReader> | undefined;
function sharedReader() {
  // Preserve the reader's bounded history cache across requests. Validation
  // happens first, so unsupported dimensions never open a database pool.
  return (cached ??= referenceReader(getDatabasePool()));
}
export function GET(request: Request) {
  return readReference(request, sharedReader);
}
