import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  planSchema,
} from "../../src/lib/planning/model.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import {
  addPlanningCourse,
  boardCourses,
} from "../../src/lib/planning/workspace.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.argv[2]);
const out = process.env.TRANSFER_SCREENSHOTS;
if (out) mkdirSync(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
let seq = 0;
const id = () => "id-" + ++seq;
const add = (p, number, term) =>
  addPlanningCourse(p, { subject: "CSE", number }, term, id);
const home = add(emptyPlan(), "2111", "Autumn2026");
home.documents.push({
  id: "audit",
  source: "standard-audit",
  auditMode: "official",
  pdfOrigin: "export",
  catalogTerm: null,
});
let alt = add(emptyPlan(), "1223", "Autumn2026");
alt = add(alt, "2221", "Spring2027");
alt = add(alt, "2111", "Autumn2027");
// Compare the exact persisted baseline, including all serialized fields.
// addPlanningCourse may hold repeated: undefined until the first JSON write.
const workspace = JSON.parse(
  JSON.stringify(
    createScenario(
      createScenario(home, "Alternate", "alt", alt),
      "Another",
      "other",
    ),
  ),
);
const codes = (p) =>
  boardCourses(p)
    .map((r) => r.course.number)
    .sort();
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [locale, width] of [
    ["en", 320],
    ["zh", 390],
    ["en", 1280],
    ["zh", 1280],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      hasTouch: width < 600,
      isMobile: width < 600,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(context, origin, "guest", locale, new Set());
    await context.addInitScript(
      ({ key, data }) => {
        if (!sessionStorage.getItem("seed-transfer")) {
          localStorage.setItem(key, data);
          sessionStorage.setItem("seed-transfer", "1");
        }
      },
      { key: PLAN_STORAGE_KEY, data: JSON.stringify(workspace) },
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(16000);
    const read = () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        PLAN_STORAGE_KEY,
      );
    const open = page.locator('[data-transfer-scope="schedule"]');
    const dialog = page.locator("[data-transfer-dialog]");
    const confirm = dialog.locator("[data-transfer-confirm]");
    const saved = dialog.locator("[data-transfer-success]");
    const selected = page
      .locator("[data-plan-library] [aria-label]:visible")
      .filter({ hasText: "Alternate" })
      .first();
    const scope = dialog.locator("[data-transfer-mode]");
    const option = async (trigger, name) => {
      await trigger.click();
      await page.getByRole("option", { name, exact: true }).click();
    };
    async function capture(name) {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " page overflow",
      );
      if (await dialog.isVisible()) {
        assert.ok(
          await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          name + " transfer overflow",
        );
      }
      if (out)
        await page.screenshot({
          path: out + "/" + locale + "-" + width + "-" + name + ".png",
          animations: "disabled",
        });
    }
    await page.goto(origin + "/planning?plan=alt", {
      waitUntil: "domcontentloaded",
      timeout: 45000,
    });
    await selected.waitFor();
    await open.locator("svg").waitFor();
    if (width < 600)
      assert(
        await selected
          .locator("span")
          .first()
          .evaluate((el) => el.clientWidth >= 48),
        "The selected plan remains readable beside the compact toolbar",
      );
    await capture("toolbar");
    await open.focus();
    await page.keyboard.press("Enter");
    await dialog.locator("[data-transfer-conflicts]").waitFor();
    await capture("preview");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(await read(), workspace);
    if (width >= 600)
      await page.waitForFunction(() =>
        document.activeElement?.matches('[data-transfer-scope="schedule"]'),
      );
    await page.locator('[data-transfer-period="Autumn2026"]').click();
    assert.match(await scope.innerText(), /2026/);
    await option(dialog.locator('[data-transfer-plan="to"]'), "Another");
    await confirm.click();
    await saved.waitFor();
    const merged = await read();
    assert.deepEqual(codes(merged.scenarios[1].plan), ["1223"]);
    assert.deepEqual(merged.scenarios[0], workspace.scenarios[0]);
    assert.deepEqual(merged.documents, home.documents);
    await confirm.click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(await read(), workspace);
    assert.ok(!new URL(page.url()).searchParams.has("plan"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await selected.waitFor();
    await page.locator('[data-transfer-period="2026"]').click();
    assert.match(await scope.innerText(), /2026.*2027/);
    // Storage changed without a delivered event. The commit must re-read under the lock.
    await page.evaluate((key) => {
      const current = JSON.parse(localStorage.getItem(key));
      current.scenarios[1].title = "Another revised";
      localStorage.setItem(key, JSON.stringify(current));
    }, PLAN_STORAGE_KEY);
    await confirm.click();
    const stale = dialog.locator("[data-transfer-stale]");
    await stale.waitFor();
    assert.deepEqual(codes(await read()), ["2111"]);
    assert.ok(await confirm.isDisabled());
    await stale.getByRole("button").click();
    if (width === 1280) {
      await page.evaluate((key) => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === key) {
            Storage.prototype.setItem = original;
            throw new DOMException("Quota full", "QuotaExceededError");
          }
          return original.call(this, k, v);
        };
      }, PLAN_STORAGE_KEY);
      await confirm.click();
      await dialog
        .getByRole("alert")
        .filter({ hasText: /storage|存储/ })
        .waitFor();
      assert.deepEqual(codes(await read()), ["2111"]);
    }
    await confirm.click();
    await saved.waitFor();
    const year = await read();
    assert.deepEqual(codes(year), ["1223", "2111", "2221"]);
    assert.equal(year.scenarios[1].title, "Another revised");
    assert.ok(year.documents.some((d) => d.id === "audit"));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await open.click();
    await option(dialog.locator('[data-transfer-plan="from"]'), "Alternate");
    await option(
      scope,
      locale === "en" ? "Entire plan including BDP" : "整份资料（含 BDP）",
    );
    assert.ok(await confirm.isDisabled());
    await capture("replace");
    const backup = page.waitForEvent("download");
    await dialog
      .getByRole("button", {
        name: locale === "en" ? "Back up all plans" : "备份全部资料",
      })
      .click();
    const file = await backup;
    assert.deepEqual(
      planSchema.parse(JSON.parse(readFileSync(await file.path(), "utf8"))),
      year,
    );
    await dialog.locator("[data-transfer-check]").click();
    await confirm.click();
    await saved.waitFor();
    const complete = await read();
    assert.deepEqual(complete.documents, alt.documents);
    assert.deepEqual(complete.scenarios, year.scenarios);
    const newest = structuredClone(complete);
    newest.scenarios[1].title = "Edited again";
    await page.evaluate(
      ({ key, data }) => {
        localStorage.setItem(key, data);
        window.dispatchEvent(
          new StorageEvent("storage", {
            key,
            newValue: data,
            storageArea: localStorage,
          }),
        );
      },
      { key: PLAN_STORAGE_KEY, data: JSON.stringify(newest) },
    );
    await stale.waitFor();
    assert.ok(await confirm.isDisabled());
    assert.deepEqual(await read(), newest);
    assert.deepEqual(errors, []);
    await context.close();
    console.log("transfer", locale, width, "passed");
  }
} finally {
  await browser.close();
}
