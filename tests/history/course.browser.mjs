import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";
import { verifyMethodology } from "./methodology.browser.mjs";

const grades = "https://foia.grades.llc/schools/osu/requests/";
const eari =
  "https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=ACCTMIS&YrQtr=20263&strm=1264";
await runHistoryScreens(
  "course",
  async ({ page, context, origin, t, capture, choose, width }) => {
    const requests = [];
    page.on("request", (req) => {
      if (new URL(req.url()).pathname === "/api/catalog/history")
        requests.push(req.postDataJSON());
    });
    await page.goto(origin + "/?term=1272&campus=col", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const search = page.locator('input[name="q"]').first();
    // The unfiltered page also includes this course. Wait for preference
    // hydration and for the exact-code search to replace that initial list.
    await page.waitForURL((url) => url.searchParams.get("filters") === "1");
    await page.locator("[data-history-latest]").first().waitFor();
    await search.fill("ACCTMIS 2200");
    await search.press("Enter");
    await page.waitForURL(
      (url) => url.searchParams.get("q") === "ACCTMIS 2200",
    );
    await page.waitForFunction(
      () => document.querySelectorAll(".course-card").length === 1,
    );
    const card = page
      .locator('.course-card[data-analytics-value="ACCTMIS 2200"]')
      .first();
    await card.waitFor();
    const trigger = card.locator("[data-history-open]");
    await trigger.waitFor();
    await card.locator("[data-history-latest]").waitFor();
    const queryBefore = new URL(page.url()).searchParams;
    assert(
      requests.some(
        (body) =>
          !body.detail && body.codes.length > 1 && body.latestBefore === "1272",
      ),
      "Initial results must share a summary batch",
    );
    assert(
      requests.some(
        (body) =>
          !body.detail &&
          body.codes.length === 1 &&
          body.latestBefore === "1272" &&
          body.codes.includes("ACCTMIS 2200"),
      ),
    );
    assert(
      !requests.some((body) => body.detail),
      "No grade distributions before expansion",
    );
    await trigger.focus();
    await capture("summary");
    await trigger.press("Enter");
    const dialog = page
      .getByRole("dialog")
      .filter({ has: page.locator("[data-offering-history]") });
    const detail = dialog.locator("[data-offering-history]");
    await detail.waitFor();
    const field = t("Observed term", "观测学期"),
      campus = t("History campus", "历史校区"),
      year = t("Year", "年份");
    const row = (term) => detail.locator('[data-observed-term="' + term + '"]');
    const marker = async (term, key, value) =>
      assert.equal(
        await row(term)
          .locator('[data-history-count="' + key + '"]')
          .innerText(),
        String(value),
      );
    const linked = async (term, url) => {
      const item = row(term).locator('a[href="' + url + '"]');
      await item.waitFor();
      assert.equal(await item.count(), 1);
      assert.equal(await item.getAttribute("target"), "_blank");
      assert.match(await item.getAttribute("rel"), /noreferrer/);
      return item;
    };
    const noGrades = async (term) => {
      await row(term).waitFor();
      assert.doesNotMatch(await row(term).innerText(), /Grades LLC/);
      assert.equal(await row(term).locator('a[href*="grades.llc"]').count(), 0);
      assert.equal(await row(term).locator("[data-history-mark]").count(), 0);
    };
    const pick = async (term) => {
      await choose(field, term);
      await row(term).waitFor();
    };
    await pick("1268");
    await noGrades("1268");
    await linked("1268", "https://eari.osu.edu/course_enrollment.aspx");
    await detail.locator('[data-season="SU"]').click();
    await row("1264").waitFor();
    await marker("1264", "eari", 59);
    await marker("1264", "reported", 59);
    await marker("1264", "letters", 52);
    await marker("1264", "gradeSections", 1);
    await marker("1264", "eariSections", 2);
    assert.equal(await row("1264").locator("[data-history-mark]").count(), 21);
    assert.match(
      await row("1264").locator('[data-history-mark="A"]').innerText(),
      /12\s+23\.1%/,
    );
    assert.doesNotMatch(
      await row("1264").locator('[data-history-mark="W"]').innerText(),
      /%/,
    );
    await linked("1264", grades + "43eeb95c");
    await linked("1264", eari);
    await capture("summer-2026");
    await row("1264")
      .locator('[data-history-mark="C"]')
      .evaluate((n) => n.scrollIntoView({ block: "center" }));
    await capture("marks");
    await choose(year, "2025");
    await row("1254").waitFor();
    await marker("1254", "eari", 39);
    await marker("1254", "reported", 33);
    await linked("1254", eari);
    const source = await linked("1254", grades + "b857eb39");
    assert.match(await row("1254").innerText(), /The Ohio State University/);
    await source.focus();
    await capture("summer-2025");
    const popup = context.waitForEvent("page");
    await source.press("Enter");
    const external = await popup;
    await external.waitForLoadState("domcontentloaded");
    assert.equal(external.url(), grades + "b857eb39");
    await external.close();
    await choose(campus, "MNS");
    await detail.locator('[data-season="AU"]').click();
    await noGrades("1268");
    await linked(
      "1268",
      "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20264.html",
    );
    assert.equal(
      await row("1268").getAttribute("data-evidence"),
      "schedule_only",
    );
    assert.match(
      await detail.locator("[data-history-count-terms]").innerText(),
      /\b8\b/,
    );
    await capture("mansfield");
    for (const [term, hasGrades] of [
      ["1198", true],
      ["1208", true],
      ["1218", true],
      ["1228", false],
      ["1238", true],
      ["1248", true],
      ["1258", false],
    ]) {
      await pick(term);
      if (hasGrades) {
        const link = await linked(term, grades + "c995479e");
        assert.match(await link.innerText(), /SU2019–AU2024/);
        assert.match(await link.innerText(), /SP2022–AU2024/);
      } else await noGrades(term);
    }
    await choose(campus, "WST");
    await detail.locator("[data-history-empty]").waitFor();
    await capture("no-data");

    // Hold the Marion read, including strict-mode remounts, until the loader is visible.
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const fail = async (route) => {
      if (route.request().postDataJSON().campus !== "MRN")
        return route.fallback();
      await gate;
      await route.fulfill({ status: 503, json: { error: "unavailable" } });
    };
    await page.route("**/api/catalog/history", fail);
    await choose(campus, "MRN");
    try {
      await detail.locator('[data-history-loading][role="status"]').waitFor();
      await capture("loading");
    } finally {
      release();
    }
    await detail.locator('[role="alert"]').waitFor();
    await page.unroute("**/api/catalog/history", fail);
    await capture("failure");
    await detail
      .getByRole("button", { name: t("Retry", "重试"), exact: true })
      .click();
    await detail.locator("[data-observed-term]").waitFor();
    assert.equal(await detail.locator('[role="alert"]').count(), 0);
    if (width < 600) {
      await page.setViewportSize({ width: 320, height: 740 });
      await capture("narrow");
      await page.setViewportSize({ width: 740, height: 360 });
      await capture("landscape");
      await page.setViewportSize({ width, height: 844 });
    }
    await dialog
      .getByRole("tab", { name: t("Class sections", "开课班次"), exact: true })
      .click();
    await page
      .locator('[data-tab-value="sections"][aria-selected="true"]')
      .waitFor();
    await page.keyboard.press("Escape");
    await page
      .locator(".course-detail-panel,.course-detail-drawer")
      .waitFor({ state: "hidden" });
    try {
      await card.locator("[data-history-open]:focus").waitFor();
    } catch (error) {
      console.error(
        "Focus after Escape",
        await page.evaluate(() => ({
          marker: history.state?.historyReturnTo,
          focused: document.activeElement.tagName,
          activeControl: document.activeElement.getAttribute("aria-label"),
          mounted: !!document.querySelector("[data-history-open]"),
          drawer: !!document.querySelector(
            ".course-detail-drawer,.course-detail-panel",
          ),
        })),
      );
      throw error;
    }
    assert.equal(new URL(page.url()).searchParams.get("q"), "ACCTMIS 2200");
    for (const field of ["campus", "term", "filters"])
      assert.equal(
        new URL(page.url()).searchParams.get(field),
        queryBefore.get(field),
      );
    await verifyMethodology(page, origin, t);
    await capture("methodology");
  },
);
