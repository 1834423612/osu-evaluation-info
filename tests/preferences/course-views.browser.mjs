import assert from "node:assert/strict";
import { runHistoryScreens } from "../history/session.browser.mjs";

await runHistoryScreens(
  "course-views",
  async ({ page, origin, t, width, capture }) => {
    const visit = async (href) =>
      page.goto(href, { waitUntil: "domcontentloaded", timeout: 60000 });
    const read = (key) => new URL(page.url()).searchParams.get(key);
    const catalog = origin + "/?q=MATH+1151&campus=col&term=1272&filters=1";
    const open = page
      .locator(
        '.course-card[data-analytics-value="MATH 1151"] button[data-analytics-action="course_open"]',
      )
      .first();
    const filters = page.getByRole("button", {
      name: t(/Section preferences/i, /筛选班次/),
    });
    const filtersOpen = page
      .locator('.dw-sections button[aria-expanded="true"][aria-controls]')
      .first();
    const rmp = page.getByRole("tab", {
      name: t("RMP student reviews", "RMP 学生评论"),
    });
    const activate = async (element) => {
      if (width < 600) await element.tap();
      else await element.press("Enter");
    };
    const requests = [];
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (url.pathname === "/api/catalog/search")
        requests.push(url.searchParams);
    });
    await visit(catalog);
    await activate(open);
    await filters.waitFor();
    assert.equal(await filters.getAttribute("aria-expanded"), "false");
    const historyBefore = await page.evaluate(() => [
      history.length,
      history.state.courseDetailDepth,
    ]);
    const count = requests.length;
    await activate(filters);
    await filtersOpen.waitFor();
    assert.equal(await filters.getAttribute("aria-expanded"), "true");
    assert.equal(read("sectionFilters"), "open");
    assert.equal(read("term"), "1272");
    assert.deepEqual(
      await page.evaluate(() => [
        history.length,
        history.state.courseDetailDepth,
      ]),
      historyBefore,
    );
    await capture("expanded");
    assert.equal(
      requests.length,
      count,
      "view changes must not resubmit searches",
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await filtersOpen.waitFor();
    assert.equal(await filters.getAttribute("aria-expanded"), "true");
    assert.ok(requests.every((params) => !params.has("sectionFilters")));
    await page
      .getByRole("tab", { name: t(/Evaluations/i, /教学评价/) })
      .first()
      .click();
    await activate(rmp);
    await page.waitForURL(
      (url) => url.searchParams.get("ratingSource") === "rmp",
    );
    assert.equal(read("sectionFilters"), null);
    await visit(catalog);
    await activate(open);
    await rmp.waitFor();
    assert.equal(read("detailTab"), "ratings");
    assert.equal(read("ratingSource"), "rmp");
    assert.equal(await rmp.getAttribute("aria-selected"), "true");
    await page
      .getByRole("tab", { name: t(/Sections/i, /开课班次/) })
      .first()
      .click();
    await filtersOpen.waitFor();
    assert.equal(await filters.getAttribute("aria-expanded"), "true");
    const explicit = new URL(page.url());
    explicit.searchParams.set("sectionFilters", "closed");
    await visit(explicit.href);
    await filters.waitFor();
    assert.equal(await filters.getAttribute("aria-expanded"), "false");
    await visit(catalog);
    await activate(open);
    await filtersOpen.waitFor();
    assert.equal(await filters.getAttribute("aria-expanded"), "true");
    await visit(origin + "/lists");
    const list = page.getByRole("button", {
      name: t("List view", "列表视图"),
      exact: true,
    });
    const covers = page.getByRole("button", {
      name: t("Cover view", "封面视图"),
      exact: true,
    });
    await activate(list);
    await covers.waitFor();
    assert.equal(read("listLayout"), "rows");
    await visit(origin + "/lists");
    await covers.waitFor();
    await capture("lists");
    const views = await page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith("course-atlas:view:"))
        .map((key) => [key, localStorage.getItem(key)]),
    );
    assert.deepEqual(Object.fromEntries(views), {
      "course-atlas:view:sectionFilters:v1": "open",
      "course-atlas:view:ratingSource:v1": "rmp",
      "course-atlas:view:detailTab:v1": "sections",
      "course-atlas:view:listLayout:v1": "rows",
    });
  },
);
