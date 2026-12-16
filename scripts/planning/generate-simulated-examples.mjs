// One-way, offline projection of the frozen study examples into a static
// reading aid. The comparison pipeline and planner never use this artifact.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { format } from "prettier";
import {
  simulationSchema,
  simulationTerms,
} from "../../src/components/planning/simulated-schema.ts";

const frozen = new URL(
  "../../tests/planning/study-examples.json",
  import.meta.url,
);
export const publicFile = new URL(
  "../../public/data/planning/ai-examples-au26.json",
  import.meta.url,
);

function semesterItems(codes, hours) {
  if (
    !Array.isArray(codes) ||
    !Array.isArray(hours) ||
    codes.length !== hours.length
  )
    throw Error("Each course needs its own sample hours");
  return codes.map((value, i) => {
    if (typeof value !== "string") throw Error("Invalid course label");
    if (!value.startsWith("@")) return [value, hours[i]];
    const slot =
      /^@([A-Z][A-Z& ]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?)(?: [^|]+)?\|(\d+(?:\.\d+)?)$/.exec(
        value,
      );
    if (!slot || Number(slot[2]) !== hours[i])
      throw Error("Invalid reserved hours");
    return [slot[1], hours[i], "reserved"];
  });
}

export function projectSimulations({ edition, publishedAt, cases }) {
  const programs = cases.map(
    ({
      id,
      code,
      title,
      college,
      version,
      versionLabel,
      track,
      trackZh,
      assumptions,
      assumptionsZh,
      sources,
      terms,
      units,
    }) => {
      if (
        terms?.length !== simulationTerms.length ||
        units?.length !== simulationTerms.length
      )
        throw Error("Expected eight paired semesters");
      return {
        id,
        code,
        title,
        college,
        version,
        versionLabel,
        track,
        trackZh,
        assumptions,
        assumptionsZh,
        sources,
        terms: terms.map((codes, i) => semesterItems(codes, units[i])),
      };
    },
  );
  const projected = simulationSchema.safeParse({
    edition,
    publishedAt,
    programs,
  });
  if (!projected.success) {
    const fields = new Set(
      projected.error.issues.map((issue) =>
        issue.path.filter((x) => typeof x === "string").join("."),
      ),
    );
    throw Error("Invalid public simulation fields — " + [...fields].join(", "));
  }
  projected.data.programs.sort(
    (a, b) => a.title.localeCompare(b.title, "en") || a.id - b.id,
  );
  return projected.data;
}
export async function serializeSimulations(input) {
  return format(JSON.stringify(projectSimulations(input)), { parser: "json" });
}
if (import.meta.main) {
  const mode = process.argv[2];
  if (mode !== undefined && mode !== "--check")
    throw Error("Only --check or no argument is supported");
  const input = JSON.parse(await readFile(frozen, "utf8"));
  if (input.cases.length !== 30)
    throw Error("Expected the complete frozen gallery");
  const text = await serializeSimulations(input);
  if (mode === "--check") {
    if (text !== (await readFile(publicFile, "utf8")))
      throw Error("Static example gallery is out of date");
  } else {
    await mkdir(new URL(".", publicFile), { recursive: true });
    await writeFile(publicFile, text);
  }
  console.log("Verified the public projection of all 30 simulations.");
}
