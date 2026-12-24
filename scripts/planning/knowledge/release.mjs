import { workloadIdentity } from "./workload.mjs";
import { workloadVersion } from "../../../src/lib/syllabus/workload.ts";
import { createHash } from "node:crypto";
import { z } from "zod";
import { guard, transaction } from "./schema.mjs";
import {
  planningSchema,
  planningTable as t,
} from "../../../src/lib/planning/namespace.ts";
import { publicUrl } from "../../../src/lib/planning/curriculum.ts";
import {
  knowledgeScope,
  knowledgeKinds,
  parseRule,
  termOrdinal,
} from "../../../src/lib/planning/knowledge.ts";
import { extractHtmlBlocks, inspectLayout } from "./layout.mjs";

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  return value;
}
const json = (value) => JSON.stringify(canonical(value));
export const hash = (value) =>
  createHash("sha256")
    .update(
      value instanceof Uint8Array || typeof value === "string"
        ? value
        : json(value),
    )
    .digest("hex");

const id = z.string().regex(/^[\w.-]{1,80}$/);
const checksum = z.string().regex(/^[a-f0-9]{64}$/);
const instant = z.iso.datetime({ offset: true });
const sourceSchema = z.strictObject({
  sourceKey: id,
  url: publicUrl,
  owner: id,
  kind: z.enum(knowledgeKinds),
  policy: z.strictObject({
    archive: z.literal(true),
    excerpt: z.boolean(),
    display: z.boolean(),
  }),
  workload: workloadIdentity.optional(),
  scope: knowledgeScope,
  semanticKey: id,
  course: z.string().regex(/^[A-Z][A-Z&]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/),
  from: z.string(),
  until: z.string(),
  block: z.number().int().nonnegative(),
  adapter: id,
  checkedAt: instant,
  expiresAt: instant,
});
const releaseSchema = z.strictObject({
  referenceEdition: id,
  catalogPublication: id,
  previous: checksum.nullable(),
  asOf: instant,
});
const reviewSchema = z.strictObject({
  claimId: checksum,
  decision: z.enum(["approved", "pending", "rejected", "revoked"]),
  reason: z.string().trim().min(1).max(400),
  role: id,
  reviewedAt: instant,
});
async function insert(db, table, fields, values) {
  const keys = fields.split(",");
  const placeholders = keys.map((_, i) => "$" + (i + 1));
  const result = await db.query(
    "INSERT INTO " +
      t(table) +
      "(" +
      fields +
      ") VALUES (" +
      placeholders.join(",") +
      ") ON CONFLICT DO NOTHING RETURNING 1",
    values,
  );
  if (result.rows.length) return;
  const check = await db.query(
    "SELECT 1 FROM " +
      t(table) +
      " WHERE " +
      keys
        .map((k, i) => k + " IS NOT DISTINCT FROM " + placeholders[i])
        .join(" AND "),
    values,
  );
  if (!check.rows.length) throw Error("Immutable " + table + " mismatch");
}

/** Ingest only an explicitly selected supported field. The bytes are archived before any decision.
 * An unrecognized expression is left for manual review, never inferred from surrounding prose. */
