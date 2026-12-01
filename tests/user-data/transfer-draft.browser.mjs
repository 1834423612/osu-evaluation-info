import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { snapshot } from "./fixtures.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const output = process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/transfer-draft";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const confirmations = [];
    page.on("dialog", async (prompt) => {
      confirmations.push(prompt.message());
      await prompt.accept();
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({
          json: url.pathname.includes("get-session") ? null : { transfers: [] },
        });
      return route.continue();
    });
    await page.addInitScript((snapshot) => {
      localStorage.setItem("course-atlas:locale:v1", "en");
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
      for (const [index, key] of [
        "saved",
        "saved-sections",
        "saved-instructors",
        "saved-syllabi",
      ].entries())
        localStorage.setItem(
          "course-atlas:" + key + ":v1",
          JSON.stringify([snapshot.items[index].payload]),
        );
    }, snapshot);
    await page.goto(new URL("/transfer", base).href);
    const trigger = page.getByRole("button", { name: "Transfer", exact: true });
    const dialog = page.getByRole("dialog");
    for (const state of ["pristine", "restored", "changed", "expiry"]) {
      await trigger.focus();
      await trigger.click();
      const checkbox = dialog.getByRole("checkbox").first();
      await checkbox.waitFor();
      if (state === "pristine")
        await page.screenshot({ path: output + "/draft-" + width + ".png" });
      if (state === "changed" || state === "restored") await checkbox.click();
      if (state === "restored") await checkbox.click();
      if (state === "expiry") {
        await dialog.getByRole("combobox").click();
        await page.getByRole("option", { name: "15 minutes" }).click();
      }
      const count = confirmations.length;
      await dialog
        .getByRole("button", { name: "Close", exact: true })
        .last()
        .click();
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction(
        () => document.activeElement?.textContent?.trim() === "Transfer",
      );
      assert.equal(
        confirmations.length - count,
        Number(state === "changed" || state === "expiry"),
        state + " at " + width,
      );
    }
    await page.goto(new URL("/saved", base).href);
    await page.locator(".course-card").first().waitFor();
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("button", { name: "Transfer", exact: true }).click();
    const nestedExpiry = page
      .getByRole("dialog", { name: "Transfer to another device" })
      .getByRole("combobox");
    const dialogLayer = await nestedExpiry.evaluate((trigger) =>
      Number(getComputedStyle(trigger.closest('[role="dialog"]')).zIndex),
    );
    await nestedExpiry.click();
    const menuLayer = await page
      .getByRole("listbox")
      .evaluate((listbox) =>
        Number(
          getComputedStyle(
            listbox.closest("[data-radix-popper-content-wrapper]"),
          ).zIndex,
        ),
      );
    assert.ok(
      menuLayer > dialogLayer,
      `Expiry menu layer ${menuLayer} must appear above dialog ${dialogLayer} at ${width}px`,
    );
    await page.getByRole("option", { name: "15 minutes" }).click();
    assert.equal(await nestedExpiry.innerText(), "15 minutes");
    await page.close();
  }
} finally {
  await browser.close();
}
