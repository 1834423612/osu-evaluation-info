import { z } from "zod";
import { planningTable as t } from "../../../src/lib/planning/namespace.ts";
import {
  extractWorkload,
  workloadVersion,
} from "../../../src/lib/syllabus/workload.ts";
import { transaction } from "./schema.mjs";

export const workloadIdentity = z.strictObject({
  code: z.string().regex(/^[a-zA-Z0-9]{6,32}$/),
  termId: z.uuid(),
  entityId: z.uuid(),
  termCode: z.string().regex(/^1\d\d[248]$/),
  subject: z.string().regex(/^[A-Z][A-Z&]{1,11}$/),
  catalogNumber: z.string().regex(/^\d{4}(?:\.\d{1,2})?[A-Z]?$/),
  classNumber: z.string().regex(/^\d{1,12}$/),
  snapshotId: z.uuid(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
});

/** Read just one sanitized archive revision. No live fetch, instructors or historical fallback. */
export async function materializeWorkload(client, key) {
  const target = workloadIdentity.parse(key);
  return transaction(client, async (db) => {
    const { rows } = await db.query(
      'SELECT d.code,d.snapshot_id AS "snapshotId",d.content_hash AS "contentHash",d.data FROM osu_syllabus.document_versions d JOIN osu_syllabus.entries e USING(code) WHERE d.code=$1 AND d.snapshot_id=$2 AND d.content_hash=$3 AND e.term_id=$4 AND e.term_code=$5 AND e.entity_id=$6 AND e.subject=$7 AND e.catalog_number=$8 AND e.class_number=$9',
      [
        target.code,
        target.snapshotId,
        target.contentHash,
        target.termId,
        target.termCode,
        target.entityId,
        target.subject,
        target.catalogNumber,
        target.classNumber,
      ],
    );
    if (rows.length !== 1) throw Error("Missing exact syllabus version");
    const result = extractWorkload(rows[0], target);
    if (result.status !== "current") throw Error("Syllabus identity changed");
    for (const [ordinal, item] of result.features.entries()) {
      const values = [
        target.code,
        target.snapshotId,
        target.contentHash,
        workloadVersion,
        item.name,
        ordinal,
        JSON.stringify(target),
        JSON.stringify(item.value),
        JSON.stringify({ component: item.componentId, line: item.line }),
        JSON.stringify(result.issues),
      ];
      await db.query(
        "INSERT INTO " +
          t("syllabus_feature") +
          "(code,snapshot_id,content_hash,extractor_version,feature,ordinal,scope,value,locator,issues) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING",
        values,
      );
      const match = await db.query(
        "SELECT 1 FROM " +
          t("syllabus_feature") +
          " WHERE code=$1 AND snapshot_id=$2 AND content_hash=$3 AND extractor_version=$4 AND feature=$5 AND ordinal=$6 AND scope=$7::jsonb AND value=$8::jsonb AND locator=$9::jsonb AND issues=$10::jsonb",
        values,
      );
      if (!match.rows.length)
        throw Error("Immutable syllabus feature mismatch");
    }
    return result;
  });
}
