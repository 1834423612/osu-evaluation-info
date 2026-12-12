import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { coreIcons } from "../../src/components/ui/icon-data.ts";

test("built-in Lucide controls and picker presets render without the icon CDN", () => {
  const names = new Set();
  for (const filename of readdirSync("src", { recursive: true })) {
    if (!/\.tsx?$/.test(filename) || filename.endsWith("icon-data.ts"))
      continue;
    const source = readFileSync(join("src", filename), "utf8");
    for (const [, name] of source.matchAll(/["'](lucide:[a-z0-9-]+)["']/g))
      names.add(name);
  }
  assert.ok(names.size > 0);
  assert.deepEqual(
    [...names].filter((name) => !coreIcons[name]?.body),
    [],
  );
});
