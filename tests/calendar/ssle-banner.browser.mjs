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
    await ctx.route("**/api/calendar/academic?scope=ssle", (r) =>
      r.fulfill({ json: { days } }),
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
    ]) {
      await page.clock.setSystemTime(new Date("2026-" + date + "T15:00:00Z"));
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      const banner = page.locator(
        '[data-ssle-global-banner][data-phase="' + phase + '"]',
      );
      await banner.waitFor();
      for (const width of [320, 390, 768, 1340]) {
        await page.setViewportSize({ width, height: 844 });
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
    }
    const banner = page.locator("[data-ssle-global-banner]");
    await banner.getByRole("button").click();
    await banner.waitFor({ state: "hidden" });
    await ctx.close();
  }
} finally {
  await browser.close();
}
