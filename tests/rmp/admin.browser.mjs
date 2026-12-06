import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const base = process.env.RMP_TEST_BASE_URL ?? "http://localhost:3102",
  output = process.env.RMP_TEST_OUTPUT ?? "/tmp/osu-rmp-admin-qa";
await mkdir(output, { recursive: true });
async function isolateBrowser(context) {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(base).origin) return route.abort();
    if (url.pathname === "/api/auth/get-session")
      return route.fulfill({ json: null });
    if (
      url.pathname.startsWith("/api/") ||
      /^\/(?:_vercel|ingest)\//.test(url.pathname)
    )
      return route.fulfill({
        status: 503,
        json: { error: "Isolated RMP browser fixture" },
      });
    if (!["GET", "HEAD"].includes(route.request().method()))
      return route.fulfill({
        status: 503,
        body: "Fixture blocks non-read requests",
      });
    return route.continue();
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "doNotTrack", {
      value: "1",
      configurable: true,
    });
  });
}

const original = {
  professorId: "123",
  name: "Sam Field",
  department: "Mathematics",
  campus: "COL",
  token: "1131",
  courseKey: null,
  state: "ambiguous",
  reason: "ambiguous_subject",
  candidates: ["MATH1131", "STAT1131"],
  evidence: {
    raw_values: ["1131"],
    verified_subjects: ["MATH", "STAT"],
    resolution_kind: "inferred_course_label",
  },
  version: 0,
  manualReason: null,
  evidenceUrls: [],
  updatedAt: "2026-11-26",
  username: "field.1",
  identityState: "accepted",
  reviewCount: 4,
  recordFingerprint: "a".repeat(64),
  sourcePresent: true,
};
let active;
try {
  for (const locale of ["en", "zh"])
    for (const width of [320, 390, 768, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: "block",
        isMobile: width < 700,
        hasTouch: width < 700,
        reducedMotion: "reduce",
      });
      await isolateBrowser(context);
      await context.addInitScript((locale) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      }, locale);
      const page = await context.newPage(),
        errors = [],
        filters = [],
        writes = [];
      active = page;
      let adminAllowed = true;
      await page.route("**/api/account/access", (route) =>
        route.fulfill({
          json: {
            admin: adminAllowed,
            development: adminAllowed,
            accountId: null,
            expiresAt: null,
          },
        }),
      );
      let row = { ...original };
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route(
        (url) =>
          url.origin === new URL(base).origin &&
          (url.pathname === "/api/admin/rmp" ||
            url.pathname.startsWith("/api/admin/rmp/")),
        async (route) => {
          const req = route.request(),
            url = new URL(req.url());
          let body;
          if (req.method() === "POST") {
            const input = req.postDataJSON().items[0];
            writes.push(input);
            row = {
              ...row,
              version: row.version + 1,
              state: "bound",
              courseKey: input.courseKey,
              manualReason: input.reason,
            };
            body = { version: row.version };
          } else if (url.pathname.endsWith("/assistance"))
            body = { jobs: [], development: true };
          else if (url.searchParams.get("access") === "1")
            body = {
              authorized: true,
              development: true,
              developmentCourseView: true,
            };
          else if (url.searchParams.has("catalog"))
            body = {
              items: [{ key: "MATH1131", title: "Calculus" }],
              development: true,
            };
          else if (url.searchParams.has("professorId"))
            body = {
              row,
              teaching: [
                {
                  source: "official_catalog",
                  source_record_key: "1272:COL:1234",
                  course_key: "MATH1151",
                  latest_term: "1272",
                  campus_code: "COL",
                },
              ],
              reviews: [
                {
                  id: "456",
                  course: "1131",
                  comment: "Clear explanations of proofs.",
                  date: "2025-09-14",
                },
              ],
              history: [],
            };
          else {
            filters.push(url.searchParams);
            body = {
              items: [row],
              total: 61,
              page: Number(url.searchParams.get("page") ?? 1),
              pageSize: 30,
              development: true,
            };
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        },
      );
      await page.goto(base + "/admin/rmp", { waitUntil: "domcontentloaded" });
      const zh = locale === "zh",
        t = (en, cn) => (zh ? cn : en);
      await page
        .getByText(t("Development database", "开发数据库"), { exact: true })
        .waitFor();
      const table = page.getByRole("table");
      await table.getByText("Sam Field").waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        locale + "/" + width + " page overflow",
      );
      await page.getByLabel(t("Search bindings", "搜索绑定")).fill("Field");
      await page.waitForURL(/q=Field/);
      await page
        .getByLabel(t("State filter", "状态筛选"))
        .selectOption("ambiguous");
      await page.getByLabel(t("Campus filter", "校区筛选")).selectOption("COL");
      if (width === 1440 || width === 390) {
        const source = table.getByRole("columnheader", {
          name: t("Source label", "原始标签"),
        });
        const faculty = table.getByRole("columnheader", {
          name: t("Faculty", "教师"),
        });
        await source.getByRole("button").click();
        await page.waitForURL(
          (url) =>
            url.searchParams.get("sort") === "token" &&
            url.searchParams.get("direction") === "asc",
        );
        assert.equal(await source.getAttribute("aria-sort"), "ascending");
        await source.getByRole("button").press("Enter");
        await page.waitForURL(
          (url) => url.searchParams.get("direction") === "desc",
        );
        assert.equal(await source.getAttribute("aria-sort"), "descending");
        await source.getByRole("button").click();
        await page.waitForURL(
          (url) =>
            !url.searchParams.has("sort") && !url.searchParams.has("direction"),
        );
        assert.equal(await source.getAttribute("aria-sort"), null);
        await table.getByText("Sam Field").waitFor();
        assert(
          filters.some(
            (p) =>
              p.get("q") === "Field" &&
              p.get("campus") === "COL" &&
              !p.has("sort") &&
              !p.has("direction"),
          ),
        );
        await source.getByRole("button").click();
        await source.getByRole("button").click();
        await faculty.getByRole("button").click();
        assert.equal(await faculty.getAttribute("aria-sort"), "ascending");
        assert.equal(await source.getAttribute("aria-sort"), null);
      }
      await page
        .getByRole("button", { name: t("Next page", "下一页") })
        .click();
      await page.waitForURL(/page=2/);
      await table.getByText("Sam Field").waitFor();
      assert(
        filters.some(
          (p) =>
            p.get("page") === "2" &&
            p.get("q") === "Field" &&
            p.get("campus") === "COL" &&
            p.get("status") === "ambiguous",
        ),
      );
      await page.screenshot({
        path: output + "/grid-" + locale + "-" + width + ".png",
      });
      await table
        .getByRole("button", { name: /^(Inspect evidence|查看证据)/ })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Clear explanations of proofs.").waitFor();
      if (width === 1440) {
        let queryCount = 0;
        await page.route("**/api/course-conversions?*", (route) => {
          queryCount++;
          const q = new URL(route.request().url()).searchParams.get("q");
          return route.fulfill({
            json:
              q === "Biology 113"
                ? {
                    match: "exact",
                    total: 1,
                    items: [
                      {
                        quarter: {
                          subject: "Biology",
                          number: "113",
                          title: "Biology",
                        },
                        rows: [
                          {
                            group: "p50",
                            page: 50,
                            semester: {
                              subject: "BIOLOGY",
                              number: "1113",
                              title: "Energy Transf&Dev",
                            },
                            raw: "Biology 113: Biological Sciences - Energy, Transfer, and Development.",
                          },
                        ],
                      },
                    ],
                  }
                : { match: "insufficient", total: 0, items: [] },
          });
        });
        await dialog
          .getByText(t("Quarter course lookup", "旧学季课号查询"), {
            exact: true,
          })
          .click();
        await dialog
          .getByText(
            t(
              "Add a subject or more of the original course label.",
              "请补充学科或更完整的旧课程标签。",
            ),
          )
          .waitFor();
        await dialog
          .getByLabel(t("Quarter course or subject", "旧课号或学科"))
          .fill("Biology 113");
        await dialog
          .getByRole("button", { name: t("Look up", "查询"), exact: true })
          .click();
        await dialog.getByRole("link", { name: /PDF.*50/ }).waitFor();
        await dialog
          .getByText(t("Original conversion entry", "查看转换原文"))
          .click();
        await dialog.getByText(/Biology 113: Biological Sciences/).waitFor();
        assert.equal(queryCount, 2);
        assert.equal(writes.length, 0);
      }
      await dialog
        .getByRole("button", {
          name: t("Label correction", "标签修正"),
          exact: true,
        })
        .click();
      await dialog
        .getByLabel(t("Official course code", "官方课号"), { exact: true })
        .fill("MATH1131");
      await dialog.getByLabel(/HTTPS/).fill("https://math.osu.edu/courses");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(writes.length, 0);
      await page
        .getByRole("button", { name: /^(Save changes|保存修改)/ })
        .click();
      await dialog
        .getByRole("button", { name: t("Save 1 change", "确认保存 1 行") })
        .click();
      await dialog.waitFor({ state: "hidden" });
      await page
        .getByText(t("Saved 1 binding change.", "已保存 1 行绑定修改。"))
        .waitFor();
      assert.equal(writes[0].courseKey, "MATH1131");
      assert.deepEqual(writes[0].evidenceUrls, [
        "https://math.osu.edu/courses",
      ]);
      if (width === 1440) {
        adminAllowed = false;
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await page
          .getByText(t("Administrator access required", "需要管理员权限"), {
            exact: true,
          })
          .waitFor();
        assert.equal(await page.getByRole("table").count(), 0);
        adminAllowed = true;
        await page
          .getByRole("button", {
            name: t("Check access", "检查权限"),
            exact: true,
          })
          .click();
        await page.getByRole("table").waitFor();
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  const locked = await browser.newContext({
      viewport: { width: 390, height: 900 },
      serviceWorkers: "block",
    }),
    lockedPage = await locked.newPage();
  active = lockedPage;
  await isolateBrowser(locked);
  await lockedPage.route("**/api/account/access", (route) =>
    route.fulfill({
      json: {
        admin: false,
        development: false,
        accountId: null,
        expiresAt: null,
      },
    }),
  );
  await locked.addInitScript(() => {
    localStorage.setItem("course-atlas:locale:v1", "en");
    localStorage.setItem("course-atlas:translation-guide:v1", "done");
  });
  await lockedPage.route(
    (url) =>
      url.origin === new URL(base).origin &&
      (url.pathname === "/api/admin/rmp" ||
        url.pathname.startsWith("/api/admin/rmp/")),
    (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ error: "forbidden" }),
      }),
  );
  await lockedPage.route("**/api/debug/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        authorized: false,
        configured: true,
        expiresAt: 0,
      }),
    }),
  );
  await lockedPage.goto(base + "/admin/rmp", { waitUntil: "domcontentloaded" });
  await lockedPage
    .getByText("Administrator access required", { exact: true })
    .waitFor();
  assert.equal(
    await lockedPage
      .getByRole("link", { name: "Account", exact: true })
      .getAttribute("href"),
    "/account",
  );
  assert.equal(
    await lockedPage
      .getByRole("button", { name: "Unlock administrator tools", exact: true })
      .count(),
    0,
  );
  await lockedPage
    .getByRole("button", { name: "Check access", exact: true })
    .click();
  await lockedPage.screenshot({
    path: `${output}/admin-access-390.png`,
    fullPage: true,
  });
  await locked.close();
  console.log(
    "RMP admin browser: filters, pagination, grouped evidence, manual save, dev warning, account-role access gate; en/zh at 320/390/768/1440px passed.",
  );
} catch (error) {
  if (active && !active.isClosed()) {
    await active.screenshot({ path: `${output}/failed.png`, fullPage: true });
    console.error((await active.locator("body").innerText()).slice(0, 3000));
  }
  throw error;
} finally {
  await browser.close();
}
