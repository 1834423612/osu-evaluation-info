import { z } from "zod";
import { collectionIcons } from "../saved/collection-icons.ts";

const field = (size: number) =>
  z
    .string()
    .trim()
    .max(size)
    .refine(
      (value) =>
        value.isWellFormed() && !/\p{Cc}/u.test(value.replace(/[\t\r\n]/g, "")),
    );
const title = field(100).min(1);
const audience = field(80);
const color = z.string().regex(/^#[\da-fA-F]{6}$/);
export function validCoverUrl(raw: string) {
  try {
    const u = new URL(raw);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^[a-z\d][a-z\d.-]*\.[a-z]{2,}$/i.test(u.hostname) &&
      !/(?:\.localhost|\.local|\.internal)$/i.test(u.hostname)
    );
  } catch {
    return false;
  }
}
const studyCode = field(24).regex(
  /^[A-Z][A-Z& ]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/,
);
const studyPeriod = field(4).regex(/^1[23]\d[248]$/);
const studyCourse = z.strictObject({
  code: z.union([studyCode, field(120).regex(/^@[^|]+\|\d{1,2}$/)]),
  title: field(300).min(1),
  period: studyPeriod,
  hours: z.number().min(0).max(99).multipleOf(0.01),
  areas: z
    .array(field(8).regex(/^(?:survey|CIV|F[1-8]|S[12]|T[1-9])$/))
    .max(12),
  requirement: field(900),
  options: z.array(studyCode).max(12),
  next: z.array(studyCode).max(20),
  review: z.boolean(),
  note: field(1000).optional(),
  score: z.int().min(1).max(5).nullable().optional(),
  origin: z
    .strictObject({
      id: z.uuid().toLowerCase(),
      code: studyCode,
      subject: field(24).min(1),
      catalogNumber: field(24).min(1),
      title: field(300).min(1),
      term: field(24),
      campus: field(16),
      classNumber: field(24),
    })
    .optional(),
});
const studyVersion = z
  .strictObject({
    name: field(100).min(1),
    note: field(1600),
    courses: z.array(studyCourse).min(1).max(100),
    // A link to a published template, never author-supplied official evidence.
    basis: z
      .strictObject({
        program: field(32).regex(/^[A-Z0-9]{1,20}-[A-Z0-9]{1,10}$/),
        edition: field(60),
        publication: field(100).min(1),
        variant: field(64).regex(/^[a-z0-9][a-z0-9-]*$/),
      })
      .optional(),
    checks: z.array(field(1200)).max(120),
    gaps: z.array(field(600)).max(60),
    transfer: z
      .strictObject({
        code: studyCode,
        referenceTerm: studyPeriod.optional(),
        fallback: studyPeriod,
      })
      .optional(),
  })
  .refine((v) => {
    const codes = new Set(v.courses.map((c) => c.code));
    const swaps = v.courses.flatMap((c) => c.options);
    return (
      codes.size === v.courses.length &&
      new Set(v.courses.map((c) => c.period)).size <= 24 &&
      (!v.transfer || codes.has(v.transfer.code)) &&
      swaps.every((c) => !codes.has(c)) &&
      v.courses.every(
        (c) =>
          (c.code !== v.transfer?.code || !c.options.length) &&
          new Set(c.options).size === c.options.length &&
          (!c.code.startsWith("@") ||
            (!c.options.length && Number(c.code.split("|")[1]) === c.hours)),
      )
    );
  });
export const studySchema = z
  .strictObject({
    presentation: z.enum(["plan", "sections"]).optional(),
    program: field(32).regex(/^(?:[A-Z0-9]{1,20}-[A-Z0-9]{1,10})?$/),
    campus: z.enum(["COL", "MNS", "MRN", "NWK", "LMA", "WST"]),
    versionLabel: field(60),
    track: field(280),
    minimum: z.number().min(0).max(500),
    assumptions: field(4000),
    sources: z.array(field(2048).refine(validCoverUrl)).max(32),
    versions: z.array(studyVersion).min(1).max(16),
  })
  .refine(
    (v) =>
      new Set(
        v.versions.flatMap((a) =>
          a.courses.flatMap((c) => [c.code, ...c.options]),
        ),
      ).size <= 300,
  );
export type Study = z.infer<typeof studySchema>;
export type StudyCourse = z.infer<typeof studyCourse>;
const cover = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("icon"),
    icon: z
      .string()
      .max(64)
      .refine((name) => collectionIcons.some((i) => i.id === name)),
    background: color,
    color,
  }),
  z.strictObject({
    kind: z.literal("url"),
    url: field(2048).refine(validCoverUrl),
  }),
]);
const uuid = z.uuid().toLowerCase();
const item = z.strictObject({
  id: uuid,
  subject: field(24).min(1),
  catalogNumber: field(24).min(1),
  title: field(300).min(1),
  campus: field(16),
  term: field(24),
  classNumber: field(24),
  note: field(1000),
  score: z.int().min(1).max(5).nullable(),
  placement: studyCourse
    .pick({
      code: true,
      title: true,
      hours: true,
      areas: true,
      period: true,
      requirement: true,
      options: true,
      next: true,
      review: true,
    })
    .optional(),
});
const group = z.strictObject({
  id: uuid,
  title,
  items: z.array(item).max(300),
});
export const listContentSchema = z
  .strictObject({
    title,
    description: field(4000),
    major: audience,
    career: audience,
    year: audience,
    term: audience,
    session: audience,
    tags: z
      .array(
        field(24)
          .min(1)
          .refine((value) => !/[\r\n\t]/.test(value)),
      )
      .max(8)
      .refine(
        (tags) =>
          new Set(tags.map((tag) => tag.normalize("NFKC").toLowerCase()))
            .size === tags.length,
      )
      .optional(),
    cover,
    study: studySchema.optional(),
    groups: z.array(group).max(30),
  })
  .refine((value) => {
    const ids = value.groups.flatMap((g) => [
      g.id,
      ...g.items.map((i) => i.id),
    ]);
    return (
      ids.length <= 300 + value.groups.length &&
      new Set(ids).size === ids.length
    );
  });
