import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { isolate } from "../ui-review/fixtures.mjs";
const origin = localOrigin(process.argv[2]);
const output = process.env.SSLE_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const days = [
  ["Full Term", "opens", "2026-11-28", "04:00"],
  ["7-week Session 2", "opens", "2026-12-03", "04:00"],
  ["Full Term", "closes", "2026-12-10", "23:59"],
  ["7-week Session 2", "closes", "2026-12-10", "23:59"],
  ["", "reports", "2026-12-22", null],
].map(([session, action, date, time]) => ({
  id: session + action,
  date,
  end: date,
  title: "SSLE " + action,
  noClasses: false,
  kind: "deadline",
  categories: ["SSLE"],
  ssle: {
    term: "Autumn 2026",
    session,
    action,
    time,
    timeZoneLabel: time ? "EST" : null,
    sourceUrl:
      "https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/ssle-dates-autumn/",
  },
}));
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const locale of ["en", "zh"]) {
    const ctx = await browser.newContext({
      reducedMotion: "reduce",
      serviceWorkers: "block",
      hasTouch: true,
    });
    await isolate(ctx, origin, "guest", locale, new Set());
    let au26Release = { expectedDate: "2026-12-22" };
    await ctx.route("**/api/calendar/academic?scope=ssle", (r) =>
      r.fulfill({
        json: { days: au26Release.firstDetectedAt ? [] : days, au26Release },
      }),
    );
    const page = await ctx.newPage();
    page.setDefaultTimeout(9000);
    await page.clock.install({ time: new Date("2026-11-30T14:00:00Z") });
    await page.goto(origin + "/timetable");
    await page.locator("[data-ssle-global-banner]").waitFor();
    for (const [date, phase] of [
      ["11-30", "open"],
      ["12-10", "closing"],
      ["12-22", "release-day"],
      ["12-23", "delayed"],
      ["12-24", "syncing"],
      ["12-25", "updated"],
    ]) {
      if (phase === "syncing")
        au26Release.firstDetectedAt = "2026-12-24T14:00:00Z";
      if (phase === "updated") {
        if (locale === "zh")
          await page.emulateMedia({ reducedMotion: "no-preference" });
        au26Release = {
          ...au26Release,
          syncedAt: "2026-12-25T14:00:00Z",
          rowCount: 15,
          courseCount: 9,
        };
      }
      await page.clock.setSystemTime(new Date("2026-" + date + "T15:00:00Z"));
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      const banner = page.locator(
        '[data-ssle-global-banner][data-phase="' + phase + '"]',
      );
      await banner.waitFor();
      const confetti = banner.locator("[data-ssle-confetti] i");
      if (phase === "updated" && locale === "zh")
        await confetti.first().waitFor({ state: "attached" });
      else assert.equal(await confetti.count(), 0);
      if (phase === "delayed") {
        assert.match(
          await banner.innerText(),
          locale === "zh"
            ? /学生端评价数据尚未更新/
            : /Student results are still pending/,
        );
      }
      if (phase === "updated")
        assert.equal(
          await banner.locator("a").getAttribute("href"),
          "/?term=1268",
        );
      for (const width of [320, 390, 768, 1340]) {
        await page.setViewportSize({ width, height: 844 });
        // Let responsive layout and font selection settle after crossing breakpoints.
        await page.evaluate(async () => {
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          await document.fonts.ready;
        });
        const metrics = await banner.evaluate((el) => {
          const action = el.querySelector("a");
          const title = el.querySelector("p");
          const close = el.querySelector("button");
          return {
            width: el.scrollWidth,
            height: el.offsetHeight,
            action: action.offsetHeight,
            close: close.offsetWidth,
            title: parseFloat(getComputedStyle(title).fontSize),
            line: parseFloat(
              getComputedStyle(title.nextElementSibling).fontSize,
            ),
          };
        });
        console.log(locale, phase, width, metrics.height);
        assert.ok(
          metrics.width <= width &&
            metrics.title >= 14 &&
            metrics.line >= 13 &&
            metrics.action >= 34 &&
            metrics.close >= 34,
          JSON.stringify(metrics),
        );
        if (output)
          await banner.screenshot({
            path:
              output + "/banner-" + locale + "-" + width + "-" + phase + ".png",
          });
        if (phase === "release-day") {
          assert.ok(metrics.height <= 88);
          assert.equal(
            await banner.locator("[data-ssle-countdown]").count(),
            0,
          );
          assert.match(await banner.innerText(), /12\/22/);
        }
      }
      if (phase === "delayed") {
        await banner.getByRole("button").press("Enter");
        await banner.waitFor({ state: "hidden" });
      }
    }
    const banner = page.locator("[data-ssle-global-banner]");
    await page.reload();
    await banner.waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.equal(await banner.locator("[data-ssle-confetti] i").count(), 0);
    if (locale === "zh") {
      const second = await ctx.newPage();
      await second.emulateMedia({ reducedMotion: "no-preference" });
      await second.clock.install({ time: new Date("2026-12-25T15:00:00Z") });
      await page.evaluate(() => localStorage.removeItem("ssle:celebrated"));
      await ctx.addInitScript(() => {
        const request = navigator.locks.request.bind(navigator.locks);
        navigator.locks.request = (name, ...args) => {
          if (name === "ssle:celebrated") window.requestedCelebration = true;
          return request(name, ...args);
        };
        const animate = Element.prototype.animate;
        window.celebrations = 0;
        Element.prototype.animate = function (...args) {
          if (this.closest("[data-ssle-confetti]")) window.celebrations++;
          return animate.apply(this, args);
        };
      });
      await Promise.all([page.reload(), second.goto(origin + "/timetable")]);
      const counts = await Promise.all(
        [page, second].map(async (tab) => {
          await tab
            .locator('[data-phase="updated"] [data-ssle-confetti]')
            .waitFor({ state: "attached" });
          await tab.waitForFunction(() => window.requestedCelebration);
          return tab.evaluate(() =>
            navigator.locks.request(
              "ssle:celebrated",
              () => window.celebrations,
            ),
          );
        }),
      );
      assert.deepEqual(
        counts.sort((a, b) => a - b),
        [0, 32],
      );
      await second.close();
    }
    await banner.getByRole("button").click();
    await banner.waitFor({ state: "hidden" });
    await ctx.close();
  }
} finally {
  await browser.close();
}
