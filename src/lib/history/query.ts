import { z } from "zod";
import {
  referenceCampuses,
  referenceCareers,
} from "../planning/reference-model.ts";
const term = z.string().regex(/^1\d{2}[248]$/);
export const historyCodePattern =
  /^[A-Z][A-Z0-9-]{0,19} \d{3,5}(?:\.\d{1,3})?[A-Z]{0,2}$/;
const code = z.string().regex(historyCodePattern);
const id = z.string().regex(/^\d{1,15}$/);
export const historyQuery = z
  .strictObject({
    campus: z.enum(referenceCampuses),
    publication: z
      .string()
      .regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i)
      .optional(),
    codes: z.array(code).min(1).max(200),
    from: term.optional(),
    through: term.optional(),
    latestBefore: term.optional(),
    asOf: z.iso.datetime().optional(),
    career: z.enum(referenceCareersKey()).optional(),
    detail: z.boolean().optional(),
    excludeInferred: z.boolean().optional(),
    identities: z
      .array(z.strictObject({ code, courseId: id, offering: id }))
      .min(1)
      .max(200)
      .optional(),
  })
  .refine((q) => {
    const codes = new Set(q.codes);
    if (q.latestBefore && (q.detail || q.identities)) return false;
    if (
      (q.detail && codes.size !== 1) ||
      (q.from && q.through && q.from > q.through)
    )
      return false;
    return (
      !q.identities ||
      (!!q.career &&
        !!q.through &&
        q.identities.every((row) => codes.delete(row.code)) &&
        !codes.size)
    );
  });
function referenceCareersKey() {
  return Object.keys(referenceCareers) as (keyof typeof referenceCareers)[];
}
