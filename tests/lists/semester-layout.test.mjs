import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

test("course evidence stays out of inline disclosure blocks across the site", () => {
  const path = "src/components";
  const retired = /课程要求与开课依据|Requirements and course evidence/i;
  const reader =
    /^(lists\/(pathway-[^/]+|reader|reading-group|course-panel|course-heading|detail|editor)|planning\/(semester-[^/]+|course-groups|requirement-links|shared-plan|simulated-examples|sample-detail|study-preview|planning-evidence))\.tsx$/;
  for (const relative of readdirSync(path, { recursive: true })) {
    if (!relative.endsWith(".tsx")) continue;
    const file = join(path, relative);
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, retired, file);
    if (reader.test(relative.replaceAll("\\", "/")))
      assert.doesNotMatch(
        source,
        /<(?:details|summary)\b|<Accordion(?:Item|Trigger|Content)?\b/i,
        file,
      );
  }
});
