import { z } from "zod";

export const targetSchema = z.strictObject({
  kind: z.enum([
    "course",
    "section",
    "instructor",
    "rmp-profile",
    "rmp-review",
    "list",
    "list-item",
  ]),
  id: z
    .string()
    .min(1)
    .max(320)
    .refine(
      (value) => value === value.trim() && !/[\p{Cc}\p{Cs}\p{Cf}]/u.test(value),
    ),
});
export type Topic = z.infer<typeof targetSchema>;
export type CommunityTarget = Topic & { label: string };
export const threadInput = targetSchema.extend({
  details: z.literal("1").optional(),
  cursor: z.string().max(256).optional(),
});
export const tags = ["note", "recommend", "caution"] as const;
export type Tag = (typeof tags)[number];
export const commentLimit = 2000;

// Additional input hygiene only. Comments are always rendered as plain text,
// never interpolated into markup, style, links or raw SQL.
const plainText = (limit: number) =>
  z
    .string()
    .max(limit * 2)
    .transform((value) => value.normalize("NFC").replace(/\r\n?/g, "\n").trim())
    .pipe(
      z
        .string()
        .min(1)
        .max(limit)
        .refine(
          (value) =>
            !/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(
              value.replace(/[\t\n]/g, ""),
            ),
        )
        .refine(
          (value) =>
            /[^\p{Cf}\s]/u.test(value) &&
            !/<(?:[a-z][\w:-]*(?:\s|\/?>)|[!/?])/i.test(value),
        ),
    );
export const mutationSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("vote"),
    target: targetSchema,
    value: z.literal([-1, 0, 1]),
    device: z.uuid(),
    commentId: z.uuid().nullable().default(null),
  }),
  z.strictObject({
    action: z.literal("comment"),
    target: targetSchema,
    tag: z.enum(tags),
    body: plainText(commentLimit),
    termCode: z
      .string()
      .regex(/^1\d{2}[248]$/)
      .optional(),
    nonce: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("remove"),
    target: targetSchema,
    commentId: z.uuid(),
  }),
]);
export type Mutation = z.infer<typeof mutationSchema>;
export const moderationInput = z.strictObject({
  id: z.uuid(),
  hidden: z.boolean(),
  reason: plainText(500),
});
export const queueInput = z.strictObject({
  id: z.uuid().optional(),
  cursor: z.string().max(256).optional(),
});
export type Votes = { up: number; down: number; mine: -1 | 0 | 1 };
export type PublicComment = {
  id: string;
  body: string;
  tag: Tag;
  termCode?: string;
  createdAt: string;
  mine: boolean;
  votes: Votes;
};
export type Thread = {
  votes: Votes;
  total: number;
  items: PublicComment[];
  next: string | null;
};
export type Discussion = Thread & {
  access?: "guest" | "verify" | "publish";
  terms?: string[];
};
export type ModerationItem = Pick<
  PublicComment,
  "id" | "body" | "tag" | "createdAt" | "termCode"
> & {
  target: Topic;
  accountId: string;
  hidden: boolean;
  reason: string | null;
};
export type Queue = { items: ModerationItem[]; next: string | null };
