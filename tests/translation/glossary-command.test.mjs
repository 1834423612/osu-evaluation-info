import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("glossary operator validates local JSON before a write and preserves the exported expected revision", async () => {
  const { runGlossaryCommand } =
    await import("../../scripts/translation/glossary.mjs");
  const dir = await mkdtemp(join(tmpdir(), "academic-glossary-"));
  const file = join(dir, "terms.json");
  const writes = [];
  const store = {
    replace: async (entries, revision) => {
      writes.push({ entries, revision });
      return { revision: revision + 1 };
    },
  };
  try {
    await writeFile(
      file,
      JSON.stringify({
        revision: 7,
        entries: [{ en: "extra credit", zh: "额外加分" }],
      }),
    );
    assert.deepEqual(await runGlossaryCommand(["validate", file], store), {
      valid: true,
      revision: 7,
      terms: 1,
    });
    assert.equal(writes.length, 0);
    assert.deepEqual(await runGlossaryCommand(["apply", file], store), {
      revision: 8,
    });
    assert.equal(writes[0].revision, 7);
    await writeFile(
      file,
      JSON.stringify({
        revision: 8,
        entries: [{ en: "term", zh: "<source>" }],
      }),
    );
    await assert.rejects(
      runGlossaryCommand(["apply", file], store),
      /glossary/i,
    );
    assert.equal(writes.length, 1);
  } finally {
    await unlink(file);
    await rmdir(dir);
  }
});
