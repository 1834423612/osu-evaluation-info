import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { queryDatabase } from "../db.ts";
import {
  ACTIVE_CONVERSION_EDITION,
  type ConversionEdition,
} from "./edition.ts";

const decompress = promisify(gunzip);
const selectEdition =
  "FROM osu_catalog.course_conversion_edition WHERE source_sha256 = $1 AND dataset_sha256 = $2 AND manifest_sha256 = $3";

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

async function readManifest(edition: ConversionEdition) {
  const { rows } = await queryDatabase<{ text: string }>(
    "SELECT manifest::text AS text " + selectEdition,
    [edition.sourceSha256, edition.datasetSha256, edition.manifestSha256],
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

async function readCompressedData(edition: ConversionEdition) {
  const { rows } = await queryDatabase<{
    dataset_gzip: Buffer;
    dataset_bytes: number;
  }>("SELECT dataset_gzip, dataset_bytes " + selectEdition, [
    edition.sourceSha256,
    edition.datasetSha256,
    edition.manifestSha256,
  ]);
  const record = rows[0];
  if (
    !record ||
    !Buffer.isBuffer(record.dataset_gzip) ||
    record.dataset_bytes !== edition.datasetBytes
  )
    throw Error("Course conversion data unavailable");
  return { gzip: record.dataset_gzip, bytes: record.dataset_bytes };
}

// Register readers only for release-pinned editions. Failed reads are not cached.
function memoizeRead<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return () =>
    (pending ??= load().catch((error) => {
      pending = undefined;
      throw error;
    }));
}
function editionReaders(edition: ConversionEdition) {
  const getConversionManifest = memoizeRead(() => readManifest(edition));
  const packed = memoizeRead(() => readCompressedData(edition));
  const getData = memoizeRead(async () => {
    const { gzip, bytes } = await packed();
    const data = await decompress(gzip, {
      maxOutputLength: edition.datasetBytes,
    });
    if (
      data.length !== bytes ||
      createHash("sha256").update(data).digest("hex") !== edition.datasetSha256
    )
      throw Error("Course conversion dataset checksum mismatch");
    return data;
  });
  const getGzip = memoizeRead(async () => {
    const { gzip } = await packed();
    // Restoring with a different gzip implementation can produce another valid
    // encoding. In that case check the logical dataset before serving it.
    if (createHash("sha256").update(gzip).digest("hex") !== edition.gzipSha256)
      await getData();
    return gzip;
  });
  // HEAD can report the size of the archived gzip without transferring its contents.
  const getGzipLength = memoizeRead(async () => {
    const { rows } = await queryDatabase<{ bytes: number }>(
      "SELECT octet_length(dataset_gzip) AS bytes " + selectEdition,
      [edition.sourceSha256, edition.datasetSha256, edition.manifestSha256],
    );
    if (!rows[0]?.bytes) throw Error("Course conversion data unavailable");
    return rows[0].bytes;
  });
  return { getConversionManifest, getData, getGzip, getGzipLength };
}
const readers = new Map<ConversionEdition, ReturnType<typeof editionReaders>>();
export function getEditionReaders(edition: ConversionEdition) {
  let found = readers.get(edition);
  if (!found) {
    found = editionReaders(edition);
    readers.set(edition, found);
  }
  return found;
}
export async function readConversionArchive() {
  const archive = getEditionReaders(ACTIVE_CONVERSION_EDITION);
  const [{ manifest }, data] = await Promise.all([
    archive.getConversionManifest(),
    archive.getData(),
  ]);
  return { manifest, data };
}