export async function ingestField(client, input, content, subjects) {
  const source = sourceSchema.parse(input);
  if (
    !(content instanceof Uint8Array) ||
    !content.length ||
    content.length > 8388608
  )
    throw Error("Invalid asset");
  if (
    termOrdinal(source.from) >= termOrdinal(source.until) ||
    Date.parse(source.checkedAt) >= Date.parse(source.expiresAt)
  )
    throw Error("Invalid interval");
  const sha = hash(content),
    document = sha + ":" + source.url;
  const html = new TextDecoder("utf-8", { fatal: true }).decode(content);
  if (
    /<input[^>]*password|<form|<script|@|(?:final)?grade\s*[:=]|ignore (?:all|previous) instructions/i.test(
      html,
    )
  )
    throw Error("Restricted field");
  const blocks = extractHtmlBlocks(html);
  const evidence = { blocks, adapter: source.adapter };
  if (inspectLayout(evidence).length) throw Error("Layout needs review");
  const block = blocks[source.block];
  if (!block || block.text.length > 240)
    throw Error("Missing supported evidence");
  const extraction = hash({ document, evidence });
  const locator = { block: source.block, start: block.start, end: block.end };
  const digest = hash(block.text);
  const span = hash({ extraction, locator, digest });
  const origin = { span, scope: source.scope };
  let rule;
  if (source.kind === "example_sequence") {
    const parts = block.text.split(" BEFORE ");
    if (
      parts.length !== 2 ||
      parts[0] !== source.course ||
      parts[0] === parts[1] ||
      parts.some((code) => parseRule(code, subjects, origin).op !== "course")
    )
      throw Error("Unrecognized sequence");
    rule = { ...origin, op: "before", before: parts[1] };
  } else if (source.kind === "workload") {
    const target = source.workload;
    const match = block.text.match(
      /^([A-Z&]+ \d{4}(?:\.\d{1,2})?[A-Z]?) (\d+) ((?:AU|SP|SU)20\d\d) (\d+(?:\.\d+)?) hours per week$/,
    );
    if (
      !match ||
      !target ||
      target.subject + " " + target.catalogNumber !== source.course ||
      source.course !== match[1] ||
      target.classNumber !== match[2] ||
      target.termCode !==
        "1" +
          match[3].slice(-2) +
          { AU: "8", SP: "2", SU: "4" }[match[3].slice(0, 2)] ||
      termOrdinal(match[3]) < termOrdinal(source.from) ||
      termOrdinal(match[3]) >= termOrdinal(source.until)
    )
      throw Error("Mismatched workload");
    rule = {
      ...origin,
      op: "workload",
      classNumber: match[2],
      term: match[3],
      weeklyHours: Number(match[4]),
      archive: target,
      extractor: workloadVersion,
    };
  } else rule = parseRule(block.text, subjects, origin);
  const predicate = {
    text: block.text,
    rule,
    from: source.from,
    until: source.until,
  };
  const claimId = hash({
    span,
    kind: source.kind,
    semanticKey: source.semanticKey,
    scope: source.scope,
    predicate,
    course: source.course,
  });
  return transaction(client, async (db) => {
    if (rule.op === "workload") await requireHours(db, rule);
    await insert(
      db,
      "academic_source",
      "source_key,canonical_url,owner_unit,kind,policy",
      [
        source.sourceKey,
        source.url,
        source.owner,
        source.kind,
        json(source.policy),
      ],
    );
    await insert(db, "academic_source_scope", "source_key,scope", [
      source.sourceKey,
      json(source.scope),
    ]);
    await db.query(
      "INSERT INTO " +
        t("source_document") +
        " (id,source_url,sha256,fetched_at,media_type) VALUES ($1,$2,$3,$4,'text/html') ON CONFLICT DO NOTHING",
      [document, source.url, sha, source.checkedAt],
    );
    const valid = await db.query(
      "SELECT 1 FROM " +
        t("source_document") +
        " WHERE id=$1 AND source_url=$2 AND sha256=$3 AND media_type='text/html'",
      [document, source.url, sha],
    );
    if (!valid.rows.length) throw Error("Immutable source mismatch");
    await db.query(
      "INSERT INTO " +
        t("source_asset") +
        " (source_id,content,metadata) VALUES($1,$2,'{}') ON CONFLICT DO NOTHING",
      [document, content],
    );
    if (
      !(
        await db.query(
          "SELECT 1 FROM " +
            t("source_asset") +
            " WHERE source_id=$1 AND content=$2",
          [document, content],
        )
      ).rows.length
    )
      throw Error("Immutable bytes mismatch");
    await db.query(
      "INSERT INTO " +
        t("source_extraction") +
        " (id,source_id,parser_version,extracted_at,evidence) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
      [extraction, document, source.adapter, source.checkedAt, json(evidence)],
    );
    if (
      !(
        await db.query(
          "SELECT 1 FROM " +
            t("source_extraction") +
            " WHERE id=$1 AND source_id=$2 AND parser_version=$3 AND evidence=$4::jsonb",
          [extraction, document, source.adapter, json(evidence)],
        )
      ).rows.length
    )
      throw Error("Immutable extraction mismatch");
    await insert(
      db,
      "source_attempt",
      "run_id,source_key,attempt_no,checked_at,status,document_id",
      [
        hash({ document, checkedAt: source.checkedAt }),
        source.sourceKey,
        1,
        source.checkedAt,
        "downloaded",
        document,
      ],
    );
    await db.query(
      "UPDATE " +
        t("academic_source") +
        " SET status=CASE WHEN status IN ('withdrawn','restricted') THEN status ELSE 'available' END,last_success_document_id=$1,last_checked_at=$2,next_check_at=$3 WHERE source_key=$4 AND (last_checked_at IS NULL OR last_checked_at<$2 OR (last_checked_at=$2 AND last_success_document_id=$1))",
      [document, source.checkedAt, source.expiresAt, source.sourceKey],
    );
    await insert(
      db,
      "evidence_span",
      "span_id,extraction_id,locator,digest,excerpt",
      [
        span,
        extraction,
        json(locator),
        digest,
        source.policy.excerpt ? block.text : null,
      ],
    );
    await insert(
      db,
      "academic_claim",
      "claim_id,source_key,semantic_key,kind,scope,effective_from,until_exclusive,predicate,adapter,course,search_text",
      [
        claimId,
        source.sourceKey,
        source.semanticKey,
        source.kind,
        json(source.scope),
        termOrdinal(source.from),
        termOrdinal(source.until),
        json(predicate),
        source.adapter,
        source.course,
        source.kind.replaceAll("_", " ") +
          " " +
          source.course +
          " " +
          block.text,
      ],
    );
    await insert(db, "claim_evidence", "claim_id,span_id,relation", [
      claimId,
      span,
      "supports",
    ]);
    return claimId;
  });
}
export async function reviewClaim(db, data) {
  guard();
  const entry = reviewSchema.parse(data);
  const reviewId = hash(entry);
  const supported = await db.query(
    "SELECT 1 FROM " +
      t("claim_evidence") +
      " WHERE claim_id=$1 AND relation='supports'",
    [entry.claimId],
  );
  if (!supported.rows.length) throw Error("Evidence required");
  await insert(
    db,
    "claim_review",
    "review_id,claim_id,decision,reason,reviewed_at,reviewer_role,digest",
    [
      reviewId,
      entry.claimId,
      entry.decision,
      entry.reason,
      entry.reviewedAt,
      entry.role,
      entry.claimId,
    ],
  );
  return reviewId;
}
async function requireHours(db, rule) {
  const records = await db.query(
    "SELECT value FROM " +
      t("syllabus_feature") +
      " WHERE scope=$1::jsonb AND extractor_version=$2 AND feature='weeklyHours' AND issues='[]'::jsonb",
    [json(rule.archive), rule.extractor],
  );
  if (
    !records.rows.length ||
    records.rows.some((r) => r.value !== rule.weeklyHours)
  )
    throw Error("Unverified workload");
}
async function publishedEvidence(db, row) {
  if (row.predicate.rule.op === "workload")
    await requireHours(db, row.predicate.rule);
  const block = row.evidence.blocks[row.locator.block];
  if (
    !block ||
    row.sha256 !== hash(row.content) ||
    row.digest !== hash(block.text) ||
    block.text !== row.predicate.text ||
    row.extraction_id !==
      hash({ document: row.document, evidence: row.evidence }) ||
    row.span_id !==
      hash({
        extraction: row.extraction_id,
        locator: row.locator,
        digest: row.digest,
      }) ||
    row.claim_id !==
      hash({
        span: row.span_id,
        kind: row.kind,
        semanticKey: row.semantic_key,
        scope: row.scope,
        predicate: row.predicate,
        course: row.course,
      }) ||
    row.predicate.rule.span !== row.span_id ||
    row.effective_from !== termOrdinal(row.predicate.from) ||
    row.until_exclusive !== termOrdinal(row.predicate.until) ||
    row.adapter !== row.evidence.adapter ||
    row.document !== row.sha256 + ":" + row.canonical_url ||
    (row.excerpt !== null && row.excerpt !== block.text)
  )
    throw Error("Damaged evidence");
}

