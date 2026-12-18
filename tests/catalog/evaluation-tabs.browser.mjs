import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { course, syllabusResponse } from "../ui-review/catalog-fixtures.mjs";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.EVALUATION_TABS_OUTPUT ?? ".cache/evaluation-tabs";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  // Reserve scrollbar space as in browsers with classic Windows scrollbars.
  ignoreDefaultArgs: ["--hide-scrollbars"],
  args: ["--disable-features=OverlayScrollbar"],
});
const measurements = [];
course.attributes = ["General Education", "Quantitative reasoning"];
const sourceUrl =
  "https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/ssle-dates-autumn/";
const ssleDays = [
  ["Full Term", "opens", "2026-11-28", "04:00"],
  ["7-week Session 2", "opens", "2026-12-03", "04:00"],
  ["Full Term", "closes", "2026-12-10", "23:59"],
  ["7-week Session 2", "closes", "2026-12-10", "23:59"],
  ["", "reports", "2026-12-22", null],
].map(([session, action, date, time]) => ({
  id: [session, action].join("-"),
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
    sourceUrl,
  },
}));

try {
  for (const width of [320, 390, 600, 768, 1024, 1440]) {
    for (const locale of ["zh", "en"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width <= 600 ? 844 : 900 },
        reducedMotion: "reduce",
      });
      await isolate(ctx, origin, "home", locale, new Set());
      let ssleRequests = 0;
      await ctx.route("**/api/calendar/academic?scope=ssle", (route) => {
        ssleRequests++;
        return route.fulfill({
          json: { days: ssleDays, fetchedAt: "2026-12-08T05:00:00Z" },
        });
      });
      const row = {
        campus: course.campusCode,
        subject: course.subject,
        catalogNumber: course.catalogNumber,
        activationDate: "2026-11-28",
        ordinal: 1,
        component: "LEC",
        classNumber: course.sections[0].classNumber,
        firstName: "Taylor",
        lastName: "Example",
        comments: "",
      };
      await ctx.route("**/api/ssle/roster*", (route) => {
        const params = new URL(route.request().url()).searchParams;
        return route.fulfill({
          json:
            params.get("view") === "catalog"
              ? [course]
              : params.size
                ? [row, { ...row, firstName: "Morgan", ordinal: 2 }]
                : [
                    {
                      id: "a".repeat(64),
                      term: "Autumn 2026",
                      accurateAsOf: "2026-12-09",
                    },
                  ],
        });
      });
      if (width <= 600)
        await ctx.route("**/api/syllabus?**", (route) => {
          const resource = new URL(route.request().url()).searchParams.get(
            "resource",
          );
          const body = syllabusResponse(resource);
          if (resource === "document")
            body.data.components = [
              "Schedule",
              "Assessment",
              "Readings",
              "Materials",
            ].map((title, i) => ({
              id: "section-" + i,
              type: "content",
              order: i,
              locale: "en",
              html: "<h2>" + title + "</h2><p>Sample syllabus excerpt.</p>",
            }));
          return route.fulfill({ json: body });
        });
      const page = await ctx.newPage();
      await page.clock.install({ time: new Date("2026-12-10T16:00:00Z") });
      await page.goto(origin + "/");
      await page.locator(".course-card[data-ssle-open]").first().waitFor();
      const card = page.locator(".course-card[data-ssle-open]").first();
      // Two roster entries describe one participating section. Seats are unrelated.
      const surveyCount = /1\s*\/\s*3/;
      const surveyLabel = locale === "zh" ? /问卷/ : /survey/i;
      const status = card
        .locator(".course-content p")
        .filter({ hasText: surveyCount });
      assert.equal(
        await status.count(),
        1,
        "one of three sections has an active survey",
      );
      assert.match(
        await status.innerText(),
        surveyLabel,
        "the section count must identify surveys independently of the corner ribbon",
      );
      assert(
        await card.evaluate((el) => {
          const corner = el
            .querySelector("[data-ssle-ribbon]")
            .getBoundingClientRect();
          return [
            ...el.querySelectorAll(
              ".course-eyeline button, .course-code, h2 button",
            ),
          ].every((node) => {
            const box = node.getBoundingClientRect();
            return box.top >= corner.bottom || box.right <= corner.left;
          });
        }),
        "course identity and actions must clear the ribbon",
      );
      if (width === 390 && locale === "zh") {
        await card.screenshot({ path: join(output, "course-ribbon-390.png") });
        const banner = page.locator("[data-ssle-global-banner]");
        const timer = banner.getByRole("timer");
        const before = await timer.innerText();
        await page.clock.runFor(1200);
        assert.notEqual(await timer.innerText(), before);
        await banner.getByRole("button").click();
        await banner.waitFor({ state: "hidden" });
      }
      await page
        .locator(".course-card [data-analytics-action=course_open]")
        .first()
        .click();
      const dialog = page.getByRole("dialog");
      const navigation = dialog.getByRole("tablist", {
        name: locale === "zh" ? "课程详情" : "Course details",
        exact: true,
      });
      const detailSpacing = await dialog
        .locator(".attribute-list")
        .evaluate((el) => ({
          above:
            el.getBoundingClientRect().top -
            el.previousElementSibling.getBoundingClientRect().bottom,
          listBorder: getComputedStyle(
            el
              .closest("[role=region]")
              .querySelector("ul:has([data-class-number])"),
          ).borderTopWidth,
        }));
      assert(
        detailSpacing.above >= 8 && detailSpacing.listBorder === "0px",
        JSON.stringify(detailSpacing),
      );
      const ratings = navigation.getByRole("tab", {
        name: locale === "zh" ? "教学评价与趋势" : "Evaluations & trends",
      });
      assert.equal(
        ssleRequests,
        1,
        "home course ribbons share one calendar request",
      );
      await ratings.click();
      const sources = dialog.getByRole("tablist", {
        name: locale === "zh" ? "评价来源" : "Evaluation source",
        exact: true,
      });
      const official = sources.getByRole("tab", { name: /OSU/ });
      await official.waitFor();
      const notice = dialog.locator("[data-ssle-course-notice]");
      await notice.waitFor();
      assert.match(await notice.innerText(), /EST/);
      const deadlineLines = await notice.evaluate((root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const match = node.textContent.match(/12\/10 23:59 EST(?: 截止)?/);
          if (!match) continue;
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          return range.getClientRects().length;
        }
        return 0;
      });
      assert.equal(
        deadlineLines,
        1,
        `${locale} ${width}: keep the survey date, time and zone together`,
      );
      const surveyDetail = notice
        .locator("span")
        .filter({ hasText: surveyCount });
      assert.equal(await surveyDetail.count(), 1);
      assert.match(await surveyDetail.innerText(), surveyLabel);
      assert.equal(
        await notice.getByRole("link").first().getAttribute("href"),
        "https://my-osu.bluera.com/",
      );
      await dialog
        .getByRole("heading", {
          name: locale === "zh" ? /整门课程汇总/ : /Course summary/,
        })
        .waitFor();
      for (const topic of ["sei", "ssle", "scoring"]) {
        assert(
          await dialog.locator(`[data-reference-info="${topic}"]`).isVisible(),
        );
      }
      await sources.scrollIntoViewIfNeeded();
      const layout = await dialog.evaluate((root) => {
        const row = root
          .querySelector(".detail-tabs-row")
          .getBoundingClientRect();
        const navigation = root.querySelector(".detail-tabs");
        const tabs = [...navigation.querySelectorAll("[role=tab]")].map((n) =>
          n.getBoundingClientRect(),
        );
        const stack = root.querySelector(".rating-source-tabs");
        const picker = stack
          .querySelector("[role=tablist]")
          .getBoundingClientRect();
        const choices = [
          ...stack.querySelectorAll("[role=tablist] > [role=tab]"),
        ].map((n) => n.getBoundingClientRect());
        const panel = stack
          .querySelector(":scope > [role=tabpanel][data-state=active]")
          .getBoundingClientRect();
        return {
          evaluationPadding: [
            getComputedStyle(stack).paddingLeft,
            getComputedStyle(stack).paddingRight,
          ],
          navigationOverflowX: navigation.scrollWidth - navigation.clientWidth,
          navigationOverflowY:
            navigation.scrollHeight - navigation.clientHeight,
          navigationRows: new Set(tabs.map((b) => Math.round(b.top))).size,
          navigationHeight: Math.max(...tabs.map((b) => b.height)),
          centerOffset:
            (Math.min(...tabs.map((b) => b.left)) +
              Math.max(...tabs.map((b) => b.right)) -
              row.left -
              row.right) /
            2,
          listHeight: picker.height,
          tallestChoice: Math.max(...choices.map((b) => b.height)),
          topSpill: picker.top - Math.min(...choices.map((b) => b.top)),
          bottomSpill:
            Math.max(...choices.map((b) => b.bottom)) - picker.bottom,
          clearance: panel.top - Math.max(...choices.map((b) => b.bottom)),
          outside: choices.some(
            (b) => b.left < row.left - 1 || b.right > row.right + 1,
          ),
          navInside: tabs.every(
            (b) => b.left >= row.left - 1 && b.right <= row.right + 1,
          ),
        };
      });
      measurements.push({ width, locale, ...layout, ...detailSpacing });
      if ([390, 1440].includes(width))
        await dialog.screenshot({
          path: join(output, `ratings-${locale}-${width}.png`),
        });
      await official.focus();
      await page.keyboard.press("ArrowRight");
      const rmp = sources.getByRole("tab", { name: /RMP/ });
      await rmp.locator(":scope[aria-selected=true]").waitFor();
      await notice.waitFor({ state: "hidden" });
      await rmp.press("ArrowLeft");
      await official.locator(":scope[aria-selected=true]").waitFor();
      await notice.waitFor();
      assert.equal(
        ssleRequests,
        1,
        "reopening the official tab reuses the shared schedule",
      );
      if (width === 390) {
        await page.clock.setSystemTime(new Date("2026-12-11T05:00:00Z"));
        await page.evaluate(() =>
          document.dispatchEvent(new Event("visibilitychange")),
        );
        assert.equal(
          await page.locator(".course-card[data-ssle-open]").count(),
          0,
        );
        await page.clock.setSystemTime(new Date("2026-12-22T05:00:00Z"));
        await page.evaluate(() =>
          document.dispatchEvent(new Event("visibilitychange")),
        );
        await page
          .locator('[data-ssle-global-banner][data-phase="release-day"]')
          .waitFor();
        assert.equal(await page.locator('[data-phase="updated"]').count(), 0);
      }
      if (width <= 600) {
        await navigation
          .getByRole("tab", {
            name: locale === "zh" ? "教学大纲" : "Syllabus",
            exact: true,
          })
          .click();
        const highlights = dialog.getByRole("tablist", {
          name: locale === "zh" ? "大纲重点" : "Syllabus highlights",
        });
        await highlights.waitFor();
        const items = highlights.getByRole("tab");
        assert.equal(await items.count(), 4);
        for (const scale of [1, 2]) {
          await page.evaluate((scale) => {
            document.documentElement.style.fontSize = scale * 100 + "%";
          }, scale);
          assert(
            await dialog
              .locator(".course-details")
              .evaluate((el) => el.clientHeight >= innerHeight * 0.35),
            "course content remains usable beneath the enlarged drawer header",
          );
          await items.first().focus();
          for (let i = 0; i < 4; i++) {
            if (i) await page.keyboard.press("ArrowRight");
            const item = items.nth(i);
            await item.locator(":scope[aria-selected=true]").waitFor();
            assert(
              await item.evaluate((el) => {
                const list = el.parentElement,
                  box = el.getBoundingClientRect(),
                  outer = list.getBoundingClientRect();
                return (
                  box.right > outer.left &&
                  box.left < outer.right &&
                  Math.abs(
                    box.top -
                      list.firstElementChild.getBoundingClientRect().top,
                  ) < 1
                );
              }),
              "four syllabus tabs remain reachable in one row",
            );
          }
          await highlights.screenshot({
            path: join(output, `highlights-${locale}-${width}-${scale}x.png`),
          });
        }
      }
      await page.goto(origin + "/ssle");
      const classes = page.locator("[data-ssle-workspace]");
      const search = classes.getByRole("searchbox");
      await classes.locator("[data-ssle-row]").waitFor();
      await search.fill("unlisted");
      await classes
        .getByText(
          locale === "en" ? "No matching classes" : "没有符合条件的班次",
        )
        .waitFor();
      await search.fill("Exampel");
      await classes.locator("[data-ssle-row]").waitFor();
      await search.fill(course.catalogNumber+" "+course.subject);
      await classes.locator("[data-ssle-row]").waitFor();
      await search.fill(course.sections[0].classNumber);
      await classes.locator("[data-ssle-row] button").click();
      await classes.getByText("Taylor Example · Morgan Example").waitFor();
      const download = page.waitForEvent("download");
      await classes
        .getByRole("button", {
          name: locale === "en" ? "Export dates" : "导出日程",
        })
        .click();
      assert.match((await download).suggestedFilename(), /\.ics$/);
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll("main *")]
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
          .slice(0, 8)
          .map((el) => [el.tagName, el.className, el.textContent.slice(0, 40)]),
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        JSON.stringify({ locale, width, overflow }),
      );
      await ctx.close();
    }
  }
  await writeFile(
    join(output, "geometry.json"),
    JSON.stringify(measurements, null, 2),
  );
  for (const row of measurements) {
    assert(
      Math.abs(row.centerOffset) <= 1 && row.navInside,
      JSON.stringify(row),
    );
    assert(
      row.topSpill <= 1 &&
        row.bottomSpill <= 1 &&
        row.clearance >= 0 &&
        !row.outside,
      JSON.stringify(row),
    );
    assert.deepEqual(
      row.evaluationPadding,
      ["0px", "0px"],
      JSON.stringify(row),
    );
    assert(row.tallestChoice >= 44, JSON.stringify(row));
    assert.equal(row.navigationRows, 1, JSON.stringify(row));
    assert.equal(row.navigationOverflowX, 0, JSON.stringify(row));
    assert.equal(row.navigationOverflowY, 0, JSON.stringify(row));
    if (row.width <= 600) {
      assert(
        row.navigationHeight >= 44 && row.navigationHeight <= 52,
        JSON.stringify(row),
      );
    }
  }
  console.log(
    `${measurements.length} bilingual tab layouts passed containment, centered navigation, hit targets and keyboard selection.`,
  );
} finally {
  await browser.close();
}
