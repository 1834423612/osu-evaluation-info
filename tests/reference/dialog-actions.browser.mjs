import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const base = localOrigin(
  process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000",
);
const output =
  process.env.GUIDE_TEST_OUTPUT ?? ".cache/reference-dialog-actions";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [390, 1440]) {
    for (const route of ["saved", "planning"]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
        hasTouch: width === 390,
      });
      await isolate(context, base, route, "en", new Set());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base + "/" + route);
      const opener =
        route === "saved"
          ? page.locator('[data-analytics-action="course_open"]').first()
          : page
              .getByRole("button", { name: "MATH 1151", exact: true })
              .first();
      await opener.click();
      const outer = page.getByRole("dialog").last();
      const ratings = outer.getByRole("tab", {
        name: route === "saved" ? "Evaluations & trends" : "Evaluations",
        exact: true,
      });
      await ratings.click();
      const trigger = outer.locator('[data-reference-info="scoring"]').first();
      // These hit tests must use trusted clicks; the previous overlay covered the
      // nested panel even when Playwright's visibility check returned true.
      await trigger.click();
      const help = page.locator("[data-reference-drawer]");
      await help.getByText("Show the calculation", { exact: true }).click();
      assert(await help.getByRole("math").isVisible());
      for (const [label, path] of [
        ["Project · Data and methods", "/methodology"],
        ["Open the full guide", "/reference#scoring"],
      ]) {
        const link = help.getByRole("link", { name: label, exact: true });
        const [popup] = await Promise.all([
          page.waitForEvent("popup"),
          link.click(),
        ]);
        await popup.waitForURL(base + path);
        await popup.close();
      }
      await page.screenshot({
        path: join(output, `${route}-explanation-${width}.png`),
      });
      await help.getByRole("button", { name: "Close explanation" }).click();
      await help.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.matches('[data-reference-info="scoring"]'),
      );
      await trigger.click();
      await page.keyboard.press("Escape");
      await help.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.matches('[data-reference-info="scoring"]'),
      );
      if (route === "planning") {
        const folders = outer
          .getByRole("button", { name: /Edit saved folders/ })
          .first();
        await folders.click();
        await page
          .getByRole("button", { name: "Remove from favorites", exact: true })
          .click();
        const undo = outer.getByRole("button", { name: "Undo", exact: true });
        await undo.click();
        await folders.waitFor();
        assert.equal(await folders.getAttribute("aria-pressed"), "true");
      }
      await outer
        .getByRole("button", {
          name: route === "planning" ? "Close" : "Close course details",
          exact: true,
        })
        .filter({ visible: true })
        .last()
        .click();
      await page.waitForFunction(
        () => !document.querySelector('[role="dialog"][data-state="open"]'),
      );
      await page.waitForFunction(
        (node) => node === document.activeElement,
        await opener.elementHandle(),
        { timeout: 3500 },
      );
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        route,
        width,
        "calculation, both links, close, Escape and focus passed",
      );
    }
  }
} finally {
  await browser.close();
}