function evidenceSql() {
  return (
    " FROM " +
    t("academic_claim") +
    " c JOIN " +
    t("academic_source") +
    " s USING(source_key) JOIN " +
    t("claim_evidence") +
    " e USING(claim_id) JOIN " +
    t("evidence_span") +
    " b USING(span_id) JOIN " +
    t("source_extraction") +
    " x ON x.id=b.extraction_id JOIN " +
    t("source_document") +
    " d ON d.id=x.source_id JOIN " +
    t("source_asset") +
    " a ON a.source_id=d.id "
  );
}
const projection =
  "c.*,s.canonical_url,s.status,s.policy,s.last_success_document_id,s.next_check_at,b.span_id,b.locator,b.digest,b.excerpt,b.extraction_id,x.evidence,d.id AS document,d.sha256,a.content";
function semantics(row) {
  return json([
    row.semantic_key,
    row.scope,
    row.kind,
    row.course,
    row.predicate.rule.classNumber ?? null,
    row.predicate.rule.term ?? null,
  ]);
}
function withoutOrigin(rule) {
  if (rule.op === "before") return [rule.op, rule.before];
  if (rule.op === "workload")
    return [rule.op, rule.classNumber, rule.term, rule.weeklyHours];
  return rule.op === "course"
    ? rule.code
    : [rule.op, rule.count ?? null, rule.args.map(withoutOrigin)];
}
export async function buildManifest(db, binding) {
  guard();
  const inputs = releaseSchema.parse(binding);
  const { rows } = await db.query(
    "SELECT " +
      projection +
      ",r.review_id,r.decision,r.digest AS reviewed_digest" +
      ",(c.kind!='workload' OR " +
      planningSchema() +
      ".workload_current(c.predicate->'rule'->'archive')) AS is_current" +
      evidenceSql() +
      "LEFT JOIN LATERAL (SELECT * FROM " +
      t("claim_review") +
      " r WHERE r.claim_id=c.claim_id AND r.reviewed_at<=$1 ORDER BY reviewed_at DESC LIMIT 1) r ON true WHERE e.relation='supports' ORDER BY c.claim_id",
    [inputs.asOf],
  );
  const exclusions = [],
    members = [],
    notices = [],
    seen = new Set(),
    groups = new Map(),
    conflicts = new Set();
  for (const row of rows) {
    await publishedEvidence(db, row);
    const reason =
      row.status !== "available"
        ? row.status
        : !row.policy.display
          ? "restricted"
          : !row.is_current || row.document !== row.last_success_document_id
            ? "superseded"
            : !row.next_check_at ||
                Date.parse(row.next_check_at) <= Date.parse(inputs.asOf)
              ? "expired"
              : row.decision !== "approved" ||
                  row.reviewed_digest !== row.claim_id
                ? (row.decision ?? "pending")
                : null;
    if (reason) {
      exclusions.push({ claimId: row.claim_id, reason });
      continue;
    }
    const key = semantics(row);
    const group = groups.get(key) ?? [];
    for (const other of group) {
      if (
        other.effective_from < row.until_exclusive &&
        row.effective_from < other.until_exclusive &&
        json(withoutOrigin(row.predicate.rule)) !==
          json(withoutOrigin(other.predicate.rule))
      ) {
        conflicts.add(other.claim_id);
        conflicts.add(row.claim_id);
      }
    }
    group.push(row);
    groups.set(key, group);
  }
  for (const group of groups.values())
    for (const row of group) {
      const mirror = json([
        semantics(row),
        row.effective_from,
        row.until_exclusive,
        row.sha256,
        withoutOrigin(row.predicate.rule),
      ]);
      const reason = conflicts.has(row.claim_id)
        ? "conflict"
        : seen.has(mirror)
          ? "mirror"
          : null;
      if (reason) {
        exclusions.push({ claimId: row.claim_id, reason });
        if (reason === "conflict" && !seen.has(mirror))
          notices.push({
            claimId: row.claim_id,
            reviewId: row.review_id,
            source: row.sha256,
          });
        seen.add(mirror);
        continue;
      }
      seen.add(mirror);
      members.push({
        claimId: row.claim_id,
        reviewId: row.review_id,
        source: row.sha256,
        adapter: row.adapter,
        semanticKey: row.semantic_key,
        scope: row.scope,
        course: row.course,
        kind: row.kind,
      });
    }
  const { referenceEdition, catalogPublication, previous } = inputs;
  const manifest = {
    referenceEdition,
    catalogPublication,
    previous,
    members,
    notices,
    parserSet: [...new Set(members.map((m) => m.adapter))].sort(),
    counts: {
      members: members.length,
      review: notices.length,
      excluded: exclusions.length,
    },
    exclusions,
    version: 1,
  };
  return { releaseId: hash(manifest), manifest };
}

