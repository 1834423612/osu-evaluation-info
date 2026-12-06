import { z } from "zod";
import { adminDetailSchema, batchDecisionItem } from "./admin-input.ts";
import { assistanceKey, safeEvidenceUrl } from "./assistance-types.ts";

export const accessGrantInput = z
  .object({
    scope: z.enum(["all", "selected"]).default("all"),
    permission: z.enum(["read", "publish"]).default("read"),
    groups: z.array(adminDetailSchema.strict()).max(100).default([]),
    minutes: z.number().int().min(5).max(240).default(60),
  })
  .strict()
  .refine(
    (value) =>
      (value.scope === "selected") === value.groups.length > 0 &&
      new Set(value.groups.map(assistanceKey)).size === value.groups.length,
    "A selection requires unique binding records",
  );

export const accessManagementInput = z.discriminatedUnion("action", [
  accessGrantInput.safeExtend({ action: z.literal("issue") }),
  z
    .object({
      action: z.enum(["revoke", "details", "reveal", "delete"]),
      id: z.uuid(),
    })
    .strict(),
  z
    .object({
      action: z.literal("rotate"),
      id: z.uuid(),
      confirmed: z.literal(true),
    })
    .strict(),
]);

export const accessPageInput = z
  .object({
    cursor: z
      .string()
      .max(512)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict();

export const accessPublishInput = z
  .object({
    items: z
      .array(
        batchDecisionItem
          .safeExtend({
            action: z.literal("bind"),
            courseKey: batchDecisionItem.shape.courseKey.unwrap(),
            evidenceUrls: z.array(safeEvidenceUrl).min(1).max(12),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export const accessPublishSchema = z.toJSONSchema(accessPublishInput, {
  unrepresentable: "any",
});
export type AccessIdentity = z.infer<typeof adminDetailSchema>;
