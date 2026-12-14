import {
  referenceCampuses,
  referenceCareers,
  type ReferenceCareer,
  type Campus,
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

/** Every response is solely a function of public program identifiers. */
export async function readReference(request: Request, reader: () => Reader) {
  const q = new URL(request.url).searchParams;
  const view = q.get("view");
  const program = validId(q.get("program"));
  const version = validId(q.get("version"));
  const example = q.get("example");
  const campus = q.get("campus"),
    term = q.get("term"),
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
          view === "catalog" || view === "workload"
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
