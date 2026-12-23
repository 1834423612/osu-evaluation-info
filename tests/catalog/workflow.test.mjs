import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { it } from "node:test";
import { catalogTestUrl } from "./test-database.mjs";

it("catalog tests never pick up an implicit remote application database", () => {
  const local = "postgresql://localhost/fixture?host=/tmp/catalog-test";
  const remote = "postgresql://db.example.org/test";
  assert.equal(catalogTestUrl({ DATABASE_URL: local }), local);
  assert.equal(
    catalogTestUrl({ DATABASE_URL: remote, CATALOG_TEST_DATABASE_URL: local }),
    local,
  );
  assert.equal(catalogTestUrl({ CATALOG_TEST_DATABASE_URL: remote }), remote);
  for (const value of [
    undefined,
    remote,
    local + "&host=remote.example",
    local + "&hostaddr=192.0.2.5",
  ]) {
    assert.throws(() => catalogTestUrl({ DATABASE_URL: value }), /disposable/);
  }
  assert.throws(
    () => catalogTestUrl({ DATABASE_URL: local, PGHOSTADDR: "192.0.2.5" }),
    /disposable/,
  );
});

it("catalog automation only accepts the four-hour schedule or an explicit master retry", async () => {
  const source = (
    await readFile(
      new URL("../../.github/workflows/osu-catalog-sync.yml", import.meta.url),
      "utf8",
    )
  ).replace(/\r\n/g, "\n");
  const events = source.match(/^on:\n((?:[ \t].*\n|\n)*)/m)?.[1];
  assert.ok(events, "explicit workflow trigger block required");
  assert.deepEqual(
    [...events.matchAll(/^  ([a-z_]+):/gm)].map((match) => match[1]),
    ["schedule", "workflow_dispatch"],
  );
  assert.match(events, /cron: ["']17 \*\/4 \* \* \*["']/);
  assert.match(events, /timezone: ["']America\/New_York["']/);
  assert.doesNotMatch(
    source,
    /^\s*(?:push|pull_request|repository_dispatch|workflow_call):/m,
  );
  assert.match(events, /apply:[\s\S]*type: boolean[\s\S]*default: false/);
  assert.ok(
    source.includes(
      "if: github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/master' && inputs.apply)",
    ),
  );
  assert.match(source, /cancel-in-progress: false/);
  assert.doesNotMatch(source, /run:.*catalog:migrate/);
  assert.doesNotMatch(
    source,
    /^\s*uses:/m,
    "owner-only policy rejects external Actions",
  );
  assert.ok(
    source.indexOf("Validate database configuration") <
      source.indexOf("git init"),
  );
  assert.match(source, /fetch --no-tags --depth=1 origin "\$GITHUB_SHA"/);
  assert.match(source, /test "\$\(git rev-parse HEAD\)" = "\$GITHUB_SHA"/);
  assert.match(source, /run: bash scripts\/ci\/setup-catalog-runtime.sh/);
  const sync = source.indexOf("run: pnpm catalog:sync");
  assert.ok(sync >= 0);
  assert.doesNotMatch(
    source,
    /catalog:prune/,
    "scheduled synchronization must retain every archived generation",
  );
});
