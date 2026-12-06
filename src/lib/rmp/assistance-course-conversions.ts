import {
  ACTIVE_CONVERSION_EDITION,
  conversionEditionPath,
} from "../course-conversions/edition.ts";
const pinnedGuide = conversionEditionPath(ACTIVE_CONVERSION_EDITION);
/** Public reference links are relative to the origin selected by the operator. */
export const publicCourseConversions = {
  search: "/api/course-conversions?q={query}",
  data: "/data/course-conversions/quarter-semester.jsonl",
  manifest: "/data/course-conversions/manifest.json",
  compressed: pinnedGuide + "/quarter-semester.jsonl.gz",
  editionManifest: pinnedGuide + "/manifest.json",
  authentication: "none",
} as const;

export const courseConversionInstructions = `For quarter-to-semester conversions, GET ${publicCourseConversions.search} on the configured application origin, replacing {query} with a URL-encoded course label or title. Use ${publicCourseConversions.manifest} for dataset provenance and ${publicCourseConversions.data} for the full JSONL data. For bulk work, download the pinned gzip once from ${publicCourseConversions.compressed}, verify its decompressed SHA-256 against ${publicCourseConversions.editionManifest} and reuse it locally. Fetch public references without a bearer token. Incomplete wording, missing terms and approximate matches are leads for review. Verify the course codes, conversion direction and conditions on the original PDF page and cite that page. The PDF documents course relationships; teaching assignments require separate instructor and campus evidence.`;
