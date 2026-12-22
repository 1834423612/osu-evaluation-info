import "server-only";
import { planningDatabase } from "../planning/catalog-database";
import { pathwayReader } from "./pathway-database";
import { majorCode } from "./pathway-payload";

export function publishedPathways() {
  return pathwayReader(planningDatabase());
}

export async function readPathway(code: string) {
  if (!majorCode.safeParse(code).success) return null;
  try {
    const { program, release } = await publishedPathways().major(code);
    return program ? { ...program, release } : null;
  } catch {
    // Use the site's retry boundary. Database failure is not an unknown major.
    throw Error("Published pathways unavailable");
  }
}
