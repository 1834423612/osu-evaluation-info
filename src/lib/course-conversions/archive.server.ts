import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { queryDatabase } from "../db.ts";
import { ACTIVE_CONVERSION_EDITION as edition } from "./edition.ts";

const decompress = promisify(gunzip);
const selectEdition =
  "FROM osu_catalog.course_conversion_edition WHERE source_sha256 = $1 AND dataset_sha256 = $2";
const keys = [edition.sourceSha256, edition.datasetSha256];

export type ConversionManifest = {
  schemaVersion: number;
  title: string;
  sourceUrl: string;
  sourceSha256: string;
  equivalenciesAsOf: string;
  pageCount: number;
  groupCount: number;
  rowCount: number;
  datasetSha256: string;
};

async function readManifest() {
  const { rows } = await queryDatabase<{ text: string }>(
    "SELECT manifest::text AS text " + selectEdition,
    keys,
  );
  const text = rows[0]?.text;
  if (
    !text ||
    createHash("sha256").update(text).digest("hex") !== edition.manifestSha256
  )
    throw Error("Course conversion manifest missing or inconsistent");
  const manifest = JSON.parse(text) as ConversionManifest;
  if (
    manifest.datasetSha256 !== edition.datasetSha256 ||
    manifest.sourceSha256 !== edition.sourceSha256
  )
    throw Error("Course conversion edition mismatch");
  return { manifest, text };
}

async function readCompressedData() {
  const { rows } = await queryDatabase<{
    dataset_gzip: Buffer;
    dataset_bytes: number;
  }>("SELECT dataset_gzip, dataset_bytes " + selectEdition, keys);
  const record = rows[0];
  if (
    !record ||
    !Buffer.isBuffer(record.dataset_gzip) ||
    record.dataset_bytes <= 0
  )
    throw Error("Course conversion data unavailable");
  return { gzip: record.dataset_gzip, bytes: record.dataset_bytes };
}

// A deployed edition is immutable. Retry on the next request after a transient DB failure.
let manifestRead: ReturnType<typeof readManifest> | undefined;
let datasetRead: ReturnType<typeof readCompressedData> | undefined;
export function getConversionManifest() {
  return (manifestRead ??= readManifest().catch((error) => {
    manifestRead = undefined;
    throw error;
  }));
}
export function getCompressedConversions() {
  return (datasetRead ??= readCompressedData().catch((error) => {
    datasetRead = undefined;
    throw error;
  }));
}
export async function readConversionArchive() {
  const [{ manifest }, { gzip, bytes }] = await Promise.all([
    getConversionManifest(),
    getCompressedConversions(),
  ]);
  const data = await decompress(gzip, { maxOutputLength: bytes });
  if (
    data.length !== bytes ||
    createHash("sha256").update(data).digest("hex") !== edition.datasetSha256
  )
    throw Error("Course conversion dataset checksum mismatch");
  return { manifest, data };
}
