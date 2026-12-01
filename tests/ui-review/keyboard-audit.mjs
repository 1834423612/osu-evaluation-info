import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { date, isolate } from "./fixtures.mjs";
import { fixtureMarker } from "./ready.mjs";
import { localOrigin, routes } from "./routes.mjs";
const [source, directory] = process.argv.slice(2),
  origin = localOrigin(source),
  root = resolve(directory);
await mkdir(root, { recursive: false });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const reports = [];
const selected = new Set([
  "home",
  "rmp",
  "saved",
  "planning",
  "calendar",
  "account",
  "reference",
  "admin-rmp",
  "admin-users",
]);
async function exercise(page, trigger, region, kind) {
  const label =
    (await trigger.getAttribute("aria-label")) || (await trigger.innerText());
  await trigger.focus();
  await trigger.press("Enter", { timeout: 3000 });
  const box = page.locator(region).filter({ visible: true }).last();
  await box.waitFor({ timeout: 3500 });
  const result = { kind, label, opened: true };
  if (kind === "menu") {
    await page.keyboard.press("ArrowDown");
    result.focusMovedInside = await box.evaluate((node) =>
      node.contains(document.activeElement),
    );
    await page.keyboard.press("End");
    result.endInside = await box.evaluate((node) =>
      node.contains(document.activeElement),
    );
  } else {
    const node = await box.elementHandle();
    await page
      .waitForFunction((el) => el.contains(document.activeElement), node, {
        timeout: 2500,
      })
      .catch(() => {});
    result.focusInsideOnOpen = await box.evaluate((el) =>
      el.contains(document.activeElement),
    );
    const excursions = [];
    for (const key of [
      "Tab",
      "Tab",
      "Shift+Tab",
      "Shift+Tab",
      "Shift+Tab",
      "Tab",
    ]) {
      await page.keyboard.press(key);
      if (!(await box.evaluate((el) => el.contains(document.activeElement))))
        excursions.push(key);
    }
    result.focusEscapes = excursions;
  }
  await page.keyboard.press("Escape");
  await box.waitFor({ state: "hidden", timeout: 3000 });
  const opener = await trigger.elementHandle({ timeout: 1000 });
  result.focusReturned = await page
    .waitForFunction((el) => document.activeElement === el, opener, {
      timeout: 1500,
    })
    .then(
      () => true,
      () => false,
    );
  return result;
}
try {
  for (const [name, path, expected] of routes.filter((r) => selected.has(r[0])))
    for (const width of [390, 1440]) {
      const result = {
        name,
        width,
        revision: process.env.REVIEW_REVISION,
        checks: [],
        failed: [],
        excluded: [],
      };
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        timezoneId: "America/New_York",
        locale: "en-US",
        hasTouch: width < 768,
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      try {
        await isolate(ctx, origin, name, "en", new Set());
        const page = await ctx.newPage();
        await page.clock.setFixedTime(new Date(date));
        const reset = async () => {
          await page.goto(origin + path, { waitUntil: "load" });
          const ready = fixtureMarker(name, expected);
          if (ready)
            await page
              .getByText(ready, { exact: false })
              .filter({ visible: true })
              .first()
              .waitFor({ timeout: 6000 });
        };
        await reset();
        // React may attach a click listener directly to a div or article. Inventory
        // these separately from native and ARIA controls, including missing tab stops.
        result.pointerRegions = await page.evaluate(() =>
          [...document.querySelectorAll("*")]
            .filter(
              (el) =>
                typeof el.onclick === "function" &&
                el.checkVisibility() &&
                el.getClientRects().length &&
                !el.matches(
                  "button,input,select,textarea,a,summary,[role=button],[role=tab],[role=option],[role=menuitem],[role=radio],[role=checkbox],[role=switch]",
                ),
            )
            .map((el) => ({
              tag: el.localName,
              label:
                el.getAttribute("aria-label") ||
                el.getAttribute("data-analytics-label") ||
                el.textContent.trim().slice(0, 80),
              tabIndex: el.tabIndex,
            })),
        );
        const focusableArticle = page
          .locator('article[tabindex="0"]')
          .filter({ visible: true })
          .first();
        if (await focusableArticle.count()) {
          try {
            result.checks.push(
              await exercise(
                page,
                focusableArticle,
                '[role="dialog"]',
                "keyboard card",
              ),
            );
          } catch (e) {
            result.failed.push(["card", e.message.split("\n")[0]]);
          }
          await reset();
        }
        const candidates = page
          .locator(
            'button[aria-haspopup="dialog"],button[aria-haspopup="menu"]',
          )
          .filter({ visible: true });
        const total = await candidates.count();
        for (let i = 0; i < total; i++) {
          const trigger = candidates.nth(i),
            type = await trigger.getAttribute("aria-haspopup", {
              timeout: 1500,
            }),
            label =
              (await trigger.getAttribute("aria-label")) ||
              (await trigger.innerText());
          if (
            name !== "home" &&
            (await trigger.evaluate((el) => !!el.closest("header,footer")))
          ) {
            result.excluded.push([label, "shared page chrome"]);
            continue;
          }
          if (!(await trigger.isEnabled())) {
            result.excluded.push([label, "disabled"]);
            continue;
          }
          try {
            result.checks.push(
              await exercise(
                page,
                trigger,
                type === "menu"
                  ? '[role="menu"]'
                  : '[role="dialog"],[role="alertdialog"]',
                type,
              ),
            );
          } catch (e) {
            result.failed.push([label, e.message.split("\n")[0]]);
          }
          await reset();
        }
        const groups = page.getByRole("tablist");
        for (let i = 0; i < (await groups.count()); i++) {
          const group = groups.nth(i),
            tabs = group.getByRole("tab");
          if ((await tabs.count()) < 2) continue;
          const current = group
            .locator('[role="tab"][aria-selected="true"]')
            .first();
          const start = await current.innerText();
          await current.focus();
          await page.keyboard.press("ArrowRight");
          const moved = await page
            .waitForFunction(
              (old) =>
                document.activeElement?.getAttribute("role") === "tab" &&
                document.activeElement.innerText !== old,
              start,
              { timeout: 1800 },
            )
            .then(
              () => true,
              () => false,
            );
          if (moved) await page.keyboard.press("Enter");
          const selectedTab = group
            .locator('[role="tab"][aria-selected="true"]')
            .first();
          const after = await selectedTab.innerText(),
            panel = await selectedTab.getAttribute("aria-controls");
          result.checks.push({
            kind: "tabs",
            label: start,
            moved,
            selected: after,
            panelVisible: panel
              ? await page.locator('[id="' + panel + '"]').isVisible()
              : false,
          });
          await reset();
        }
      } catch (e) {
        result.failed.push(["page", e.message.split("\n")[0]]);
      } finally {
        await ctx.close();
        reports.push(result);
        await writeFile(
          join(root, "results.json"),
          JSON.stringify(reports, null, 2),
        );
        console.log(name, width, result.checks.length, result.failed.length);
      }
    }
} finally {
  await browser.close();
}
