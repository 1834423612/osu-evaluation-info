import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

// Content-defined boundaries keep later blocks reusable after a record changes
// length. Each block is a gzip member; PostgreSQL can concatenate the existing
// wire format for the same bounded, checksum-verified reader.
const gear = new Uint32Array(256);
let seed = 0x71e2bac5;
for (let i = 0; i < gear.length; i++) {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  gear[i] = seed >>> 0;
}
function* compressedBlocks(json) {
  let start = 0,
    fingerprint = 0;
  for (let end = 1; end <= json.length; end++) {
    fingerprint = ((fingerprint << 1) + gear[json[end - 1]]) >>> 0;
    const length = end - start;
    if (
      end !== json.length &&
      length < 128 * 1024 &&
      (length < 16 * 1024 || (fingerprint & 32767) !== 0)
    )
      continue;
    yield gzipSync(json.subarray(start, end));
    start = end;
    fingerprint = 0;
  }
}

async function writeBlocks(client, batch) {
  const blocks = [...batch.values()];
  await client.query(
    `INSERT INTO osu_catalog.search_chunks AS old(digest,payload)
     SELECT incoming.* FROM unnest($1::bytea[],$2::bytea[]) incoming(digest,payload)
     WHERE NOT EXISTS(SELECT 1 FROM osu_catalog.search_chunks existing
       WHERE existing.digest=incoming.digest AND existing.payload=incoming.payload)
     ON CONFLICT(digest) DO UPDATE SET payload=EXCLUDED.payload
     WHERE old.payload IS DISTINCT FROM EXCLUDED.payload`,
    [blocks.map((block) => block.digest), blocks.map((block) => block.payload)],
  );
}

export async function saveSearchChunks(
  client,
  snapshot,
  version,
  json,
  signature,
  sealed,
) {
  const wire = createHash("sha256"),
    parts = [],
    batch = new Map();
  let compressedBytes = 0;
  for (const payload of compressedBlocks(json)) {
    compressedBytes += payload.length;
    if (compressedBytes > 192 * 1024 * 1024)
      throw Error("Prepared search corpus exceeds size limit");
    wire.update(payload);
    const digest = createHash("sha256").update(payload).digest();
    parts.push(digest);
    batch.set(digest.toString("hex"), { digest, payload });
    if (batch.size === 64) {
      await writeBlocks(client, batch);
      batch.clear();
    }
  }
  if (batch.size) await writeBlocks(client, batch);
  await client.query(
    `INSERT INTO osu_catalog.search_artifacts(run_id,term_code,format_version,parts,digest,payload_run,source_signature${sealed ? ",manifest_seal" : ""})
    VALUES($1,$2,$3,$4,$5,$1,$6${sealed ? ",osu_catalog.search_manifest_seal($1,$2,$3,$1,$5,$4,$6)" : ""}) ON CONFLICT(run_id,term_code,format_version) DO UPDATE
    SET payload=NULL,parts=EXCLUDED.parts,digest=EXCLUDED.digest,payload_run=EXCLUDED.payload_run,source_signature=EXCLUDED.source_signature${sealed ? ",manifest_seal=EXCLUDED.manifest_seal" : ""},prepared_at=now()`,
    [
      snapshot.run,
      snapshot.term,
      version,
      parts,
      wire.digest("hex"),
      signature,
    ],
  );
}
