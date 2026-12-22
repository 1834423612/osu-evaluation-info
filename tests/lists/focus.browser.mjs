import assert from "node:assert/strict";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const origin = localOrigin(process.argv[2]);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const account of ["guest", "account"]) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await isolate(context, origin, account, "zh", new Set());
    const counts = { lists: 0, pathways: 0 };
    await context.route(origin + "/api/lists*", async (route) => {
      counts.lists++;
      return route.fulfill({
        json: { lists: [], more: false },
        headers: { etag: '"1"' },
      });
    });
    await context.route(origin + "/api/pathways", (route) => {
      counts.pathways++;
      return route.continue();
    });
    const p = await context.newPage();
    await p.goto(origin + "/lists?pathways=all");
    await p.locator("#pathways").waitFor();
    await p.waitForTimeout(650);
    const initial = { ...counts };
    assert.ok(initial.lists && initial.pathways);
    await p.evaluate(() => {
      for (let i = 0; i < 4; i++) {
        window.dispatchEvent(new Event("blur"));
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("focus"));
      }
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: false }),
      );
    });
    await p.waitForTimeout(550);
    console.log(account, initial, counts);
    assert.deepEqual(
      counts,
      initial,
      "Returning to the same list should not trigger any list or pathway read",
    );
    await p.evaluate(() => {
      const channel = new BroadcastChannel("waho:lists:changed");
      channel.postMessage("refresh");
      channel.close();
    });
    await p.waitForTimeout(400);
    assert.equal(
      counts.lists,
      initial.lists + 1,
      "A real mutation in another tab invalidates the list",
    );
    assert.equal(counts.pathways, initial.pathways);
    await context.close();
  }
} finally {
  await browser.close();
}
