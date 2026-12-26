import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";

await runHistoryScreens(
  "plan-settings",
  async ({ page, origin, t, capture, choose }) => {
    await page.goto(origin + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page
      .getByRole("button", {
        name: t("Balance semesters", "多学期排课"),
        exact: true,
      })
      .click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill("INFOSYS-BS");
    await page.locator("#ref-program-918").click();
    const route = page.locator("[data-study-itinerary]");
    const routeTerms = () =>
      route
        .locator("[data-route-term]")
        .evaluateAll((nodes) =>
          nodes.map((n) => [n.dataset.routeTerm, n.dataset.routeCampus]),
        );
    const captureRoute = async (label) => {
      await route.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await capture(label);
    };
    await route.waitFor();
    await choose(t("Starting campus", "开始排课时的校区"), "MNS");
    await choose(t("Target graduation", "预计毕业"), "1288");
    await choose(t("Move to Columbus", "从何时转到主校"), "1282");
    const terms = [
      ["1272", "MNS"],
      ["1278", "MNS"],
      ["1282", "COL"],
      ["1288", "COL"],
    ];
    assert.deepEqual(await routeTerms(), terms);
    await captureRoute("move");
    const summer = page.getByRole("checkbox", {
      name: t("Include summers", "包含暑期"),
      exact: true,
    });
    await summer.focus();
    await summer.press("Space");
    assert.deepEqual(await routeTerms(), [
      terms[0],
      ["1274", "MNS"],
      terms[1],
      terms[2],
      ["1284", "COL"],
      terms[3],
    ]);
    await page.emulateMedia({ colorScheme: "dark" });
    await captureRoute("summer");
    await choose(t("Target graduation", "预计毕业"), "1278");
    assert.deepEqual(await routeTerms(), [terms[0], ["1274", "MNS"], terms[1]]);
    await choose(t("Target graduation", "预计毕业"), "1308");
    const extended = await routeTerms();
    assert.equal(extended.length, 12);
    assert(extended.every(([, campus]) => campus === "MNS"));
    await captureRoute("full");
    const marks = await route
      .locator("[data-route-term] > span:first-child > span")
      .evaluateAll((els) =>
        els.map((el) => {
          const { top, left, right } = el.getBoundingClientRect();
          return { top, left, right };
        }),
      );
    assert.equal(marks.length, extended.length);
    for (const [i, mark] of marks.entries()) {
      assert.equal(mark.top, marks[0].top);
      if (i) assert(mark.left >= marks[i - 1].right);
    }
    await page
      .locator("summary")
      .filter({
        hasText: /Workload and interests|偏科、学习负担/,
      })
      .click();
    const browse = page.locator('[data-study-browse="interests"]');
    await browse.focus();
    await browse.press("Enter");
    const filter = page.locator("[data-study-subject-filter]");
    await filter.fill(t("psychology", "心理"));
    await filter.press("ArrowDown");
    await page.locator('[data-study-subject="PSYCH"]').press("Space");
    await capture("subjects");
    await page.keyboard.press("Escape");
    await page.locator('[data-study-chip="PSYCH"]').waitFor();
  },
);
