import assert from "node:assert/strict";
import test from "node:test";
import { createBrowserGlossaryClient } from "../../src/lib/translation/glossary-client.ts";

test("browser glossary refresh shares reads, discovers a live revision and retains it during errors", async () => {
  let time = 0,
    calls = 0;
  const client = createBrowserGlossaryClient(
    async () => {
      calls++;
      if (calls === 3) throw Error("offline");
      return Response.json({
        revision: calls,
        version: `academic-v1:${calls}`,
        entries: [
          { en: "extra credit", zh: calls === 1 ? "额外加分" : "课程加分" },
        ],
      });
    },
    () => time,
  );
  const one = client.read();
  assert.equal(client.read(), one);
  assert.equal((await one).version, "academic-v1:1");
  time = 14000;
  assert.equal((await client.read()).version, "academic-v1:1");
  time = 15001;
  const beforeRefresh = client.cacheIdentity();
  const refreshed = client.read();
  assert.notEqual(client.cacheIdentity(), beforeRefresh);
  assert.equal((await refreshed).version, "academic-v1:2");
  time = 30002;
  assert.equal((await client.read()).version, "academic-v1:2");
  assert.equal(calls, 3);
});

test("an explicit redisplay checks the current glossary even within the background refresh interval", async () => {
  let revision = 1;
  const client = createBrowserGlossaryClient(
    async () =>
      Response.json({
        revision,
        version: `academic-v1:${revision}`,
        entries: [
          { en: "extra credit", zh: revision === 1 ? "额外加分" : "课程加分" },
        ],
      }),
    () => 0,
  );
  assert.equal((await client.read()).revision, 1);
  revision = 2;
  assert.equal((await client.read(true)).revision, 2);
});
