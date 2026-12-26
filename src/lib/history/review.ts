import { createHash } from "node:crypto";
import { z } from "zod";
import { attestedChange } from "./course-changes.ts";
import { historyCodePattern } from "./query.ts";
import { safeHistoryUrl } from "./source-link.ts";
import { UserDataError } from "../user-data/http.ts";
import type { HistoryQuery } from "./offerings.ts";

export type Claim = {
  kind: "catalog" | "evaluation";
  campus: string;
  subject: string;
  catalog: string;
  course_id: string | null;
  offering: string | null;
  career: string | null;
  cancelled: boolean;
};
export type Evidence = {
  key: string;
  term: string;
  class_number: string;
  campus: string;
  subject: string;
  catalog: string;
  stamp: string;
  disputed: boolean;
  inferred: boolean;
  collision: boolean;
  grade_sha?: string | null;
  schedule_sha?: string | null;
  grade_url: string | null;
  schedule_url: string | null;
  claims: Claim[];
};
const item = z.strictObject({
  key: z.string().regex(/^1\d{2}[248]\/\d{1,20}$/),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  target: z.string().min(1).max(40).optional(),
  revision: z.string().regex(/^\d{1,20}$/),
});
export const reviewBatch = z.strictObject({
  items: z
    .array(item)
    .min(1)
    .max(50)
    .refine((rows) => new Set(rows.map((r) => r.key)).size === rows.length),
  decision: z.enum(["release", "hold", "investigate", "reopen"]),
  note: z
    .string()
    .trim()
    .min(4)
    .max(300)
    .refine((s) => Array.from(s).length >= 4 && !s.includes("\0")),
});
export type Batch = z.infer<typeof reviewBatch>;
export type Decision = Batch["decision"];
export type ReviewEvent = {
  id: string;
  decision: Decision;
  note: string;
  actor: string;
  created: string;
  digest: string;
};
export function reviewDisplay(q: HistoryQuery) {
  return (
    !!(q.detail || q.latestBefore) && !q.identities && !q.publication && !q.asOf
  );
}

// Keep course codes as strings. Even dropping a decimal point, a leading
// zero or a suffix could change the course. Only fractional padding differs.
function padded(a: string, b: string) {
  const normalized = (v: string) =>
    /^\d+\.\d+$/.test(v) ? v.replace(/0+$/, "") : null;
  return (
    a !== b &&
    !!normalized(a) &&
    !normalized(a)!.endsWith(".") &&
    normalized(a) === normalized(b)
  );
}

export function reviewCase(row: Evidence, last?: ReviewEvent) {
  const { campus, subject, catalog, term, key, claims } = row;
  const source =
    safeHistoryUrl("grade", row.grade_url) ??
    safeHistoryUrl("schedule", row.schedule_url);
  const mismatch = claims.filter(
    (c) =>
      c.campus !== campus || c.subject !== subject || c.catalog !== catalog,
  );
  const format =
    mismatch.length === 1 &&
    mismatch[0].kind === "evaluation" &&
    mismatch[0].campus === campus &&
    mismatch[0].subject === subject &&
    // Never release a spelling that cannot be requested through the public
    // history endpoint. Preserve both source strings in the review queue.
    historyCodePattern.test(subject + " " + catalog) &&
    historyCodePattern.test(subject + " " + mismatch[0].catalog) &&
    padded(catalog, mismatch[0].catalog);
  const safe =
    !!source &&
    !row.inferred &&
    !row.collision &&
    !claims.some((c) => c.cancelled) &&
    claims.filter((c) => c.kind === "evaluation").length === 1 &&
    claims.filter((c) => c.kind === "catalog").length <= 1;
  const change = safe ? attestedChange(row) : undefined;
  const eligible = safe && (format || !!change);
  const kind = change
    ? mismatch[0].subject === subject
      ? "renumber"
      : "subject_change"
    : eligible
      ? "format"
      : row.collision
        ? "ambiguous"
        : mismatch.some((c) => c.campus !== campus)
          ? "campus"
          : mismatch.some((c) => c.subject !== subject)
            ? "subject"
            : mismatch.length
              ? "code"
              : "identity";
  const digest = createHash("sha256")
    .update(
      JSON.stringify([
        key,
        campus,
        subject,
        catalog,
        row.stamp,
        row.disputed,
        row.inferred,
        row.collision,
        row.grade_url,
        row.schedule_url,
        claims
          .map((c) => [
            c.kind,
            c.campus,
            c.subject,
            c.catalog,
            c.course_id,
            c.offering,
            c.career,
            c.cancelled,
          ])
          .sort(),
        ...(change ? [change] : []),
      ]),
    )
    .digest("hex");
  const changed = !!last && last.digest !== digest;
  const state: "pending" | Exclude<Decision, "reopen"> =
    !last ||
    changed ||
    last.decision === "reopen" ||
    (last.decision === "release" && !eligible)
      ? "pending"
      : last.decision;
  return {
    key,
    campus,
    code: subject + " " + catalog,
    term,
    number: row.class_number,
    claims,
    source,
    kind,
    change,
    eligible,
    changed,
    state,
    revision: last?.id ?? "0",
    digest,
    last,
  };
}
export type ReviewCase = ReturnType<typeof reviewCase>;
export function validateDecision(
  current: ReviewCase,
  input: Batch["items"][number],
  decision: Decision,
) {
  if (
    current.key !== input.key ||
    current.digest !== input.digest ||
    current.revision !== input.revision ||
    // Older tabs may have reloaded the evidence but still label all eligible
    // rows as trailing zeros. Require confirmation of the displayed target.
    (decision === "release" && current.change?.to !== input.target)
  )
    throw new UserDataError("stale", 409);
  if (
    (decision === "release" && !current.eligible) ||
    decision === current.state ||
    (decision === "reopen" && current.state === "pending")
  )
    throw new UserDataError("invalid_decision", 409);
}
