import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const origin = localOrigin(
  process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000",
);

try {
  for (const width of [320, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    await isolate(page.context(), origin, "legal", "en", new Set());
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const name of ["terms", "privacy", "security"]) {
      await page.goto(`${origin}/legal/${name}`, { waitUntil: "networkidle" });
      for (const locale of ["en", "zh"]) {
        const copy = JSON.parse(
          await readFile(
            new URL(
              `../../src/content/legal/${locale}/${name}.json`,
              import.meta.url,
            ),
            "utf8",
          ),
        );
        const main = page.locator("main");
        if (locale === "zh")
          await main.getByRole("button", { name: "简体中文" }).click();
        await main
          .getByRole("heading", { name: copy.title, exact: true })
          .waitFor();
        assert.equal(
          await main.getAttribute("lang"),
          locale === "zh" ? "zh-CN" : "en",
        );
        assert.equal(
          await main.locator('a[aria-current="page"]').getAttribute("href"),
          `/legal/${name}`,
        );
        assert.notEqual(
          await main
            .locator('a[aria-current="page"]')
            .evaluate((link) => getComputedStyle(link).borderBottomColor),
          "rgba(0, 0, 0, 0)",
        );
        assert.deepEqual(await main.locator("article p").allTextContents(), [
          copy.intro,
          ...copy.sections.flatMap((section) => section.paragraphs),
        ]);
        assert.deepEqual(
          await main.locator("article h2").allTextContents(),
          copy.sections.map(
            (section, index) => `${index + 1}. ${section.title}`,
          ),
        );
        if (width < 768) await main.locator("details > summary").click();
        const toc = main.getByRole("navigation", {
          name: locale === "zh" ? "本页目录" : "On this page",
        });
        assert.equal(await toc.getByRole("link").count(), copy.sections.length);
        const section = main.locator("article section").nth(1);
        await toc.getByRole("link").nth(1).press("Enter");
        await page.waitForURL((url) => url.hash === "#notice-section-2");
        await page.waitForFunction(
          () =>
            document.getElementById("notice-section-2").getBoundingClientRect()
              .top < innerHeight,
        );
        const header = await page.locator(".app-header").boundingBox();
        assert((await section.boundingBox()).y >= header.y + header.height - 1);
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "All three notices preserve bilingual text and section anchors at 320/768/1440px.",
  );
} finally {
  await browser.close();
}
