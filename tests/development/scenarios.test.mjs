import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, existsSync } from "node:fs";
import { scenarios, statelessRoutes } from "../../scripts/dev-db/scenarios.mjs";
test("every API route is assigned to a seed pack with checked data or a stateless exception", () => {
  const paths = readdirSync("src/app/api", { recursive: true })
    .map((x) => x.replaceAll("\\", "/"))
    .filter((x) => x.endsWith("/route.ts"))
    .map((x) => x.slice(0, -9));
  const covered = scenarios
    .flatMap((s) => s.routes.split(" "))
    .concat(statelessRoutes);
  assert.deepEqual(
    covered.sort(),
    paths.sort(),
    "Update scripts/dev-db/scenarios.mjs and add fixtures when adding an API",
  );
  for (const s of scenarios) {
    assert.ok(existsSync("scripts/dev-db/" + s.seed + ".mjs"));
    assert.ok(Object.keys(s.minimum).length > 0);
  }
});
