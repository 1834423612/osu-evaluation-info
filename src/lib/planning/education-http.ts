import { degreeScopes } from "./education-model.ts";
import { referenceCampuses } from "./reference-model.ts";
import type { educationReader } from "./education-database.ts";

export async function readEducation(
  request: Request,
  reader: () => ReturnType<typeof educationReader>,
) {
  const params = new URL(request.url).searchParams;
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const invalid = () => reply({ error: "invalid_education" }, 400);
  try {
    if (params.size === 1 && params.get("view") === "index")
      return reply(await reader().index());
    const scope = degreeScopes.find((s) => s === params.get("scope")),
      campus = referenceCampuses.find((c) => c === params.get("campus"));
    const term = params.get("term"),
      category = params.get("category");
    if (
      params.get("view") !== "courses" ||
      params.size !== 5 ||
      !scope ||
      !campus ||
      !term ||
      !category ||
      !/^(?:[FT][1-8]|S[12]|H[1-4]|CIV)$/.test(category) ||
      !(/^1\d\d[248]$/.test(term) || (term === "none" && scope !== "UG"))
    )
      return invalid();
    return reply(
      await reader().courses({
        scope,
        campus,
        category,
        term: term === "none" ? "" : term,
      }),
    );
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_context")
      return invalid();
    return reply({ error: "education_unavailable" }, 503);
  }
}