export async function verifyRelease(db, releaseId) {
  guard();
  const manifest = (
    await db.query(
      "SELECT manifest FROM " + t("knowledge_release") + " WHERE release_id=$1",
      [checksum.parse(releaseId)],
    )
  ).rows[0]?.manifest;
  if (!manifest || hash(manifest) !== releaseId)
    throw Error("Missing or damaged manifest");
  const { rows } = await db.query(
    "SELECT " +
      projection +
      ",r.review_id,m.state" +
      evidenceSql() +
      "JOIN " +
      t("knowledge_member") +
      " m ON m.claim_id=c.claim_id JOIN " +
      t("claim_review") +
      " r ON r.review_id=m.review_id AND r.claim_id=m.claim_id AND r.decision='approved' AND r.digest=m.claim_id WHERE m.release_id=$1 AND e.relation='supports'",
    [releaseId],
  );
  const byId = new Map(rows.map((row) => [row.claim_id, row]));
  if (
    rows.length !== manifest.members.length + manifest.notices.length ||
    byId.size !== rows.length
  )
    throw Error("Missing evidence");
  for (const member of [...manifest.members, ...manifest.notices]) {
    const row = byId.get(member.claimId);
    if (
      !row ||
      row.review_id !== member.reviewId ||
      row.sha256 !== member.source ||
      row.state !== (manifest.members.includes(member) ? "approved" : "review")
    )
      throw Error("Review snapshot mismatch");
    await publishedEvidence(db, row);
  }
  return manifest;
}

