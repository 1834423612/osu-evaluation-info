import {
  historyPageLimit,
  historyPageSize,
  refCodeParts,
  referenceCampuses,
  referenceCareers,
  type ReferenceCareer,
  type Campus,
  type HistoryPage,
  type HistoryRow,
} from "./reference-model.ts";
import type { referenceReader } from "./reference-database.ts";

type Reader = ReturnType<typeof referenceReader>;
function failure(status: number, error: string) {
  return Response.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
function validId(value: string | null) {
  return value && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}

function exactKeys(value: unknown, fields: string[]) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}
function instant(value: string) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 19) === value.slice(0, 19)
  );
}
function ordered(a: HistoryRow, b: HistoryRow) {
  for (const key of ["term", "code", "courseId", "offering"] as const)
    if (a[key] !== b[key]) return a[key] < b[key];
  return false;
}
const historyFields = [
  "campus",
  "career",
  "publication",
  "asOf",
  "version",
  "page",
  "nextPage",
  "terms",
  "entries",
];
const entryFields = [
  "term",
  "code",
  "courseId",
  "offering",
  "title",
  "state",
  "credits",
];
// Validate at both boundaries. The server cannot accidentally publish extra
// fields and the browser can also check ordering across page boundaries.
export function validHistoryPage(
  data: HistoryPage,
  campus: Campus,
  career: ReferenceCareer,
  page: number,
  seen = new Set<string>(),
  previous?: HistoryRow,
) {
  if (
    !exactKeys(data, historyFields) ||
    data.campus !== campus ||
    data.career !== career ||
    data.page !== page ||
    !Number.isInteger(page) ||
    page < 0 ||
    page >= historyPageLimit ||
    typeof data.publication !== "string" ||
    !data.publication.trim() ||
    typeof data.version !== "string" ||
    !/^[a-f0-9]{64}$/.test(data.version) ||
    !instant(data.asOf) ||
    !Array.isArray(data.terms) ||
    !data.terms.length ||
    data.terms.length > 9 ||
    !Array.isArray(data.entries) ||
    data.entries.length > historyPageSize ||
    (page > 0 && !data.entries.length) ||
    (data.nextPage !== null &&
      (data.nextPage !== page + 1 ||
        data.nextPage >= historyPageLimit ||
        data.entries.length !== historyPageSize))
  )
    return false;
  const complete = new Set<string>();
  let last = "";
  for (const item of data.terms) {
    if (
      !exactKeys(item, ["term", "complete", "publishedAt"]) ||
      typeof item.term !== "string" ||
      !/^1\d{2}[248]$/.test(item.term) ||
      item.term <= last ||
      typeof item.complete !== "boolean" ||
      (item.publishedAt === null
        ? item.complete
        : !instant(item.publishedAt) ||
          Date.parse(item.publishedAt) > Date.parse(data.asOf))
    )
      return false;
    last = item.term;
    if (item.complete) complete.add(item.term);
  }
  for (const row of data.entries) {
    if (
      !exactKeys(row, entryFields) ||
      !complete.has(row.term) ||
      typeof row.code !== "string" ||
      !refCodeParts(row.code) ||
      typeof row.courseId !== "string" ||
      !/^\d+$/.test(row.courseId) ||
      typeof row.offering !== "string" ||
      !/^\d+$/.test(row.offering) ||
      typeof row.title !== "string" ||
      !row.title.trim() ||
      !["offered", "absent", "unknown", "ambiguous"].includes(row.state) ||
      (row.state === "offered"
        ? typeof row.credits !== "number" ||
          !Number.isFinite(row.credits) ||
          row.credits <= 0 ||
          row.credits > 99
        : row.credits !== null) ||
      (previous && !ordered(previous, row))
    )
      return false;
    // Ordering guarantees a finished term cannot reappear on a later page.
    if (previous && previous.term !== row.term) seen.clear();
    const key = row.courseId + "|" + row.offering;
    if (seen.has(key)) return false;
    seen.add(key);
    previous = row;
  }
  return true;
}

/** Every response is solely a function of public program identifiers. */
export async function readReference(request: Request, reader: () => Reader) {
  const q = new URL(request.url).searchParams;
  const view = q.get("view");
  const program = validId(q.get("program"));
  const version = validId(q.get("version"));
  const example = q.get("example");
  const campus = q.get("campus"),
    term = q.get("term"),
    page = q.get("page"),
    career = q.get("career");
  const only = (...keys: string[]) =>
    q.size === keys.length + 1 && keys.every((k) => q.has(k));
  const invalid = () => failure(400, "invalid_reference");
  try {
    let result;
    if (view === "index" && only()) result = await reader().index();
    else if (view === "examples" && only()) result = await reader().examples();
    else if (
      view === "tree" &&
      only("program", "version") &&
      program &&
      version
    )
      result = await reader().tree(program, version);
    else if (
      view === "catalog" &&
      only("program", "version", "campus") &&
      program &&
      version &&
      referenceCampuses.some((c) => c === campus)
    )
      result = await reader().offerings(program, version, campus as Campus);
    else if (
      view === "workload" &&
      only("campus", "term", "career") &&
      referenceCampuses.some((c) => c === campus) &&
      career &&
      Object.hasOwn(referenceCareers, career) &&
      term &&
      /^1\d{2}[248]$/.test(term)
    )
      result = await reader().workload(
        campus as Campus,
        term,
        career as ReferenceCareer,
      );
    else if (
      view === "history" &&
      only("campus", "career", "page") &&
      referenceCampuses.some((c) => c === campus) &&
      career &&
      Object.hasOwn(referenceCareers, career) &&
      page &&
      /^(?:0|[1-9]\d{0,2})$/.test(page) &&
      Number(page) < historyPageLimit
    ) {
      const scope = [
        campus as Campus,
        career as ReferenceCareer,
        Number(page),
      ] as const;
      result = await reader().history(...scope);
      if (!validHistoryPage(result, ...scope))
        return failure(503, "reference_unavailable");
    } else if (
      view === "sample" &&
      example &&
      /^[a-f0-9]{24}$/.test(example) &&
      (only("example") || (program && only("example", "program")))
    )
      result = await reader().sample(example, program ?? undefined);
    else return invalid();
    return Response.json(result, {
      headers: {
        "Cache-Control":
          view === "catalog" || view === "workload" || view === "history"
            ? "no-store"
            : "public, max-age=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (reason === "not_found") return failure(404, reason);
    if (reason === "choose_program" || reason === "unresolved_version")
      return failure(409, reason);
    return failure(503, "reference_unavailable");
  }
}
