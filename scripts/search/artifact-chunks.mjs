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
export function splitSearchArtifact(json) {
  let start = 0,
    fingerprint = 0,
    total = 0;
  const digest = createHash("sha256"),
    parts = [];
  for (let end = 1; end <= json.length; end++) {
    fingerprint = ((fingerprint << 1) + gear[json[end - 1]]) >>> 0;
    const length = end - start;
    if (
      end !== json.length &&
      length < 128 * 1024 &&
      (length < 16 * 1024 || (fingerprint & 32767) !== 0)
    )
      continue;
    const payload = gzipSync(json.subarray(start, end));
    digest.update(payload);
    total += payload.length;
    parts.push({
      payload,
      digest: createHash("sha256").update(payload).digest(),
    });
    start = end;
    fingerprint = 0;
  }
  if (total > 192 * 1024 * 1024)
    throw Error("Prepared search corpus exceeds size limit");
  return { parts, digest: digest.digest("hex") };
}

export async function saveSearchChunks(
  client,
  snapshot,
  version,
  json,
  signature,
) {
  const { parts, digest } = splitSearchArtifact(json);
  // Bound driver buffers and round trips. Upserts also repair a damaged chunk.
  for (let i = 0; i < parts.length; i += 64) {
    const batch = [
      ...new Map(
        parts.slice(i, i + 64).map((p) => [p.digest.toString("hex"), p]),
      ).values(),
    ];
    await client.query(
      `INSERT INTO osu_catalog.search_chunks AS old(digest,payload)
      SELECT * FROM unnest($1::bytea[],$2::bytea[]) ON CONFLICT(digest) DO UPDATE SET payload=EXCLUDED.payload
      WHERE old.payload IS DISTINCT FROM EXCLUDED.payload`,
      [batch.map((p) => p.digest), batch.map((p) => p.payload)],
    );
  }
  await client.query(
    `INSERT INTO osu_catalog.search_artifacts(run_id,term_code,format_version,parts,digest,payload_run,source_signature)
    VALUES($1,$2,$3,$4,$5,$1,$6) ON CONFLICT(run_id,term_code,format_version) DO UPDATE
    SET payload=NULL,parts=EXCLUDED.parts,digest=EXCLUDED.digest,payload_run=EXCLUDED.payload_run,source_signature=EXCLUDED.source_signature,prepared_at=now()`,
    [
      snapshot.run,
      snapshot.term,
      version,
      parts.map((p) => p.digest),
      digest,
      signature,
    ],
  );
}
