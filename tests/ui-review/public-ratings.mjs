import { parseCatalogSearch } from "../../src/lib/catalog/official-client.ts";
import { parseEvaluationBatch } from "../../src/lib/evaluations/batch-input.ts";
import { normalizeRmpInput } from "../../src/lib/rmp/input.ts";
import { parseRmpPreviewBatch } from "../../src/lib/rmp/insights.ts";
import { parseReviewOffset } from "../../src/lib/rmp/pagination.ts";

import { parseRmpLibraryInput } from "../../src/lib/rmp/library-input.ts";

const library = "/api/rmp/professors";
const official = "/api/evaluations";
const course = "/api/rmp/course";
const methods = new Map([
  [library, ["GET"]],
  [official, ["GET", "POST"]],
  [course, ["GET"]],
  [course + "/leads", ["GET"]],
  [course + "/reviews", ["GET"]],
  ["/api/rmp/summaries", ["POST"]],
]);
const publicEmail = /^[a-z][a-z0-9_-]*\.\d+@(?:buckeyemail\.)?osu\.edu$/i;

export async function servePublicRatings(
  req,
  res,
  fetchPublic = fetch,
  { publicCatalog = false } = {},
) {
  const local = new URL(req.url, "http://localhost");
  const profile = /^\/api\/rmp\/professors\/[1-9]\d{0,17}$/.test(
    local.pathname,
  );
  const courseSnapshot =
    publicCatalog && local.pathname === "/api/catalog/course" &&
    local.searchParams.get("mode") === "snapshot";
  const catalogRead =
    publicCatalog &&
    ["/api/catalog/subjects", "/api/catalog/search"].includes(local.pathname);
  const allowed =
    profile || catalogRead || courseSnapshot ? ["GET"] : methods.get(local.pathname);
  if (!allowed) return false;
  function send(status, value) {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
    return true;
  }
  if (!allowed.includes(req.method))
    return send(405, { error: "Method unavailable." });
  if (
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? "") ||
    (req.headers.origin &&
      req.headers.origin !== "http://" + req.headers.host) ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return send(403, { error: "Local browser requests only." });
  const upstream = new URL(local.pathname, "https://osu-course.kjch.net");
  const options = {
    method: req.method,
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  };
  let ids;
  try {
    if (req.method === "POST") {
      let bytes = 0;
      const chunks = [];
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 131072) throw new Error();
        chunks.push(chunk);
      }
      const raw = JSON.parse(Buffer.concat(chunks).toString());
      const batch =
        local.pathname === official
          ? parseEvaluationBatch(raw)
          : parseRmpPreviewBatch(raw);
      ids = batch.map((item) => item.id);
      const courses = batch.map((item, index) => {
        const sanitized = { ...item, id: String(index) };
        if (sanitized.instructors)
          sanitized.instructors = sanitized.instructors
            .filter((i) => publicEmail.test(i.email))
            .map((i) => ({ name: i.email.split("@")[0], email: i.email }));
        return sanitized;
      });
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify({ courses });
    } else if (courseSnapshot) {
      const fields = {
        subject: /^[A-Za-z][A-Za-z-]{0,19}$/,
        catalog: /^\d{3,5}(?:\.\d{1,3})?[A-Za-z]{0,2}$/,
        term: /^\d{4}$/,
        campus: /^[A-Za-z]{2,8}$/,
      };
      upstream.searchParams.set("mode", "snapshot");
      for (const [key, pattern] of Object.entries(fields)) {
        const value = local.searchParams.get(key);
        if (!value && (key === "term" || key === "campus")) continue;
        if (!value || !pattern.test(value)) throw new Error();
        upstream.searchParams.set(key, value);
      }
      if (local.searchParams.get("archive") === "1")
        upstream.searchParams.set("archive", "1");
    } else if (catalogRead) {
      const { q, term, campus, subject, page, limit, sort, cursor, filters } =
        parseCatalogSearch(local.searchParams);
      if (term) upstream.searchParams.set("term", term);
      if (local.pathname.endsWith("/search")) {
        if (!q.trim() || q.length > 300 || (cursor && cursor.length > 4096))
          throw new Error();
        for (const [key, value] of Object.entries({
          q,
          campus,
          subject,
          page,
          limit,
          sort,
          cursor,
          ...filters,
        })) {
          if (value != null) upstream.searchParams.set(key, String(value));
        }
      }
    } else if (local.pathname === library) {
      const filters = parseRmpLibraryInput(local.searchParams);
      if (filters.query) upstream.searchParams.set("q", filters.query);
      upstream.searchParams.set("campus", filters.campus);
      upstream.searchParams.set("identity", filters.identity);
      upstream.searchParams.set("offset", String(filters.offset));
    } else if (profile) {
      const selectedCourse = local.searchParams.get("course");
      if (
        selectedCourse &&
        (selectedCourse.length > 100 || /[\x00-\x1f]/.test(selectedCourse))
      )
        throw new Error();
      if (selectedCourse) upstream.searchParams.set("course", selectedCourse);
      upstream.searchParams.set(
        "offset",
        String(parseReviewOffset(local.searchParams.get("offset") ?? "0")),
      );
    } else {
      const p = local.searchParams;
      const subject = p.get("subject")?.trim().toUpperCase();
      const catalogNumber = p.get("catalog")?.trim().toUpperCase();
      const campus = p.get("campus")?.trim().toUpperCase();
      if (local.pathname === official) {
        parseEvaluationBatch({
          courses: [
            {
              id: "0",
              subject,
              catalogNumber,
              campusCode: campus || "COL",
              instructors: [],
            },
          ],
        });
        for (const email of p.getAll("email").slice(0, 30))
          if (publicEmail.test(email))
            upstream.searchParams.append("email", email);
      } else {
        const input = normalizeRmpInput({
          subject,
          catalogNumber,
          campus,
          usernames: p.getAll("instructor"),
          instructorScope: p.get("scope") ?? undefined,
        });
        for (const username of input.usernames)
          upstream.searchParams.append("instructor", username);
        if (input.instructorScope)
          upstream.searchParams.set("scope", input.instructorScope);
        if (local.pathname !== course)
          upstream.searchParams.set(
            "offset",
            String(parseReviewOffset(p.get("offset") ?? "0")),
          );
        if (local.pathname.endsWith("/reviews")) {
          const professor = p.get("professor") ?? "";
          if (!/^\d{1,18}$/.test(professor)) throw new Error();
          upstream.searchParams.set("professor", professor);
        }
      }
      upstream.searchParams.set("subject", subject);
      upstream.searchParams.set("catalog", catalogNumber);
      if (campus) upstream.searchParams.set("campus", campus);
    }
  } catch {
    return send(400, { error: "Invalid public course query." });
  }
  try {
    const response = await fetchPublic(upstream, options);
    const result = await response.json();
    if (ids && response.ok) {
      result.summaries = Object.fromEntries(
        ids.map((id, index) => {
          if (!Object.hasOwn(result.summaries, index)) throw new Error();
          return [id, result.summaries[index]];
        }),
      );
    }
    return send(response.status, result);
  } catch {
    return send(503, { error: "Public ratings are temporarily unavailable." });
  }
}
