import { validateSandbox } from "./environment.mjs";
import { pathwaySource } from "../planning/pathway-fixture.mjs";
import {
  preparePathways,
  publishPathways,
} from "../planning/pathway-publication.mjs";

// Called by seed.mjs only after the local role, generation marker and the
// connection address have been checked. Never publish during a web request.
export async function seed(db) {
  validateSandbox(process.env);
  await publishPathways(db, preparePathways(pathwaySource), null);
}
