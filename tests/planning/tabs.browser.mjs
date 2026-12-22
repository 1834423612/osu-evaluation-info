import assert from "node:assert/strict";
import { isolate, seedData } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const origin = localOrigin(process.argv[2]);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await isolate(ctx, origin, "account", "zh", new Set());
  const { planKey, planValue } = seedData("zh", "account");
  const accountId = "review-user",
    key = planKey + ":account:" + accountId;
  const plan = JSON.parse(planValue);
  let version = 12,
    reads = 0,
    writes = 0;
  await ctx.route(origin + "/api/planning/backup", (route) => {
    if (route.request().method() === "GET") reads++;
    else writes++;
    return route.fulfill({
      json: { accountId, version, plan: version === 12 ? plan : null },
    });
  });
  await ctx.addInitScript(
    ({ key, plan, version }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({ plan, base: plan, cloud: plan, version }),
        );
    },
    { key, plan, version },
  );
  const a = await ctx.newPage(),
    b = await ctx.newPage();
  const read = () =>
    a.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  a.setDefaultTimeout(15000);
  await a.goto(origin + "/planning");
  await a.waitForFunction(
    (key) => !!JSON.parse(localStorage.getItem(key))?.syncedAt,
    key,
  );
  await b.goto(origin + "/planning");
  await b.waitForFunction(() => document.querySelector("[data-unassigned]"));
  await a.waitForTimeout(2300);
  assert.ok(reads >= 2);
  const baseline = reads;
  // Acknowledgements and unrelated preference caches are not edits.
  await b.evaluate((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(
      key,
      JSON.stringify({ ...data, syncedAt: new Date().toISOString() }),
    );
    localStorage.setItem("unrelated", "changed");
  }, key);
  await a.waitForTimeout(2350);
  assert.equal(reads, baseline, "No cross-tab polling loop");
  version = 11;
  const late = a.waitForResponse((r) =>
    r.url().endsWith("/api/planning/backup"),
  );
  await a.evaluate(() => window.dispatchEvent(new Event("online")));
  await late;
  await a.waitForTimeout(450);
  assert.equal((await read()).version, 12);
  assert.ok((await read()).plan);
  assert.equal(writes, 0);
  console.log({ baseline, reads, writes, version: (await read()).version });
} finally {
  await browser.close();
}