async function current(db) {
  // An empty channel has no row to lock. Serialize its first compare-and-swap as well.
  await db.query(
    "LOCK TABLE " + t("knowledge_active") + " IN SHARE ROW EXCLUSIVE MODE",
  );
  return (
    (
      await db.query(
        "SELECT release_id,revision FROM " +
          t("knowledge_active") +
          " WHERE channel='development' FOR UPDATE",
      )
    ).rows[0] ?? { release_id: null, revision: 0 }
  );
}
async function activate(db, releaseId, revision, reason) {
  const result =
    revision === 0
      ? await db.query(
          "INSERT INTO " +
            t("knowledge_active") +
            "(channel,release_id,revision) VALUES('development',$1,1) ON CONFLICT DO NOTHING RETURNING revision",
          [releaseId],
        )
      : await db.query(
          "UPDATE " +
            t("knowledge_active") +
            " SET release_id=$1,revision=revision+1,activated_at=now() WHERE channel='development' AND revision=$2 RETURNING revision",
          [releaseId, revision],
        );
  if (!result.rows.length) throw Error("Stale revision");
  await db.query(
    "INSERT INTO " +
      t("knowledge_activation") +
      "(channel,revision,release_id,reason) VALUES('development',$1,$2,$3)",
    [revision + 1, releaseId, reason],
  );
  return revision + 1;
}
export async function publish(client, binding, revision) {
  return transaction(client, async (db) => {
    const active = await current(db);
    const { manifest, releaseId } = await buildManifest(db, binding);
    if (active.release_id === releaseId)
      return { releaseId, revision: active.revision };
    if (active.revision !== revision || active.release_id !== binding.previous)
      throw Error("Stale revision");
    if (!manifest.members.length) throw Error("Empty release");
    if (active.release_id) {
      const prior = await verifyRelease(db, active.release_id);
      const required = (m) => json([m.semanticKey, m.scope, m.kind, m.course]);
      const keys = new Set(manifest.members.map(required));
      if (
        prior.members.length * 0.8 > manifest.members.length ||
        prior.members.some((item) => !keys.has(required(item)))
      )
        throw Error("Unexpected coverage drop");
    }
    await insert(db, "knowledge_release", "release_id,manifest", [
      releaseId,
      json(manifest),
    ]);
    for (const m of [...manifest.members, ...manifest.notices])
      await insert(
        db,
        "knowledge_member",
        "release_id,claim_id,review_id,state",
        [
          releaseId,
          m.claimId,
          m.reviewId,
          manifest.members.includes(m) ? "approved" : "review",
        ],
      );
    await verifyRelease(db, releaseId);
    return {
      releaseId,
      revision: await activate(db, releaseId, revision, "approved-build"),
    };
  });
}