const visibility = z.enum(["public", "private"]);
const message = field(400).optional();
const edit = {
  message,
  content: listContentSchema,
  visibility,
  author: field(60),
};
const version = z.int().positive().max(2147483647);
const pair = { id: uuid, sourceId: uuid };
export const mutationSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), ...edit }),
  z.strictObject({
    action: z.literal("edit"),
    id: uuid,
    version,
    forkMode: z.enum(["independent", "contribution"]).optional(),
    ...edit,
  }),
  z.strictObject({
    action: z.enum(["withdraw", "detach"]),
    id: uuid,
    version,
  }),
  z.strictObject({
    action: z.literal("delete"),
    id: uuid,
    version,
    confirmKind: z.enum(["original", "fork"]),
  }),
  z.strictObject({
    action: z.literal("recover"),
    id: uuid,
    version,
    visibility,
  }),
  z.strictObject({
    action: z.literal("follow"),
    id: uuid,
    follow: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("preview"),
    outgoing: z.boolean().optional(),
    ...pair,
  }),
  z.strictObject({
    action: z.literal("decline"),
    ...pair,
    sourceVersion: version.optional(),
  }),
  z.strictObject({
    action: z.literal("fork"),
    id: uuid,
    version,
    author: field(60).optional(),
  }),
  z.strictObject({
    action: z.literal("propose"),
    id: uuid,
    version,
    parentVersion: version.optional(),
    message,
  }),
  z.strictObject({
    action: z.literal("restore"),
    id: uuid,
    version,
    revision: version,
  }),
  z.strictObject({
    action: z.literal("merge"),
    ...pair,
    version,
    sourceVersion: version,
    choices: z.record(z.string().max(200), z.enum(["ours", "theirs"])),
  }),
]);
export const browseSchema = z.strictObject({
  term: z
    .string()
    .regex(/^1\d{2}[248]$/)
    .optional(),
  kind: z.enum(["all", "semester", "recommendation"]).optional(),
  scope: z.enum(["mine", "following", "public", "trash"]).default("public"),
  q: field(120).default(""),
  offset: z.coerce.number().int().nonnegative().max(1000000).default(0),
});
export type ListMutation = z.infer<typeof mutationSchema>;
export type ListContent = z.infer<typeof listContentSchema>;
export type ListGroup = z.infer<typeof group>;
export type ListItem = z.infer<typeof item>;
export type ListSummary = Omit<
  ListContent,
  "groups" | "description" | "study"
> & {
  id: string;
  author: string | null;
  followers: number;
  itemCount: number;
  version: number;
  updatedAt: string;
  owned: boolean;
  following: boolean;
  visibility: "public" | "private";
  archived: boolean;
  lineage?: "fork" | "original";
  trashed?: {
    kind: "fork" | "original";
    visibility: "public" | "private";
    deletedAt: string;
    expiresAt: string;
  };
};
export type ListDetail = ListSummary & {
  content: ListContent;
  parent: ListSummary | null;
  hasUpdates: boolean;
  hasChanges: boolean;
  proposalMessage?: string;
  forkMode?: "independent" | "contribution";
  children: ListSummary[];
  proposed: boolean;
  proposals: (ListSummary & { message?: string })[];
};
export type MergePreview = {
  version: number;
  sourceVersion: number;
  changes: {
    key: string;
    base?: string;
    absent?: "ours" | "theirs";
    context?: { group: string; course?: string; section?: string };
    ours: string;
    theirs: string;
    conflict: boolean;
  }[];
};

export const historySchema = z
  .strictObject({
    id: uuid,
    history: z.literal("1"),
    before: z.coerce.number().int().positive().max(2147483647).optional(),
    revision: z.coerce.number().int().positive().max(2147483647).optional(),
    against: z.coerce.number().int().positive().max(2147483647).optional(),
  })
  .refine((input) => !input.against || !!input.revision);
export type RevisionKind =
  | "detach"
  | "snapshot"
  | "create"
  | "fork"
  | "edit"
  | "propose"
  | "withdraw"
  | "decline"
  | "merge"
  | "sync"
  | "accepted"
  | "restore";
export type Revision = {
  kind: RevisionKind;
  message: string | null;
  version: number;
  sourceVersion: number | null;
  createdAt: string;
  title: string;
  itemCount: number;
};
export type ListHistory = { revisions: Revision[]; more: boolean };
