import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("section audit discovers exact cases, rejects private replay input and never overwrites evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "waho-oracle-"));
  const audit = (...args) =>
    spawnSync(
      process.execPath,
      ["scripts/planning/audit-engine.mjs", ...args],
      { encoding: "utf8" },
    );
  const out = join(dir, "out");
  const r = audit(
    "--suite",
    "exact",
    "--seed",
    "20261223",
    "--cases",
    "3",
    "--out",
    out,
  );
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(join(out, "summary.json"))).total, 3);
  assert.equal(
    audit("--suite", "exact", "--cases", "1", "--out", out).status,
    2,
  );
  assert.equal(audit("--cases", "0", "--out", join(dir, "invalid")).status, 2);
  const replay = join(dir, "case.json");
  writeFileSync(
    replay,
    JSON.stringify({ seed: 20261223, i: 275, grade: "private-sentinel" }),
  );
  const bad = audit("--replay", replay, "--out", join(dir, "bad"));
  assert.equal(bad.status, 2);
  assert.ok(!bad.stderr.includes("private-sentinel"));
});
