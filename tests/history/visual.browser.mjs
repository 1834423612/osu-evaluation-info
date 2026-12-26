import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";

await runHistoryScreens(
  "calendar",
  async ({ page, origin, t, width, capture, choose }) => {
    await page.goto(
      origin + "/?term=1272&campus=col&filters=1&q=ACCTMIS+2200",
      { waitUntil: "domcontentloaded" },
    );
    const card = page
      .locator('.course-card[data-analytics-value="ACCTMIS 2200"]')
      .first();
    await card.locator("[data-history-latest]").waitFor();
    assert.equal(await card.locator("[data-history-sources]").count(), 0);
    await card.locator("[data-history-open]").click();
    const pane = page.locator("[data-offering-history]");
    await pane.locator("[data-observed-term]").waitFor();
    const map = pane.locator("[data-history-map]");
    assert.equal(
      await map.count(),
      1,
      "An accessible season and year view is required",
    );
    const term = (key) => pane.locator('[data-history-cell="' + key + '"]');
    const summer = term("1264");
    assert.match(await summer.getAttribute("aria-label"), /SU2026/);
    await summer.focus();
    await summer.press("ArrowLeft");
    assert.equal(
      await term("1254").evaluate((el) => el === document.activeElement),
      true,
    );
    await page.keyboard.press("Enter");
    await pane.locator('[data-observed-term="1254"]').waitFor();
    assert.equal(await term("1254").getAttribute("aria-pressed"), "true");
    await summer.click();
    await pane.locator('[data-observed-term="1264"]').waitFor();
    const count = (key) => pane.locator('[data-history-count="' + key + '"]');
    const reported = await count("reported").boundingBox();
    const eari = await count("eari").boundingBox();
    assert(
      Math.abs(reported.y - eari.y) <= 3 && Math.abs(reported.x - eari.x) > 90,
      "Grade and enrollment need distinct columns",
    );
    const center = async (el) =>
      el.evaluate((n) => n.scrollIntoView({ block: "center" }));
    const backgrounds = new Set();
    const selectedFills = new Set();
    for (const mode of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: mode });
      await page.waitForFunction(
        (scheme) =>
          matchMedia("(prefers-color-scheme: " + scheme + ")").matches,
        mode,
      );
      assert.equal(await summer.getAttribute("aria-pressed"), "true");
      await center(map);
      await capture("calendar-" + mode);
      const background = await map.evaluate(
        (n) => getComputedStyle(n).backgroundColor,
      );
      const fill = await summer.evaluate(
        (n) => getComputedStyle(n).backgroundColor,
      );
      backgrounds.add(background);
      selectedFills.add(fill);
      console.log(t("en", "zh"), width, mode, { background, fill });
      await center(count("letters"));
      const credits = pane.locator("[data-history-sources]");
      await credits.waitFor();
      assert(
        await credits.evaluate((el) =>
          [...el.querySelectorAll("a")].every(
            (link) =>
              getComputedStyle(link).color === getComputedStyle(el).color,
          ),
        ),
        "Source links should use the same neutral tone as attribution",
      );
      await capture("comparison-" + mode);
      await center(pane.locator('[data-history-mark="B-"]'));
      await capture("distribution-" + mode);
    }
    assert.equal(
      backgrounds.size,
      2,
      "The chart must respond to system color scheme",
    );
    assert.equal(
      selectedFills.size,
      2,
      "The selected semester must adapt to both palettes",
    );
    await page.emulateMedia({ colorScheme: "light" });
    const earlier = pane.getByRole("button", {
      name: t("Earlier years", "更早年份"),
      exact: true,
    });
    await earlier.click();
    assert.equal(await term("1264").count(), 0);
    await pane
      .getByRole("button", { name: t("Later years", "更近年份"), exact: true })
      .click();
    await term("1264").waitFor();
    await choose(t("History campus", "历史校区"), "MNS");
    await pane.locator('[data-observed-term="1268"]').waitFor();
    assert.equal(await map.locator("[data-history-cell]").count(), 6);
    assert.equal(await map.locator("[data-history-gap]").count(), 9);
    assert.equal(await map.locator('a[href*="grades.llc"]').count(), 0);
    await center(map);
    await capture("sparse");
    if (width < 500) {
      await page.setViewportSize({ width: 320, height: 740 });
      await center(map);
      await capture("narrow");
      const target = await term("1268").boundingBox();
      assert(target.width >= 32 && target.height >= 32);
      assert.equal(
        await map.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        true,
      );
    }
  },
);
