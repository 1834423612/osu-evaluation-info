import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { date, isolate, fixtureResponse } from "./fixtures.mjs";
import { localOrigin, routes } from "./routes.mjs";
const [url, dir] = process.argv.slice(2);
const origin = localOrigin(url);
await mkdir(dir);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const results = [];
try {
  for (const width of [390, 1440])
    for (const action of [
      "share",
      "share-preview",
      "Set up sync",
      "Merge once",
    ]) {
      const account = !action.startsWith("share"),
        name = account ? "account" : action;
      const [, path] = routes.find((r) => r[0] === name);
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        locale: "en-US",
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      const hold = Promise.withResolvers(),
        start = Promise.withResolvers();
      const result = {
        name,
        action,
        width,
        revision: process.env.REVIEW_REVISION,
        checks: [],
      };
      try {
        await isolate(ctx, origin, name, "en", new Set());
        let first = true;
        if (account)
          await ctx.route(origin + "/api/sync", async (route) => {
            const input = route.request().postDataJSON();
            // Hold only automatic initialization, allowing the manual preview to finish.
            if (first && input?.operations?.length === 0) {
              first = false;
              start.resolve();
              await hold.promise;
            }
            await route.fulfill(
              fixtureResponse(new URL(route.request().url()), name, input),
            );
          });
        const page = await ctx.newPage();
        await page.clock.setFixedTime(new Date(date));
        await page.goto(origin + path);
        if (account) {
          const timeout = AbortSignal.timeout(8000);
          await Promise.race([
            start.promise,
            new Promise((_, reject) =>
              timeout.addEventListener(
                "abort",
                () => reject(Error("Automatic initialization did not start")),
                { once: true },
              ),
            ),
          ]);
          const trigger = page
            .getByRole("button", { name: action, exact: true })
            .first();
          await trigger.click({ timeout: 5000 });
          const dialog = page
            .getByRole("dialog")
            .filter({
              has: page.getByRole("heading", {
                name: "Merge favorites",
                exact: true,
              }),
            });
          await dialog.waitFor({ timeout: 6000 });
          await dialog
            .getByText("Device-only items", { exact: true })
            .waitFor();
          result.checks.push("uninitialized action opens merge preview");
          await dialog
            .getByRole("button", { name: "Close", exact: true })
            .click();
          await dialog.waitFor({ state: "hidden" });
          result.checks.push("cancel closes preview");
          hold.resolve();
          await page
            .getByRole("button", { name: "Sync now", exact: true })
            .waitFor({ timeout: 8000 });
          assert.equal(await trigger.count(), 0);
          result.checks.push(
            "automatic initialization replaces transient controls with Sync now",
          );
        } else {
          await page.locator('main a[href="/saved"]').first().click();
          await page.waitForURL((u) => u.pathname === "/saved", {
            waitUntil: "domcontentloaded",
          });
          await page
            .getByText("Calculus I", { exact: false })
            .first()
            .waitFor({ timeout: 6000 });
          result.checks.push("navigation reaches hydrated saved items");
        }
        await page.screenshot({
          path: join(
            dir,
            name + "-" + action.replaceAll(" ", "-") + "-" + width + ".png",
          ),
          animations: "disabled",
        });
      } catch (e) {
        result.error = e.message.split("\n")[0];
      } finally {
        hold.resolve();
        await ctx.close();
        results.push(result);
        await writeFile(
          join(dir, "results.json"),
          JSON.stringify(results, null, 2),
        );
        console.log(
          name,
          action,
          width,
          result.checks.length,
          result.error || "",
        );
      }
    }
} finally {
  await browser.close();
}
