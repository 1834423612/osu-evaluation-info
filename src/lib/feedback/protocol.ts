import { z } from "zod";
import { browserContextSchema } from "../telemetry/context.ts";

export const feedbackLimit = 1024 * 1024;
export const maxAnnotations = 12;
export const categories = [
  "bug",
  "feature",
  "correction",
  "report",
  "other",
] as const;
export const statuses = ["new", "reviewing", "resolved"] as const;
export const feedbackStatus = z.enum(statuses);
export const statusChange = z.strictObject({
  id: z.uuid(),
  status: feedbackStatus,
  revision: z.int().min(0).max(2147483646),
});
export type FeedbackStatus = z.infer<typeof feedbackStatus>;

// Preserve only the page family and a few fixed subroutes. Never keep queries,
// capability fragments, accounts, arbitrary slugs or an origin.
export function safeRoute(path: string) {
  const parts = path.split(/[?#]/, 1)[0].split("/").filter(Boolean);
  if (!parts.length) return "/";
  const first = /^[a-z-]{1,45}$/.test(parts[0]) ? parts[0] : "[id]";
  const second =
    parts.length > 1 &&
    /^(?:share|shared|statistics|users|feedback|rmp)$/.test(parts[1])
      ? "/" + parts[1]
      : "";
  return (
    "/" + first + second + (parts.length > (second ? 2 : 1) ? "/[id]" : "")
  );
}

export function redactLog(value: string) {
  return value
    .slice(0, 8192)
    .replace(
      /\b(?:https?|file|blob|data|ftp|chrome-extension|moz-extension):[^\s)]+/gi,
      (url) => {
        const frame =
          /\/_next\/static\/chunks\/([a-z\d._~-]{1,150}\.js:\d+:\d+)$/i.exec(
            url,
          );
        return frame ? "[chunk]/" + frame[1] : "[url]";
      },
    )
    .replace(/[?&#][^\s)]*/g, "[query]")
    .replace(
      /(?:authorization|cookie|bearer|(?:access|refresh)?token|password|passphrase|secret|api[-_]?key|credential|session|recovery|capability|验证码|密码)["']?\s*(?:[:=]|\s)[^\n]*/gi,
      "[private]",
    )
    .replace(/[^\s@]{1,128}@[^\s@]+/g, "[email]")
    .replace(/\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g, "[address]")
    .replace(/[a-zA-Z0-9_~-]{24,}(?:\.[a-zA-Z0-9_~-]*)*/g, "[id]")
    .replace(/\0/g, "")
    .slice(0, 4096);
}

export function errorText(value: unknown) {
  try {
    return readError(value);
  } catch {
    // A rejection can be an object with throwing getters.
    return "";
  }
}
function readError(value: unknown) {
  if (
    typeof value !== "string" &&
    !(value instanceof Error) &&
    !(value instanceof DOMException)
  )
    return "";
  const message = typeof value === "string" ? value : value.message;
  if (
    !message ||
    /^(?:Script error\.?|ResizeObserver loop\b.*|AbortError\b.*|NEXT_(?:REDIRECT|NOT_FOUND)\b.*)$/i.test(
      message,
    )
  )
    return "";
  if (
    typeof value !== "string" &&
    (value.name === "AbortError" ||
      /(?:chrome|moz)-extension:\/\//.test(value.stack ?? ""))
  )
    return "";
  return redactLog(
    typeof value === "string"
      ? message
      : value.stack || value.name + ": " + message,
  );
}

const field = (length: number) =>
  z
    .string()
    .max(length)
    .trim()
    .min(1)
    .refine((s) => !s.includes("\0"));
const route = z
  .string()
  .max(96)
  .refine((s) => s === safeRoute(s));
const target = z.strictObject({
  kind: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/i),
  id: field(512),
  label: field(240),
});
const coordinate = z.int().min(0).max(65536);
const length = z.int().min(1).max(65536);
const box = z.tuple([coordinate, coordinate, length, length]);
const annotation = z
  .strictObject({
    route,
    tag: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/),
    trail: z
      .string()
      .max(512)
      .regex(/^[a-z][a-z0-9-]*:\d{1,6}(?:\/[a-z][a-z0-9-]*:\d{1,6}){0,11}$/),
    detail: field(1500),
    viewport: z.tuple([length, length]),
    scroll: z.tuple([z.int().min(0).max(1e8), z.int().min(0).max(1e8)]),
    box,
    neighbors: z.array(box).max(64),
  })
  .refine(({ viewport: [w, h], box, neighbors }) =>
    [box, ...neighbors].every(
      ([x, y, width, height]) => x + width <= w && y + height <= h,
    ),
  );

const diagnostic = z.strictObject({
  consent: z.literal("feedback-v1"),
  at: z.iso.datetime(),
  userAgent: field(2048),
  languages: z.array(field(64)).max(12),
  timeZone: field(128),
  context: browserContextSchema.omit({ network: true }).optional(),
  release: field(80).optional(),
  logs: z
    .array(
      z.strictObject({
        at: z.iso.datetime(),
        level: z.enum([
          "error",
          "warn",
          "exception",
          "rejection",
          "boundary",
          "script",
        ]),
        text: field(4096).transform(redactLog),
      }),
    )
    .max(96),
  umami: z
    .strictObject({
      sessionId: z.uuid().optional(),
      visitId: z.uuid().optional(),
      replayId: z.uuid().optional(),
      distinctId: z
        .string()
        .regex(/^[a-f\d]{64}$/i)
        .optional(),
    })
    .optional(),
});
export const feedbackSchema = z.strictObject({
  id: z.uuid(),
  category: z.enum(categories),
  route,
  message: field(6000),
  target: target.optional(),
  contact: field(240).optional(),
  annotations: z.array(annotation).max(maxAnnotations),
  diagnostics: diagnostic.optional(),
});
export type Feedback = z.infer<typeof feedbackSchema>;
export type FeedbackTarget = z.infer<typeof target>;
export type Annotation = z.infer<typeof annotation>;
export type Diagnostics = z.infer<typeof diagnostic>;
export type DiagnosticPreview = Omit<Diagnostics, "consent">;
export function approvedDiagnostics(
  preview: DiagnosticPreview | undefined,
  approved: boolean,
): Diagnostics | undefined {
  return approved && preview
    ? { ...preview, consent: "feedback-v1" }
    : undefined;
}
