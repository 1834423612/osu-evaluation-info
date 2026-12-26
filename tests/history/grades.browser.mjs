import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";

await runHistoryScreens(
  "grade-summary",
  async ({ page, origin, t, capture, width }) => {
    const requests = [];
    page.on("request", (req) => {
      if (new URL(req.url()).pathname === "/api/catalog/history")
        requests.push(req.postDataJSON());
    });
    const visit = async (term) => {
      await page.goto(
        origin + "/?term=" + term + "&campus=col&filters=1&q=MATH+1151",
        { waitUntil: "domcontentloaded", timeout: 60000 },
      );
      const card = page
        .locator('.course-card[data-analytics-value="MATH 1151"]')
        .first();
      await card.locator("[data-history-latest]").waitFor();
      const summary = card.locator('[data-grade-summary="MATH 1151"]');
      assert.equal(await summary.count(), 1);
      return summary;
    };
    const trigger = await visit("1272");
    await trigger.scrollIntoViewIfNeeded();
    assert.match(await trigger.innerText(), /SU2026/);
    assert.match(await trigger.innerText(), /71/);
    assert.match(await trigger.innerText(), /D\/E\s*23%/);
    assert.match(await trigger.getAttribute("aria-label"), /D\/E.*23%/);
    assert.ok(
      await trigger.locator('[data-grade-signal="low"] svg').isVisible(),
    );
    const colors = await trigger
      .locator("[data-grade-strip] > span")
      .evaluateAll((spans) =>
        spans.map((s) => getComputedStyle(s).backgroundColor),
      );
    assert.equal(new Set(colors).size, 5);
    assert.equal(
      requests.filter(
        (q) => q.latestBefore === "1272" && q.codes.includes("MATH 1151"),
      ).length,
      1,
      "card and history must share one request",
    );
    const url = page.url();
    await capture("card");
    await trigger.focus();
    if (width < 600) await trigger.tap();
    else await trigger.press("Enter");
    const content = page.locator('[data-grade-release="1264"]');
    await content.waitFor();
    assert.match(await content.innerText(), /W[^\d]+12/);
    assert.match(await content.innerText(), /12\s*\/\s*52/);
    assert.match(await content.innerText(), /15%/);
    assert.deepEqual(
      await content
        .locator("[data-grade-band] dd[aria-hidden] > div")
        .evaluateAll((bars) =>
          bars.map((s) => getComputedStyle(s).backgroundColor),
        ),
      colors,
    );
    const citation = content.locator('a[href*="grades.llc"]');
    assert.equal(await citation.getAttribute("target"), "_blank");
    assert.match(await citation.getAttribute("rel"), /noreferrer/);
    assert.equal(await content.locator("[data-grade-band]").count(), 7);
    const a = content.locator('[data-grade-band="A"]');
    const letters = await content
      .locator("[data-grade-band]")
      .evaluateAll((rows) =>
        rows
          .slice(0, 5)
          .reduce(
            (sum, row) =>
              sum + Number(row.getAttribute("data-grade-count") ?? 0),
            0,
          ),
      );
    assert.equal(letters, 52);
    assert.match(await a.innerText(), /23\.1%/);
    assert.doesNotMatch(
      await content.locator('[data-grade-band="W"]').innerText(),
      /%/,
    );
    assert.ok(
      await content.locator('[data-grade-band="other"] summary').isVisible(),
    );
    await content.locator('[data-grade-band="other"] summary').click();
    await content.locator("[data-grade-glossary]").waitFor();
    assert.match(
      await content.locator("[data-grade-glossary]").innerText(),
      /EN|I|S|No Grade/,
    );
    assert.ok(await content.locator('a[href*="transcript-key"]').isVisible());
    await capture("glossary");
    await content.locator('[data-grade-band="other"] summary').click();
    assert.equal(page.url(), url);
    assert.ok(!requests.some((q) => q.detail));
    await capture("release");
    const close = async (panel = content) => {
      if (width < 600)
        await page
          .getByRole("button", { name: t("Close", "关闭"), exact: true })
          .last()
          .tap();
      else await page.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
    };
    await close();
    if (width >= 600)
      await page.waitForFunction(() =>
        document.activeElement?.matches("[data-grade-summary]"),
      );
    await page.locator(".course-card [data-history-open]").first().click();
    await page.locator("[data-offering-history]").waitFor();
    const nested = page.locator(
      '.course-detail-header [data-grade-summary="MATH 1151"]',
    );
    await nested.click();
    await content.waitFor();
    await close();
    assert.equal(await page.locator("[data-offering-history]").count(), 1);
    const older = await visit("1262");
    await older.click();
    const previous = page.locator('[data-grade-release="1258"]');
    await previous.waitFor();
    assert.match(
      await previous.innerText(),
      /W[^\d]*(Not included|不含|未提供)/i,
    );
    assert.doesNotMatch(await previous.innerText(), /W\s+0/);
    await capture("older-scope");
    await close(previous);
    const compare = async (code, campus, kind) => {
      await page.goto(
        origin +
          "/?term=1272&campus=" +
          campus +
          "&filters=1&q=" +
          encodeURIComponent(code),
        { waitUntil: "domcontentloaded" },
      );
      const button = page
        .locator('.course-card [data-grade-summary="' + code + '"]')
        .first();
      await button.waitFor();
      await button.scrollIntoViewIfNeeded();
      const cue = button.locator("[data-grade-signal]");
      assert.equal(await cue.getAttribute("data-grade-signal"), kind);
      await capture(kind);
      return cue;
    };
    assert.match(
      await (await compare("ECON 2002.01", "col", "high")).innerText(),
      /79%/,
    );
    assert.doesNotMatch(
      await (await compare("MATH 1151", "mns", "small")).innerText(),
      /%/,
    );
  },
);
