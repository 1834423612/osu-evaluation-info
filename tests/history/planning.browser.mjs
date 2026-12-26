import assert from "node:assert/strict";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { runHistoryScreens } from "./session.browser.mjs";
import {
  studyTab,
  readStudyTerms,
  findStudyItem,
  expandSettings,
} from "../planning/study-pages.mjs";

await runHistoryScreens(
  "planning",
  async ({ page, origin, t, capture, choose }) => {
    const reads = [];
    page.on("request", (req) => {
      if (new URL(req.url()).pathname === "/api/catalog/history") {
        const body = req.postDataJSON();
        assert(!Object.hasOwn(req.headers(), "referer"));
        assert(!Object.hasOwn(req.headers(), "cookie"));
        assert(!body.detail);
        assert(body.codes.length <= 200);
        assert(
          !/student|personal|gpa|grades|semesters|draft|planId/i.test(
            JSON.stringify(body),
          ),
        );
        reads.push(body.campus);
      }
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(origin + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await button(t("Balance semesters", "多学期排课")).click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill("INFOSYS-BS");
    await page.locator("#ref-program-918").click();
    const preview = button(t("Preview schedule", "生成排课预览"));
    await preview.waitFor();
    const history = page.getByRole("checkbox", {
      name: t("Use same-season history", "参考历年同季记录"),
      exact: true,
    });
    await history.waitFor();
    assert.equal(await history.isChecked(), false);
    await history.focus();
    await history.press("Space");
    await choose(t("Starting campus", "开始排课时的校区"), "MNS");
    await capture("settings");
    assert.equal(reads.length, 0);
    const mnsRequest = () =>
      page.waitForRequest(
        (req) =>
          new URL(req.url()).pathname === "/api/catalog/history" &&
          req.postDataJSON().campus === "MNS",
        { timeout: 60000 },
      );
    const firstRead = mnsRequest();
    await preview.click();
    await page.locator("[data-study-saved]").waitFor({ timeout: 60000 });
    await firstRead;
    assert(reads.includes("MNS"));
    const suggested = page
      .locator("[data-study-course]")
      .filter({ has: page.locator("[data-seasonal-choice]") })
      .first();
    await findStudyItem(page, suggested);
    const overview = page.locator("[data-study-overview]");
    await overview.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("credits");
    const navigator = page.getByRole("group", {
      name: t("Jump to a semester", "跳转到学期"),
    });
    const terms = navigator.getByRole("button");
    const semester = (index) =>
      page.locator("[data-term-index='" + index + "']");
    const focused = async (control) =>
      assert(await control.evaluate((el) => el === document.activeElement));
    await terms.nth(1).press("Enter");
    await page.locator('[data-term-index="1"]:focus').waitFor();
    await semester(1).waitFor({ timeout: 4000 });
    await focused(semester(1));
    await capture("term");
    const move = (action) =>
      page.locator('[data-term-jump="' + action + '"]:visible');
    assert(await move("previous").isDisabled());
    await move("next").press("Enter");
    await page.locator('[data-term-index="2"]:focus').waitFor();
    await focused(semester(2));
    await move("previous").press("Space");
    await page.locator('[data-term-index="0"]:focus').waitFor();
    await focused(semester(0));
    await terms.nth(1).press("Enter");
    await focused(semester(1));
    await move("load").press("Enter");
    await focused(terms.nth(1));
    const pages = await readStudyTerms(page, async (semester) => {
      assert.equal(
        await semester
          .locator("[data-study-course] [data-history-sources]")
          .count(),
        0,
      );
      assert.equal(
        await semester
          .locator('[data-study-course] a[href*="grades.llc"]')
          .count(),
        0,
      );
      return semester.getAttribute("id");
    });
    assert.equal(new Set(pages).size, await terms.count());
    assert(await move("next").isDisabled());
    await findStudyItem(page, suggested);
    assert(
      await suggested
        .locator("[data-course-title]")
        .evaluate(
          (el) =>
            el.clientWidth >
            el.closest("[data-study-course]").clientWidth * 0.75,
        ),
    );
    await suggested.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("preview");
    const details = suggested.locator("[data-course-evidence]");
    await details.focus();
    await details.press("Enter");
    const why = page.locator(
      "[data-condition-content] [data-seasonal-support]",
    );
    await why.waitFor();
    assert.match(await why.innerText(), /SP|SU|AU/);
    assert.match(await why.innerText(), /20\d\d/);
    assert.equal(
      await why.locator('a[href="https://classes.osu.edu/"]').count(),
      1,
    );
    const credits = why.locator("[data-history-sources]");
    assert(await credits.locator("a").count());
    assert(
      await credits
        .locator("a")
        .evaluateAll((links) =>
          links.every((el) => el.getBoundingClientRect().height >= 24),
        ),
    );
    await why.locator("[data-seasonal-timeline] ol li").first().waitFor();
    if ((await credits.innerText()).includes("Grades LLC")) {
      assert.match(await credits.innerText(), /The Ohio State University/);
      assert(
        (await credits
          .locator('a[href^="https://foia.grades.llc/schools/osu/requests/"]')
          .count()) > 0,
      );
    }
    await why.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("evidence");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("evidence-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.keyboard.press("Escape");
    await why.waitFor({ state: "hidden" });
    await studyTab(page, "checks");
    const timing = page
      .getByRole("button", { name: /Course timing|课程时机/ })
      .first();
    await timing.click();
    const risk = page
      .getByRole("dialog")
      .locator("[data-seasonal-support]")
      .first();
    await risk.waitFor();
    await risk.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await risk.locator("[data-seasonal-timeline] ol li").first().waitFor();
    await capture("risk");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("risk-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.keyboard.press("Escape");
    await risk.waitFor({ state: "hidden" });

    const maxLoad = page.getByRole("spinbutton", {
      name: /Credits per term, max|每学期学分上限/,
    });
    const before = reads.length;
    const adjustedRead = mnsRequest();
    await expandSettings(page);
    await maxLoad.fill("14");
    await maxLoad.blur();
    await page.waitForFunction(
      () =>
        Object.entries(localStorage).some(
          ([key, value]) =>
            key.startsWith("course-atlas:study-settings:v2:") &&
            /"limit":"?14"?[,}]/.test(value),
        ),
      null,
      { timeout: 60000 },
    );
    await adjustedRead;
    assert(
      reads.length > before,
      "Adjusted preview must refresh public evidence",
    );
    await findStudyItem(page, suggested);
    await maxLoad.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("adjusted");
    const count = reads.length;
    const reopenedRead = mnsRequest();
    await page.reload({ waitUntil: "domcontentloaded" });
    await Promise.all([
      reopenedRead,
      page
        .locator("[data-study-restored][data-study-reused]")
        .waitFor({ timeout: 60000 }),
    ]);
    await expandSettings(page);
    assert.equal(await history.isChecked(), true);
    assert.equal(await maxLoad.inputValue(), "14");
    assert(reads.length > count, "Reopening must fetch fresh evidence");
    await findStudyItem(page, suggested);
    await page
      .locator("[data-study-restored]")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("restored");
    await studyTab(page, "save");
    const ack = page.getByRole("checkbox", { name: /I reviewed|我已查看限制/ });
    assert.equal(await ack.isChecked(), false);
    await ack.check();
    await page
      .getByRole("button", { name: /Create plan with|新建方案并加入/ })
      .click();
    await page.waitForFunction(
      (key) => JSON.parse(localStorage.getItem(key))?.scenarios?.length === 1,
      PLAN_STORAGE_KEY,
      { timeout: 30000 },
    );
    const saved = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).scenarios[0],
      PLAN_STORAGE_KEY,
    );
    assert.doesNotMatch(
      JSON.stringify(saved),
      /foia\.grades\.llc|eari\.osu\.edu|"offeringHistory"|historyTitle|strongYears/,
    );
    // The copy has its own device scope. Reopening it must fetch fresh public
    // evidence and preserve the chosen cap without reusing approval to save.
    const resume = page.locator("[data-resume-study]");
    await resume.waitFor();
    const copyRead = mnsRequest();
    await resume.click();
    await Promise.all([
      copyRead,
      page.locator("[data-study-restored]").waitFor({ timeout: 60000 }),
    ]);
    await expandSettings(page);
    assert.equal(await history.isChecked(), true);
    assert.equal(await maxLoad.inputValue(), "14");
    // The saved copy can have no new suggestions or links to apply.
    if (await page.locator("[data-study-review]").count()) {
      await studyTab(page, "save");
      assert.equal(await ack.isChecked(), false);
    } else {
      assert.equal(await page.locator("[data-study-review]").count(), 0);
      assert.equal(await page.locator("[data-study-save-summary]").count(), 0);
      assert.equal(await ack.count(), 0);
      assert.equal(
        await page
          .locator('[data-study-tab="terms"]')
          .getAttribute("aria-selected"),
        "true",
      );
      await page.locator("[data-term-index]:visible").first().waitFor();
    }
    assert.equal(
      await page
        .getByRole("checkbox", {
          name: /I reviewed|我已查看限制/,
          checked: true,
        })
        .count(),
      0,
    );
    await capture("reopened-copy");
    // A valid destination on this same tab supersedes its active preview.
    const destination = new URL(page.url());
    destination.searchParams.set("planView", "board");
    await page.goto(destination.href, { waitUntil: "domcontentloaded" });
    await button(t("Balance semesters", "多学期排课")).waitFor();
    await page.reload({ waitUntil: "domcontentloaded" });
    await button(t("Balance semesters", "多学期排课")).waitFor();
    assert.deepEqual(
      await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).scenarios[0],
        PLAN_STORAGE_KEY,
      ),
      saved,
    );
    await capture("saved");
  },
);
