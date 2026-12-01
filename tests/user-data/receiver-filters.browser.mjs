import assert from "node:assert/strict";
import { isolate, date } from "../ui-review/fixtures.mjs";
import { localOrigin, routes } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const name of ["share-preview", "transfer-receive"]) {
    const path = routes.find(([id]) => id === name)[1];
    for (const width of [320, 390]) {
      for (const locale of ["en", "zh"]) {
        const context = await browser.newContext({
          viewport: { width, height: 844 },
          hasTouch: true,
          locale: locale === "zh" ? "zh-CN" : "en-US",
          reducedMotion: "reduce",
        });
        await isolate(context, origin, name, locale, new Set());
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date(date));
        await page.goto(origin + path);
        if (name === "transfer-receive")
          await page
            .getByRole("button", { name: /Receive favorites|接收收藏/ })
            .click();
        const options = page
          .getByRole("radiogroup", {
            name: locale === "en" ? "Content types" : "内容类型",
          })
          .getByRole("radio");
        await options.first().waitFor();
        assert.equal(await options.count(), 5);
        const rowTops = await options.evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().top),
        );
        assert(Math.max(...rowTops) - Math.min(...rowTops) < 2);
        for (const item of await options.all()) {
          await item.scrollIntoViewIfNeeded();
          const inside = await item.evaluate((el) => {
            const button = el.getBoundingClientRect(),
              count = el.querySelector("small").getBoundingClientRect();
            return (
              button.left >= 0 &&
              button.right <= innerWidth + 1 &&
              count.left >= button.left - 1 &&
              count.right <= button.right + 1
            );
          });
          assert(
            inside,
            `${name} ${width}px ${locale}: ${await item.innerText()}`,
          );
        }
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        await options.nth(3).click();
        assert.equal(await options.nth(3).getAttribute("aria-checked"), "true");
        await context.close();
      }
    }
  }
  console.log(
    "Eight receiving views fit their content-type counts and allow filtering.",
  );
} finally {
  await browser.close();
}
