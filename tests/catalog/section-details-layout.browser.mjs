import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { course } from "../ui-review/catalog-fixtures.mjs";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.SECTION_DETAILS_OUTPUT ?? ".cache/section-details";
await mkdir(output, { recursive: true });
// Both the search and the detail fixture return this course object in this test process.
const first = course.sections[0];
first.instructors = [
  {
    name: "Alexandria Montgomery-Langford",
    email: "montgomery.1@example.test",
  },
  { name: "Jordan Lee", email: "lee.2@example.test" },
];
first.meetings[0].location =
  "Mathematics and Interdisciplinary Sciences Building, Room 124";
first.meetings.push({
  ...first.meetings[0],
  startDate: "2026-10-21",
  endDate: "2026-12-04",
  location: "Hitchcock Hall, Room 207",
});
course.sections[0].component = "Lecture";
course.sections[1].component = "Recitation";
course.sections[1].meetings[0].days = [1, 3, 5, 6];
const measurements = [];
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [320, 390, 768, 1024, 1440]) {
    for (const locale of ["en", "zh"]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      await isolate(context, origin, "home", locale, new Set());
      const page = await context.newPage();
      await page.goto(origin);
      await page
        .locator(".course-card [data-analytics-action=course_open]")
        .first()
        .click();
      const dialog = page.getByRole("dialog");
      const section = dialog.locator(
        `[data-class-number="${first.classNumber}"]`,
      );
      await section.scrollIntoViewIfNeeded();
      assert.equal(
        await section
          .locator(
            ":scope > .dw-section-grid > .dw-section-left + .dw-section-meetings + .dw-section-seats",
          )
          .count(),
        1,
      );
      assert.equal(
        await section.locator(".dw-section-people .dw-person").count(),
        first.instructors.length,
      );
      const scoreGaps = await section.locator(".dw-section-people .dw-person").evaluateAll(
        (people) => people.map((person) =>
          person.nextElementSibling.getBoundingClientRect().top - person.getBoundingClientRect().bottom,
        ),
      );
      assert(scoreGaps.every((gap) => gap >= 8), JSON.stringify(scoreGaps));
      const geometry = await section.evaluate((el) => {
        const boxes = [...el.querySelectorAll(".week-strip > span")].map(
          (day) => day.getBoundingClientRect(),
        );
        const strip = el.querySelector(".week-strip");
        const cells = [...strip.children];
        const location = el.querySelector("[title^=Mathematics]");
        return {
          count: boxes.length,
          weekdays: cells.map((day) => day.textContent),
          activeDays: cells.flatMap((day, i) =>
            day.dataset.active === "true" ? [i] : [],
          ),
          continuous: cells
            .slice(1)
            .every(
              (day, i) =>
                Math.abs(
                  day.getBoundingClientRect().left -
                    cells[i].getBoundingClientRect().right,
                ) < 1,
            ),
          equalWidths:
            Math.max(...boxes.map((b) => b.width)) -
              Math.min(...boxes.map((b) => b.width)) <
            1,
          activeColors: [
            getComputedStyle(cells[0]).backgroundColor,
            getComputedStyle(cells[0]).color,
          ],
          passive:
            strip.getAttribute("role") === "img" &&
            strip.tabIndex === -1 &&
            !strip.querySelector("button, a, input, [tabindex]"),
          dayHeight: boxes[0].height,
          maxDayWidth: Math.max(...boxes.map((rect) => rect.width)),
          rowHeight: el.getBoundingClientRect().height,
          locationFits: location.scrollWidth <= location.clientWidth + 1,
          overflow: el.scrollWidth - el.clientWidth,
        };
      });
      assert.equal(geometry.count, 21);
      assert.deepEqual(
        geometry.weekdays,
        locale === "en"
          ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
          : [..."一二三四五六日"],
      );
      assert.deepEqual(geometry.activeDays, [0, 2]);
      assert.notEqual(geometry.activeColors[0], geometry.activeColors[1]);
      assert(
        geometry.equalWidths && geometry.continuous && geometry.passive,
        JSON.stringify(geometry),
      );
      assert(
        geometry.dayHeight >= 19 &&
          geometry.dayHeight <= 24 &&
          geometry.maxDayWidth <= 27,
        JSON.stringify(geometry),
      );
      assert(
        geometry.locationFits && geometry.overflow <= 1,
        JSON.stringify(geometry),
      );
      assert.deepEqual(
        await section.locator(".meeting-time").allTextContents(),
        ["09:00 – 10:00", "10:00 – 10:55", "09:00 – 10:00"],
      );
      assert.deepEqual(
        await section
          .locator(".week-strip")
          .evaluateAll((groups) =>
            groups.map((group) => group.getAttribute("aria-label")),
          ),
        locale === "en"
          ? ["Monday, Wednesday", "Friday", "Monday, Wednesday"]
          : ["星期一、星期三", "星期五", "星期一、星期三"],
      );
      assert.equal(
        await section.locator("[data-directory-identity]").count(),
        2,
      );
      const meetings = section.locator("[data-section-meeting]");
      assert.equal(await meetings.count(), 3);
      const ranges = new Set(
        first.meetings.map(
          (m) => `${m.startDate || "—"} — ${m.endDate || "—"}`,
        ),
      );
      assert.equal(
        await section.locator(".dw-meeting-dates").count(),
        ranges.size,
      );
      for (const meeting of first.meetings) {
        const group = section.getByRole("group", {
          name: `${meeting.startDate || "—"} — ${meeting.endDate || "—"}`,
          exact: true,
        });
        if (meeting.location)
          await group
            .getByText(meeting.location, { exact: true })
            .first()
            .waitFor();
      }
      const scrolled = await dialog.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop;
      });
      assert.equal(
        scrolled,
        0,
        "The drawer shell must not scroll beyond the workspace",
      );
      for (const person of first.instructors) {
        const scoreLabel =
          locale === "en"
            ? `Scores for ${person.name}`
            : `${person.name} 的评分`;
        const mini = section.locator(`[aria-label="${scoreLabel}"]`);
        assert.equal(await mini.locator("[data-tone]").count(), 3);
      }
      if (width === 390) {
        await page.evaluate(() => {
          const key = "course-atlas:saved-workspace:v1";
          const records = Object.fromEntries(
            [
              "saved",
              "saved-sections",
              "saved-instructors",
              "saved-syllabi",
            ].map((kind) => {
              const k = "course-atlas:" + kind + ":v1";
              return [k, localStorage.getItem(k)];
            }),
          );
          const workspace = JSON.parse(localStorage.getItem(key) ?? "null") ?? {
            records,
          };
          workspace.version = 2;
          workspace.collections = Array.from({ length: 24 }, (_, index) => ({
            id: crypto.randomUUID(),
            name: "Semester " + (index + 1),
            members: [],
            tags: ["Spring"],
          }));
          localStorage.setItem(key, JSON.stringify(workspace));
        });
        const teacherSave = section
          .locator("[data-analytics-action=instructor_course_favorite]")
          .first();
        const sectionSave = section.locator(
          "[data-analytics-action=section_favorite]",
        );
        const initialTeacher = await teacherSave.getAttribute("aria-pressed");
        const initialSection = await sectionSave.getAttribute("aria-pressed");
        for (const [button, initial, independent, unaffected] of [
          [teacherSave, initialTeacher, sectionSave, initialSection],
          [sectionSave, initialSection, teacherSave, initialTeacher],
        ]) {
          for (const target of [
            initial === "true" ? "false" : "true",
            initial,
          ]) {
            await button.click();
            await button
              .and(section.locator(`[aria-pressed="${target}"]`))
              .waitFor();
            if (target === "true") {
              const picker = page.locator("[data-save-collection-picker]");
              await picker.waitFor();
              // Floating UI initially places its portal outside the viewport until layout settles.
              await page.waitForFunction(
                (node) => {
                  const rect = node.getBoundingClientRect();
                  return rect.top >= -1 && rect.bottom <= innerHeight + 1;
                },
                await picker.elementHandle(),
                { timeout: 3000 },
              );
              const rect = await picker.boundingBox();
              assert(
                rect.width <= 280 &&
                  rect.x >= -1 &&
                  rect.x + rect.width <= width + 1 &&
                  rect.y >= -1 &&
                  rect.y + rect.height <= 901,
                JSON.stringify({ width, locale, rect }),
              );
              await picker.getByRole("checkbox").last().check();
              await picker
                .getByRole("button", {
                  name:
                    locale === "en"
                      ? /^(Save folders|Keep unfiled)$/
                      : /^(保存分类|暂不分类)$/,
                })
                .click();
            }
            assert.equal(
              await independent.getAttribute("aria-pressed"),
              unaffected,
            );
          }
        }
        const watch = dialog.getByRole("switch", {
          name: locale === "en" ? "Seat watch" : "抢课模式",
        });
        await watch.check();
        const checked = section.getByRole("checkbox", {
          name: locale === "en" ? /^Watch section/ : /^监控班次/,
        });
        await checked.check();
        assert(await checked.isChecked());
        await checked.uncheck();
        await watch.uncheck();
      }
      await section.screenshot({
        path: join(output, `${locale}-${width}.png`),
      });
      const details = section.getByRole("button", {
        name: locale === "en" ? /^Expand .* details$/ : /^展开.*详情$/,
      });
      await details.click();
      await section
        .getByRole("button", {
          name: locale === "en" ? /^Collapse .* details$/ : /^收起.*详情$/,
        })
        .click();
      await section.locator("[data-section-availability] button").click();
      const disclosure = dialog.locator("[data-section-filter-disclosure]");
      const filterToggle = disclosure
        .locator(".dw-filter-heading button")
        .first();
      if ((await filterToggle.getAttribute("aria-expanded")) === "false")
        await filterToggle.click();
      const days = dialog
        .getByRole("group", {
          name: locale === "en" ? "Days" : "上课日期",
          exact: true,
        })
        .getByRole("button");
      for (const category of ["component", "instruction_mode"]) {
        const choices = disclosure.locator(`[data-analytics-label="${category}"]`);
        assert((await choices.count()) >= 2);
        assert(await choices.evaluateAll((items) =>
          items.every((item) => getComputedStyle(item).borderInlineStartStyle === "solid" &&
            item.scrollWidth <= item.clientWidth + 1),
        ));
        await choices.first().click();
        await choices.last().click();
        assert.equal(await choices.and(disclosure.locator('[aria-pressed="true"]')).count(), 2);
        await choices.first().click();
        await choices.last().click();
      }
      const filterLayout = await disclosure.evaluate((el) => {
        const buttons = [
          ...el.querySelectorAll("[data-analytics-label=meeting_day]"),
        ];
        const fields = [...el.querySelectorAll(".dw-filter-line")];
        const [type, delivery, days] = fields.map((field) => field.getBoundingClientRect());
        const tops = (selector) => fields.slice(0, 2).map((field) =>
          field.querySelector(selector).getBoundingClientRect().top,
        );
        return {
          labelTops: tops(".dw-filter-label"),
          firstChoiceTops: tops(".dw-choice"),
          fieldsFillRow: Math.abs(type.left - days.left) <= 1 && Math.abs(delivery.right - days.right) <= 1,
          width: el.clientWidth,
          height: el.offsetHeight,
          fieldColumns: new Set(
            [...el.querySelectorAll(".dw-filter-line")].map((line) =>
              Math.round(line.getBoundingClientRect().left),
            ),
          ).size,
          dayRows: new Set(
            buttons.map((button) => button.getBoundingClientRect().top),
          ).size,
          buttonsFit: buttons.every(
            (button) => button.scrollWidth <= button.clientWidth + 1,
          ),
          hitHeights: buttons.map((button) => button.offsetHeight),
          overflow: el.scrollWidth - el.clientWidth,
        };
      });
      assert.equal(await days.count(), 7);
      for (const tops of [filterLayout.labelTops, filterLayout.firstChoiceTops]) {
        assert(Math.abs(tops[1] - tops[0]) <= 1, JSON.stringify(filterLayout));
      }
      assert(filterLayout.fieldsFillRow, JSON.stringify(filterLayout));
      if (filterLayout.width >= 280)
        assert(filterLayout.fieldColumns > 1, JSON.stringify(filterLayout));
      assert(
        filterLayout.dayRows >= 1 && filterLayout.dayRows <= 2,
        JSON.stringify(filterLayout),
      );
      assert(
        filterLayout.buttonsFit && filterLayout.overflow <= 1,
        JSON.stringify(filterLayout),
      );
      assert(
        filterLayout.hitHeights.every((height) => height >= 28 && height <= 36),
      );
      await disclosure.screenshot({
        path: join(output, `filters-${locale}-${width}.png`),
      });
      const early = disclosure.getByRole("combobox", {
        name: locale === "en" ? "Earliest start" : "最早上课时间",
      });
      assert(await early.isDisabled());
      await disclosure
        .getByRole("checkbox", {
          name: locale === "en" ? "Exclude before" : "排除早于",
        })
        .check();
      await early.click();
      await page
        .getByRole("option", {
          name: "10:15",
          exact: true,
        })
        .click();
      assert.equal(
        await disclosure
          .getByRole("checkbox", {
            name: locale === "en" ? "Exclude before" : "排除早于",
          })
          .isChecked(),
        true,
      );
      assert.equal(await section.getAttribute("data-matches"), "false");
      assert.equal(
        await dialog.locator("[data-class-number]").count(),
        course.sections.length,
      );
      assert.match(
        await section.evaluate((el) => getComputedStyle(el).backgroundImage),
        /repeating-linear-gradient/,
      );
      assert(
        await section
          .getByText(
            locale === "en" ? "Outside current preferences" : "不符合当前筛选",
          )
          .isVisible(),
      );
      await disclosure
        .getByRole("checkbox", {
          name: locale === "en" ? "Exclude weekends" : "排除周末",
        })
        .check();
      await days.nth(0).click();
      await days.nth(1).click();
      assert.equal(await days.nth(0).getAttribute("aria-pressed"), "true");
      assert.equal(await days.nth(1).getAttribute("aria-pressed"), "true");
      await days.nth(1).focus();
      await page.keyboard.press("ArrowLeft");
      await days.nth(0).locator(":scope:focus").waitFor();
      await dialog
        .getByRole("button", {
          name: locale === "en" ? "Reset" : "重置",
        })
        .click();
      assert.equal(await days.nth(0).getAttribute("aria-pressed"), "false");
      assert.equal(await early.innerText(), "09:00");
      if (width === 320) {
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
        assert(
          await disclosure.evaluate(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
          "filters reflow at 200% text",
        );
        await days.last().focus();
        await page.keyboard.press("Space");
        assert.equal(await days.last().getAttribute("aria-pressed"), "true");
      }
      measurements.push({ width, locale, ...geometry, filters: filterLayout });
      if (width < 640) {
        // A long expanded row can be taller than the sheet. Keep its focused
        // disclosure visible below the sticky tabs when opened from a seat.
        await page.setViewportSize({ width, height: width === 320 ? 690 : 844 });
        await page.goto(origin);
        const seat = page.locator("[data-seat-distribution] button").first();
        await seat.press("Enter");
        const focused = section.locator("button[aria-expanded=true]:focus");
        await focused.waitFor();
        await page.evaluate(() => document.fonts.ready);
        const visible = await focused.evaluate((button) => {
          const box = button.getBoundingClientRect();
          const hit = document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          );
          return button.contains(hit);
        });
        assert(
          visible,
          `focused section heading is covered at ${width}px (${locale})`,
        );
      }
      await context.close();
    }
  }
  await writeFile(
    join(output, "geometry.json"),
    JSON.stringify(measurements, null, 2),
  );
  console.log(
    measurements.length,
    "section layouts passed with multiple meetings, co-instructors, seat refresh and keyboard filtering",
  );
} finally {
  await browser.close();
}
