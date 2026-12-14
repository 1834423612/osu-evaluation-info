import { z } from "zod";
import { recommendationIndex } from "@/lib/catalog/recommendations";
import {
  expand,
  order,
  priors,
  toItem,
  weight,
} from "@/lib/catalog/recommendation-score";
import { userJson, userRoute } from "@/lib/user-data/http";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return userRoute(async () => {
    const params = new URL(request.url).searchParams;
    const kind = z
      .enum(["course", "section", "instructor"])
      .parse(params.get("kind") ?? "course");
    const term = z
      .string()
      .regex(/^(?:1\d{2}[248])?$/)
      .parse(params.get("term") ?? "");
    const campus = z
      .string()
      .regex(/^(?:[A-Z]{3})?$/)
      .parse(params.get("campus")?.toUpperCase() ?? "");
    const subject = z
      .string()
      .max(20)
      .regex(/^[A-Z0-9 &-]*$/)
      .parse(params.get("subject") ?? "");
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .max(50000)
      .parse(params.get("offset") ?? 0);
    const index = await recommendationIndex(term, campus, kind);
    if (params.get("index") === "1") {
      // Page by public catalog position only. Plans and filters never enter the request.
      const end = offset + 1000;
      return userJson({
        ...index,
        candidates: index.candidates.slice(offset, end),
        next: end < index.candidates.length ? end : null,
      });
    }
    const baseline = priors(index.candidates);
    const rows = expand(
      index,
      kind,
      (c) => weight(c, baseline, "any"),
      index.candidates.filter((c) => !subject || c.course.subject === subject),
    );
    return userJson({
      asOf: index.asOf,
      items: order(rows)
        .slice(0, 24)
        .map((r) => toItem(index, r, kind)),
      subjects: index.subjects.map((s) => s.code),
    });
  });
}
