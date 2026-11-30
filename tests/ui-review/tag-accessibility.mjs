import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { date, isolate } from "./fixtures.mjs";
import { localOrigin } from "./routes.mjs";
const [url, dir] = process.argv.slice(2),
  origin = localOrigin(url);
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
    for (const locale of ["en", "zh"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        serviceWorkers: "block",
        reducedMotion: "reduce",
        locale: "en-US",
      });
      const result = {
        width,
        locale,
        revision: process.env.REVIEW_REVISION,
        states: [],
      };
      const zh = locale === "zh",
        expectedName = zh ? "自定义标签" : "Your tags",
        expectedDescription = zh
          ? "最多 12 个标签，每个不超过 24 字符。"
          : "Up to 12 tags, 24 characters each.";
      try {
        await isolate(ctx, origin, "saved", locale, new Set());
        const page = await ctx.newPage();
        await page.clock.setFixedTime(new Date(date));
        await page.goto(origin + "/saved");
        await page.getByText("Calculus I", { exact: false }).first().waitFor();
        await page
          .getByRole("button", {
            name: zh ? "新建分组" : "New collection",
            exact: true,
          })
          .click();
        const dialog = page.getByRole("dialog"),
          field = dialog.getByPlaceholder(
            zh ? "例如：专业必修" : "e.g. Career prep",
            { exact: true },
          );
        await field.evaluate((el) => {
          el.dataset.tagAudit = "field";
          el.labels[0].dataset.tagAudit = "label";
        });
        const cdp = await ctx.newCDPSession(page);
        const { root } = await cdp.send("DOM.getDocument");
        const { nodeId } = await cdp.send("DOM.querySelector", {
          nodeId: root.nodeId,
          selector: '[data-tag-audit="field"]',
        });
        async function measure(action) {
          const { nodes } = await cdp.send("Accessibility.getPartialAXTree", {
            nodeId,
            fetchRelatives: false,
          });
          const ax = nodes.find((n) => !n.ignored);
          const identity = await field.evaluate((el) => ({
            idUnique:
              !!el.id &&
              document.querySelectorAll("#" + CSS.escape(el.id)).length === 1,
            explicitLabel: !!el.id && el.labels[0]?.htmlFor === el.id,
          }));
          result.states.push({
            action,
            name: ax?.name?.value || "",
            description: ax?.description?.value || "",
            ...identity,
          });
        }
        await measure("initial");
        await page.locator('[data-tag-audit="label"]').click();
        result.labelFocused = await field.evaluate(
          (el) => document.activeElement === el,
        );
        await field.fill("Review tag");
        await field.press("Enter");
        const remove = (tag) =>
          dialog.getByRole("button", {
            name: (zh ? "移除标签 " : "Remove tag ") + tag,
            exact: true,
          });
        await remove("Review tag").waitFor();
        await measure("add custom");
        const preset = dialog.getByRole("button", {
          name: "Research",
          exact: true,
        });
        await preset.click();
        await remove("Research").waitFor();
        await measure("add preset");
        const screenshot = "tags-" + locale + "-" + width + ".png";
        await field.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: join(dir, screenshot),
          animations: "disabled",
        });
        result.screenshot = screenshot;
        await remove("Research").click();
        await remove("Research").waitFor({ state: "hidden" });
        await measure("remove preset");
        await remove("Review tag").click();
        await remove("Review tag").waitFor({ state: "hidden" });
        await measure("remove custom");
        result.stable =
          result.labelFocused &&
          result.states.every(
            (s) =>
              s.name === expectedName &&
              s.description === expectedDescription &&
              s.idUnique &&
              s.explicitLabel,
          );
        if (process.env.REVIEW_STRICT === "1")
          assert.equal(result.stable, true);
      } catch (e) {
        result.error = e.message.split("\n")[0];
      } finally {
        await ctx.close();
        results.push(result);
        await writeFile(
          join(dir, "results.json"),
          JSON.stringify(results, null, 2),
        );
        console.log(
          width,
          locale,
          result.states.length,
          result.stable,
          result.error || "",
        );
      }
    }
} finally {
  await browser.close();
}
if (results.some((r) => r.error)) process.exitCode = 1;
