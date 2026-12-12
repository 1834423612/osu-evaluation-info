import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  createGuideIndex,
  insufficientGuideQuery,
  searchGuide,
  type GuideQuery,
  type GuideRow,
} from "./search.ts";

import { ACTIVE_CONVERSION_EDITION } from "./edition.ts";
import { isDevSandbox } from "../development/sandbox.ts";
import type { ConversionManifest } from "./archive.server.ts";
type GuideSource = ConversionManifest;
type Archive = { manifest: unknown; data: Buffer };

async function guideFromArchive({ manifest, data }: Archive, root: string) {
  const {
    title,
    sourceUrl,
    sourceSha256,
    equivalenciesAsOf,
    pageCount,
    groupCount,
    rowCount,
    datasetSha256,
  } = manifest as GuideSource;
  if (createHash("sha256").update(data).digest("hex") !== datasetSha256)
    throw Error("Guide data checksum differs from manifest.");
  const rows = data
    .toString("utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as GuideRow);
  if (rows.length !== rowCount)
    throw Error("Guide data row count differs from manifest.");
  const subjects = JSON.parse(
    await readFile(join(root, "data/planning/subjects.json"), "utf8"),
  ).subjects;
  const index = createGuideIndex(rows, subjects);
  if (index.groups.size !== groupCount)
    throw Error("Guide data group count differs from manifest.");
  return {
    index,
    source: {
      title,
      sourceUrl,
      sourceSha256,
      equivalenciesAsOf,
      pageCount,
      groupCount,
      rowCount,
      datasetSha256,
    },
  };
}
async function publishedGuide(root: string) {
  const { readConversionArchive } = await import("./archive.server.ts");
  return guideFromArchive(await readConversionArchive(), root);
}
// Each deployment pins an immutable edition. Failed reads can retry without a process restart.
let pending: ReturnType<typeof publishedGuide> | undefined;
export async function queryCourseConversions(
  input: GuideQuery,
  root = process.cwd(),
) {
  if (insufficientGuideQuery(input.q) && !isDevSandbox())
    return {
      query: input.q,
      match: "insufficient" as const,
      total: 0,
      page: input.page,
      pageSize: input.pageSize,
      items: [],
      source: {
        title: "Quarter to Semester Conversion Guide",
        sourceUrl: "https://registrar.osu.edu/media/1526/q2s_guide.pdf",
        sourceSha256: ACTIVE_CONVERSION_EDITION.sourceSha256,
        datasetSha256: ACTIVE_CONVERSION_EDITION.datasetSha256,
        equivalenciesAsOf: "2014-07-03",
        pageCount: 405,
        groupCount: 11847,
        rowCount: 14128,
      },
    };
  pending ??= publishedGuide(root).catch((error) => {
    pending = undefined;
    throw error;
  });
  const { index, source } = await pending;
  return { ...searchGuide(index, input), source };
}
export async function openOfflineGuide(dataDir: string, root: string) {
  const [manifest, data] = await Promise.all([
    readFile(join(dataDir, "manifest.json"), "utf8"),
    readFile(join(dataDir, "quarter-semester.jsonl")),
  ]);
  const { index, source } = await guideFromArchive(
    { manifest: JSON.parse(manifest), data },
    root,
  );
  return (input: GuideQuery) => ({ ...searchGuide(index, input), source });
}
