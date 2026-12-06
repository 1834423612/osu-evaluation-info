import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { parseGuideQuery } from "../../src/lib/course-conversions/search.ts";
import {
  openOfflineGuide,
  queryCourseConversions,
} from "../../src/lib/course-conversions/guide.server.ts";

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      page: { type: "string" },
      "page-size": { type: "string" },
      "data-dir": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help)
    console.log(
      'Usage: node scripts/rmp/query-course-conversions.mjs "ArtsCol 350" [--page 1] [--page-size 20] [--data-dir DIR]\nWith --data-dir, read manifest.json and quarter-semester.jsonl offline. Otherwise use DATABASE_URL when configured, or the published course search.',
    );
  else {
    const q = positionals.join(" ").trim();
    if (!q)
      throw Error(
        "Enter a subject and course number, subject name or course title. See --help.",
      );
    const params = new URLSearchParams({ q });
    if (values.page !== undefined) params.set("page", values.page);
    if (values["page-size"] !== undefined)
      params.set("pageSize", values["page-size"]);
    const input = parseGuideQuery(params);
    const root = fileURLToPath(new URL("../../", import.meta.url));
    let result;
    if (values["data-dir"]) {
      const search = await openOfflineGuide(values["data-dir"], root);
      result = search(input);
    } else if (process.env.DATABASE_URL?.trim()) {
      const { getDatabasePool } = await import("../../src/lib/db.ts");
      try {
        result = await queryCourseConversions(input, root);
      } finally {
        await getDatabasePool().end();
      }
    } else {
      const response = await fetch(
        "https://osu-course.kjch.net/api/course-conversions?" + params,
        { signal: AbortSignal.timeout(12000) },
      );
      if (!response.ok)
        throw Error("Published guide query failed (" + response.status + ").");
      result = await response.json();
    }
    console.log(JSON.stringify(result, null, 2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