export async function rollback(client, releaseId, expected, binding, reason) {
  return transaction(client, async (db) => {
    const active = await current(db);
    if (active.revision !== expected) throw Error("Stale revision");
    const previous = await verifyRelease(db, releaseId);
    const compatible =
      previous.referenceEdition === binding.referenceEdition &&
      previous.catalogPublication === binding.catalogPublication;
    return activate(
      db,
      compatible ? releaseId : null,
      expected,
      z.string().trim().min(1).max(400).parse(reason),
    );
  });
}

/** Store only safe diagnostics. Access and withdrawal decisions survive later network success. */
export async function recordFailure(client, input) {
  const item = z
    .strictObject({
      sourceKey: id,
      checkedAt: instant,
      status: z.enum(["unavailable", "withdrawn", "restricted", "expired"]),
      httpStatus: z.number().int().min(400).max(599).optional(),
    })
    .parse(input);
  return transaction(client, async (db) => {
    await insert(
      db,
      "source_attempt",
      "run_id,source_key,attempt_no,checked_at,status,http_status",
      [
        hash(item),
        item.sourceKey,
        1,
        item.checkedAt,
        item.status,
        item.httpStatus ?? null,
      ],
    );
    await db.query(
      "UPDATE " +
        t("academic_source") +
        " SET last_checked_at=$1,status=CASE WHEN status IN ('withdrawn','restricted') THEN status ELSE $2 END WHERE source_key=$3 AND (last_checked_at IS NULL OR last_checked_at<$1 OR (last_checked_at=$1 AND $2 IN ('withdrawn','restricted')))",
      [item.checkedAt, item.status, item.sourceKey],
    );
  });
}

/** Internal review projection only. Keep raw prose and reviewer identity out of the public API. */
export async function reviewQueue(db, binding) {
  const { manifest } = await buildManifest(db, binding);
  const pending = new Map(
    manifest.exclusions.map((row) => [row.claimId, row.reason]),
  );
  if (!pending.size) return [];
  const { rows } = await db.query(
    "SELECT c.claim_id,c.semantic_key,c.kind,c.course,c.scope,c.predicate->>'from' AS starts,c.predicate->>'until' AS ends,s.canonical_url,b.locator,b.excerpt,old.predicate->>'text' AS previous" +
      evidenceSql() +
      "LEFT JOIN LATERAL (SELECT prior.predicate FROM " +
      t("academic_claim") +
      " prior JOIN " +
      t("knowledge_member") +
      " m ON m.claim_id=prior.claim_id WHERE m.release_id=$1 AND m.state='approved' AND prior.semantic_key=c.semantic_key AND prior.course=c.course AND prior.scope=c.scope AND prior.kind=c.kind ORDER BY prior.claim_id LIMIT 1) old ON true WHERE e.relation='supports' ORDER BY c.claim_id",
    [binding.previous],
  );
  return rows
    .filter((row) => pending.has(row.claim_id))
    .map((row) => ({
      claimId: row.claim_id,
      reason: pending.get(row.claim_id),
      scope: row.scope,
      course: row.course,
      kind: row.kind,
      from: row.starts,
      untilExclusive: row.ends,
      source: row.canonical_url,
      locator: row.locator,
      previous: row.previous,
      current: row.excerpt,
    }));
}
