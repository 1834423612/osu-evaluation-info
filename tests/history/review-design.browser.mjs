import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";
import { studyTab } from "../planning/study-pages.mjs";

await runHistoryScreens(
  "review",
  async ({ page, origin, width, t, capture, choose }) => {
    const button = (name) => page.getByRole("button", { name, exact: true });
    const checkLayout = async (locator, name) => {
      assert(
        await locator.evaluate((el) =>
          [el, ...el.querySelectorAll("button,summary")].every(
            (element) => element.scrollWidth <= element.clientWidth + 1,
          ),
        ),
        name,
      );
      await capture(name);
    };
    const show = async (locator, name) => {
      await locator.evaluate((el) =>
        el.scrollIntoView({ block: "start", behavior: "instant" }),
      );
      await checkLayout(locator, name);
    };
    const navigate = async (name, panel, screenshot) => {
      const entry = page
        .getByRole("tablist", {
          name: t("Schedule views", "排课结果视图"),
          exact: true,
        })
        .getByRole("tab", { name, exact: true });
      const target = await entry.getAttribute("aria-controls");
      assert(target, "Preview navigation must identify its destination");
      await entry.press("Enter");
      await panel.waitFor();
      // In a tablist, arrow-key focus stays on the active tab. The associated
      // panel and its first heading should be visible without manual scroll.
      assert(
        await panel.evaluate((el, id) => {
          const destination = document.getElementById(id);
          const trigger = document.activeElement;
          return (
            trigger?.getAttribute("aria-controls") === id &&
            trigger.getAttribute("aria-selected") === "true" &&
            destination?.getAttribute("aria-labelledby") === trigger.id &&
            destination?.contains(el)
          );
        }, target),
        screenshot + " must retain focus on its linked tab",
      );
      const heading = panel.getByRole("heading").first();
      assert(
        await heading.evaluate((el) => {
          const { left, top, width, bottom } = el.getBoundingClientRect();
          return (
            top >= 0 &&
            bottom <= window.innerHeight &&
            [top + 1, bottom - 1].every((y) =>
              el.contains(document.elementFromPoint(left + width / 2, y)),
            )
          );
        }),
        screenshot + " heading must clear the sticky toolbar",
      );
      await checkLayout(panel, screenshot);
    };
    await page.goto(origin + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await button(t("Balance semesters", "多学期排课")).click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill("INFOSYS-BS");
    await page.locator("#ref-program-918").click();
    await page
      .getByRole("checkbox", {
        name: t("Use same-season history", "参考历年同季记录"),
        exact: true,
      })
      .check();
    await choose(t("Starting campus", "开始排课时的校区"), "MNS");
    await button(t("Preview schedule", "生成排课预览")).click();
    await studyTab(page, "checks");
    const panel = page.locator("[data-study-assessment]");
    await panel
      .locator('[data-risk-state="ready"]')
      .waitFor({ timeout: 60000 });
    await show(panel, "summary");
    const toggle = panel.locator("[data-review-toggle]");
    const first = panel.locator("[data-review-timing]");
    const [summary, risk] = await Promise.all([
      toggle.boundingBox(),
      first.boundingBox(),
    ]);
    assert(
      width < 600
        ? risk.y >= summary.y + summary.height
        : risk.x >= summary.x + summary.width,
      "Risk actions must stack below the summary on phones and sit alongside it on desktop.",
    );
    const code = await first.locator("strong").innerText();
    assert(
      await first
        .locator(":scope > span:last-child")
        .evaluate(
          (el) =>
            el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1,
        ),
      "The compare action stays on one line",
    );
    await first.press("Enter");
    const sheet = page.getByRole("dialog");
    const action = sheet
      .locator("[data-study-defer]")
      .filter({ hasText: code });
    await action.waitFor();
    await page.waitForFunction(() =>
      document.activeElement?.hasAttribute("data-study-defer"),
    );
    assert(
      await action.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return (
          el === document.activeElement &&
          el.contains(
            document.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2,
            ),
          )
        );
      }),
      "The timing action must receive focus and remain visible",
    );
    await show(action.locator("xpath=ancestor::li[1]"), "timing");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    await page.waitForFunction(() =>
      document.activeElement?.hasAttribute("data-review-timing"),
    );
    await toggle.press("Enter");
    const center = panel.locator("[data-review-center]");
    await center.waitFor();
    const critical = center.locator("[data-review-critical]");
    await critical.press("Space");
    assert.equal(await critical.getAttribute("aria-pressed"), "true");
    await critical.press("Space");
    assert.equal(await critical.getAttribute("aria-pressed"), "false");
    await show(center, "issues");
    const filter = center.locator("[data-review-filter]");
    const terms = await center
      .locator("[data-review-risk-term]")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.reviewRiskTerm));
    assert(terms.length);
    await filter.selectOption(terms[0]);
    assert.equal(
      await center
        .locator("[data-review-risk-term]")
        .evaluateAll(
          (nodes, term) =>
            nodes.length > 0 &&
            nodes.every((n) => n.dataset.reviewRiskTerm === term),
          await filter.inputValue(),
        ),
      true,
    );
    await filter.selectOption("");
    assert.equal(
      await center.locator("[data-review-risk-term]").count(),
      terms.length,
    );
    const jump = center.locator("[data-review-course]").first();
    await jump.press("Enter");
    await page.waitForFunction(
      (code) =>
        document.activeElement?.getAttribute("data-study-course") === code,
      await jump.getAttribute("data-review-course"),
    );
    await page.keyboard.press("Escape");
    await panel.locator("[data-review-course]:focus").waitFor();
    assert(await jump.evaluate((el) => document.activeElement === el));
    await toggle.press("Space");
    const advisor = page.locator("[data-study-explanation]");
    await advisor.locator("summary").first().press("Enter");
    await advisor.locator("[data-advisor-copy]").waitFor();
    await show(advisor, "questions");
    await advisor.locator("summary").first().press("Enter");
    await show(page.locator("[data-entry-guidance]"), "entry");
    const campus = page.getByRole("region", {
      name: t("Campus review", "校区可行性检查"),
      exact: true,
    });
    await navigate(t("Campus", "校区"), campus, "campus");
    const degree = page.locator("[data-degree-checklist]");
    const degreeName = t("Degree", "毕业要求");
    await navigate(degreeName, degree, "degree");
    const completed = degree.getByRole("progressbar");
    assert.equal(
      Number(await completed.getAttribute("aria-valuenow")),
      await degree.locator('[data-degree-state="done"]').count(),
    );
    assert.equal(
      Number(await completed.getAttribute("aria-valuemax")),
      await degree.locator("[data-degree-state]").count(),
    );
    const group = degree.locator("[data-degree-group]").first();
    const wasOpen = await group.evaluate((el) => el.open);
    await group.locator("summary").press("Enter");
    assert.equal(await group.evaluate((el) => el.open), !wasOpen);
    await group.locator("summary").press("Enter");
    await page.emulateMedia({ colorScheme: "dark" });
    await studyTab(page, "checks");
    await show(panel, "summary-dark");
    if (width < 600) {
      await page.setViewportSize({ width: 320, height: 700 });
      await show(panel, "summary-narrow");
      await navigate(degreeName, degree, "degree-narrow");
    }
  },
);
