import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin, routes } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const output =
  process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/transfer-recovery";
const baseline = process.env.RECORD_BASELINE === "1";
const path = routes.find(([name]) => name === "transfer-receive")[1];
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
await mkdir(output, { recursive: true });
const results = [];
try {
  for (const width of [390, 1440]) {
    for (const locale of ["en", "zh"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        reducedMotion: "reduce",
      });
      await isolate(ctx, origin, "transfer-expired", locale, new Set());
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(origin + path);
      await page.getByText(/expired or completed|已过期或已完成/).waitFor();
      const receive = page.getByRole("button", {
        name: locale === "zh" ? "接收收藏" : "Receive favorites",
        exact: true,
      });
      if (baseline) assert(await receive.isEnabled());
      else {
        assert.equal(await receive.count(), 0);
        const next = page.getByRole("link", {
          name:
            locale === "zh" ? "输入其他配对码" : "Enter another pairing code",
        });
        assert.equal(await next.getAttribute("href"), "/transfer");
      }
      await page.screenshot({
        path: join(output, `transfer-expired-${locale}-${width}.png`),
      });
      if (!baseline) {
        await page
          .getByRole("link", {
            name:
              locale === "zh" ? "输入其他配对码" : "Enter another pairing code",
          })
          .click();
        await page
          .getByRole("heading", {
            name: locale === "zh" ? "接收转存" : "Receive a transfer",
            exact: true,
          })
          .waitFor();
      }
      for (const doc of ["privacy", "terms", "security"]) {
        await page.goto(origin + "/legal/" + doc);
        const article = page.locator("article");
        await article.waitFor();
        await page.waitForFunction(
          (lang) => document.querySelector("main")?.lang === lang,
          locale === "zh" ? "zh-CN" : "en",
        );
        const metrics = await article
          .locator("p")
          .first()
          .evaluate((p) => {
            const mark = document.createElement("span");
            mark.style.cssText =
              "position:absolute;visibility:hidden;width:1ch";
            p.append(mark);
            const ch = mark.getBoundingClientRect().width;
            mark.remove();
            return {
              width: p.getBoundingClientRect().width,
              characters: p.getBoundingClientRect().width / ch,
              overflow: document.documentElement.scrollWidth - innerWidth,
            };
          });
        assert.equal(metrics.overflow, 0);
        if (!baseline && width === 1440)
          assert(
            metrics.characters <= 73 && metrics.characters > 55,
            JSON.stringify(metrics),
          );
        if (width === 1440)
          await page
            .locator("main nav")
            .last()
            .getByRole("link")
            .last()
            .click();
        if (width === 1440)
          assert.match(new URL(page.url()).hash, /#notice-section-/);
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await page.screenshot({
          path: join(output, `legal-${doc}-${locale}-${width}.png`),
        });
        results.push({ viewportWidth: width, locale, doc, ...metrics });
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }
  if (!baseline) {
    for (const [scenario, status, code, action] of [
      ["production unavailable", 404, "not_available", "status"],
      ["claim expired", 410, "expired", "claim"],
      ["temporary lease", 409, "claimed", "claim"],
      ["temporary outage", 503, "unavailable", "status"],
      ["unknown failure", 404, "unrecognized", "status"],
    ]) {
      const ctx = await browser.newContext();
      await isolate(ctx, origin, "transfer-receive", "en", new Set());
      await ctx.route("**/api/transfers/*", (r) =>
        r.request().postDataJSON()?.action === action
          ? r.fulfill({ status, json: { error: code } })
          : r.fallback(),
      );
      const page = await ctx.newPage();
      await page.goto(origin + path);
      const receive = page.getByRole("button", {
        name: "Receive favorites",
        exact: true,
      });
      if (action === "claim") await receive.click();
      if (code === "expired" || code === "not_available") {
        await page
          .getByRole("link", { name: "Enter another pairing code" })
          .waitFor();
        assert.equal(await receive.count(), 0);
      } else {
        await page
          .getByText(
            code === "claimed"
              ? /Another device/
              : /Could not check this transfer/,
          )
          .waitFor();
        assert(await receive.isEnabled(), scenario);
      }
      await ctx.close();
    }
  }
  await writeFile(
    join(output, "measurements.json"),
    JSON.stringify(results, null, 2),
  );
  console.log(
    `Passed ${baseline ? "baseline capture" : "transfer recovery and retry checks"}; ${results.length} legal widths verified.`,
  );
} finally {
  await browser.close();
}
