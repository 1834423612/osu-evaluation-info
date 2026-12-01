import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { date, isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.LAYOUT_TEST_OUTPUT ?? ".cache/category-navigation";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [320, 390, 768, 1440]) {
    for (const locale of ["en", "zh"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 844 },
        reducedMotion: "reduce",
      });
      try {
        await isolate(ctx, origin, "home", locale, new Set());
        const page = await ctx.newPage();
        await page.clock.setFixedTime(new Date(date));
        for (const route of ["updates", "rmp", "saved", "history"]) {
          console.log("Checking", route, locale, width);
          await page.goto(origin + "/" + route);
          if (route === "updates" || route === "rmp") {
            await page
              .getByText(route === "updates" ? "Calculus I" : "Sam Field", {
                exact: true,
              })
              .first()
              .waitFor();
            const form = page.locator("main form").first();
            const choices = form.getByRole("combobox");
            await choices.first().waitFor();
            const boxes = await choices.evaluateAll((elements) =>
              elements.map((element) => {
                const rect = element.getBoundingClientRect(),
                  icon = element
                    .querySelector("svg:last-child")
                    .getBoundingClientRect();
                return {
                  y: rect.y,
                  rightSpace: rect.right - icon.right,
                  width: rect.width,
                };
              }),
            );
            assert(
              boxes.every((b) => b.rightSpace < 20 && b.width > 35),
              route + " misplaced indicator: " + JSON.stringify(boxes),
            );
            if (width <= 390)
              assert(
                Math.abs(boxes[0].y - boxes[1].y) <= 1,
                route + " filter pairing",
              );
            await choices.first().focus();
            await page.keyboard.press("ArrowDown");
            await page
              .getByRole("listbox")
              .getByRole("option", { selected: true })
              .locator(":scope:focus")
              .waitFor();
            await page.keyboard.press("Escape");
            await choices
              .first()
              .locator(":scope:focus")
              .waitFor({ timeout: 4000 });
          } else {
            const group =
              route === "saved"
                ? page.getByRole("tablist")
                : page.getByRole("radiogroup");
            const controls = group.first().locator("button");
            await controls.first().waitFor();
            const all = await controls.evaluateAll((elements) =>
              elements.map((el) => el.getBoundingClientRect().top),
            );
            assert(
              Math.max(...all) - Math.min(...all) < 2,
              route + " wrapped categories",
            );
            await controls.first().focus();
            await page.keyboard.press("End");
            await controls
              .last()
              .locator(":scope:focus")
              .waitFor({ timeout: 4000 });
            assert(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth + 1,
              ),
              route + " last category overflows",
            );
            await page.keyboard.press("Home");
            await controls
              .first()
              .locator(":scope:focus")
              .waitFor({ timeout: 4000 });
            if (route === "history") {
              const longTitle =
                locale === "en"
                  ? "MATH 1151 · Differential and integral calculus of one real variable, with applications"
                  : "MATH 1151 · 单变量微积分与应用、先修要求及多班次开课记录";
              await page.evaluate((title) => {
                const key = "course-atlas:history:v1";
                const records = JSON.parse(localStorage.getItem(key));
                localStorage.setItem(
                  key,
                  JSON.stringify([
                    { ...records[0], title, context: "Autumn 2026 · Columbus" },
                  ]),
                );
                window.dispatchEvent(new Event("course-atlas:history-change"));
              }, longTitle);
              await page.getByText(longTitle, { exact: true }).waitFor();
              await page.getByRole("link", { name: /MATH 1151/ }).waitFor();
              const row = page
                .locator("main li")
                .filter({ has: page.getByRole("link", { name: /MATH 1151/ }) })
                .first();
              const time = row.locator("time"),
                title = row.locator("strong");
              assert(
                Math.abs(
                  (await time.boundingBox()).y - (await title.boundingBox()).y,
                ) < 7,
              );
              assert((await row.boundingBox()).height <= 46);
              await row.getByRole("checkbox").check();
              assert(await row.getByRole("checkbox").isChecked());
            }
          }
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            route + " viewport overflow",
          );
          await page.screenshot({
            path: join(output, route + "-" + width + "-" + locale + ".png"),
          });
        }
        console.log(
          locale,
          width,
          "filter geometry, listbox focus, category navigation and history rows passed",
        );
      } finally {
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
