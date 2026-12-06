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
const base = process.env.RMP_TEST_BASE_URL ?? "http://localhost:3103",
  output = process.env.RMP_TEST_OUTPUT ?? "/tmp/osu-rmp-batch-qa";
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

const first = {
  professorId: "123",
  name: "Sam Field",
  department: "Mathematics",
  campus: "COL",
  token: "1131",
  courseKey: null,
  state: "ambiguous",
  reason: "ambiguous_subject",
  candidates: ["MATH1131", "STAT1131"],
  evidence: {},
  version: 0,
  manualReason: null,
  evidenceUrls: [],
  updatedAt: "2026-11-26",
  username: "field.1",
  identityState: "accepted",
  reviewCount: 4,
  recordFingerprint: "a".repeat(64),
};
const second = {
  ...first,
  professorId: "124",
  name: "Nia Tide",
  department: "Biology",
  token: "1100",
  courseKey: "BIOLOGY1100",
  state: "accepted",
  candidates: ["BIOLOGY1100"],
  reviewCount: 7,
  username: null,
};
let active;

async function setup(locale, width, conflict = false) {
  console.log(
    `Checking RMP batch ${locale} ${width} ${typeof conflict === "string" ? conflict : conflict ? "version conflict" : "success"}`,
  );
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
    writes = [];
  active = page;
  const postResponses = [];

  page.on("response", async (response) => {
    if (new URL(response.url()).pathname.endsWith("/api/admin/rmp/batch")) {
      postResponses.push({
        status: response.status(),
        body: await response.json().catch(() => null),
      });
    }
  });
  await page.route("**/api/account/access", (route) =>
    route.fulfill({
      json: {
        admin: true,
        development: true,
        accountId: null,
        expiresAt: null,
      },
    }),
  );
  let rows = [{ ...first }, { ...second }];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(
    (url) =>
      url.origin === new URL(base).origin &&
      (url.pathname === "/api/admin/rmp" ||
        url.pathname.startsWith("/api/admin/rmp/")),
    async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      let body;
      if (url.pathname.endsWith("/batch") && request.method() === "POST") {
        const input = request.postDataJSON();
        writes.push(input);
        assert.equal(input.confirmed, true);
        assert.equal(input.items.length, 2);
        assert(
          input.items.every((item) =>
            /^[a-f0-9]{64}$/.test(item.recordFingerprint),
          ),
        );
        if (conflict && writes.length === 1) {
          await route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({
              error:
                conflict === "invalid" ? "batch_invalid" : "batch_conflict",
              issues: [
                {
                  professorId: "123",
                  campus: "COL",
                  token: "1131",
                  code:
                    conflict === "invalid"
                      ? "unknown_official_course"
                      : "version_conflict",
                  actualVersion: 1,
                },
              ],
            }),
          });
          return;
        }
        rows = rows.map((row) => {
          const item = input.items.find(
            (item) => item.professorId === row.professorId,
          );
          return {
            ...row,
            state: "bound",
            courseKey: item.courseKey,
            version: row.version + 1,
          };
        });
        body = {
          items: rows.map((row) => ({
            professorId: row.professorId,
            campus: row.campus,
            token: row.token,
            version: row.version,
          })),
        };
      } else if (url.searchParams.has("professorId")) {
        body = {
          row: { ...rows[0], version: 1, recordFingerprint: "c".repeat(64) },
          teaching: [],
          reviews: [],
          history: [],
        };
      } else if (url.searchParams.has("catalog")) {
        body = { items: [] };
      } else if (url.pathname.endsWith("/assistance"))
        body = { jobs: [], development: true };
      else if (url.searchParams.get("access") === "1")
        body = {
          authorized: true,
          development: true,
          developmentCourseView: true,
        };
      else
        body = {
          items: url.searchParams.get("q") === "none-matching" ? [] : rows,
          total: 2,
          page: 1,
          pageSize: 30,
          development: true,
        };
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
  const table = page.getByRole("table"),
    dialog = page.getByRole("dialog");
  await table.getByText("Sam Field").waitFor();
  await page
    .getByRole("checkbox", { name: t("Select current page", "选择当前页") })
    .check();
  await page
    .getByRole("button", { name: t("Fill selected", "批量填充") })
    .click();
  await dialog
    .getByLabel(t("Shared reason", "共用理由"))
    .fill("Checked official campus teaching records.");
  await dialog
    .getByRole("button", {
      name: t("Stage changes for 2 rows", "暂存 2 行修改"),
    })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const firstCell = table.locator('input[data-col="course"]').first();
  await firstCell.focus();
  await firstCell.evaluate((el) => {
    const clip = new DataTransfer();
    clip.setData("text/plain", "MATH1131\nBIOLOGY1113");
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: clip,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await page.waitForFunction(
    () =>
      document.querySelectorAll('input[data-col="course"]')[1]?.value ===
      "BIOLOGY1113",
  );
  await firstCell.focus();
  await page.keyboard.press("Enter");
  assert.equal(
    await table
      .locator('input[data-col="course"]')
      .nth(1)
      .evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(await table.locator('[data-dirty="true"]').count(), 2);
  assert.equal(writes.length, 0);
  await page.screenshot({
    path: output + "/staged-" + locale + "-" + width + ".png",
  });
  // Drafts survive a list reload even when neither edited row matches the new filter.
  await page.getByLabel(t("Search bindings", "搜索绑定")).fill("none-matching");
  await page.getByText(t("No matching records.", "没有匹配记录。")).waitFor();
  await page.getByRole("button", { name: /^(Changes|待保存)/ }).click();
  assert.equal(await table.locator('[data-dirty="true"]').count(), 2);
  const review = () =>
    page.getByRole("button", { name: /^(Save changes|保存修改)/ }).click();
  const confirm = () =>
    dialog
      .getByRole("button", { name: t("Save 2 changes", "确认保存 2 行") })
      .click();
  await review();
  await confirm();
  await dialog.waitFor({ state: "hidden" });
  if (conflict) {
    if (conflict === "invalid") {
      await table
        .getByText(
          t("Course not found on this campus.", "该校区未找到此课程。"),
        )
        .waitFor();
      await table.locator('input[data-col="course"]').first().fill("MATH1151");
    } else {
      await table
        .getByRole("button", { name: /^(Inspect evidence|查看证据)/ })
        .first()
        .click();
      await dialog
        .getByRole("button", {
          name: t("Keep edits against this version", "保留修改并使用此版本"),
        })
        .click();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    }
    await review();
    await confirm();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(writes.length, 2);
    if (conflict !== "invalid")
      assert.equal(writes[1].items[0].expectedVersion, 1);
  }
  await page
    .getByText(t("Saved 2 binding changes.", "已保存 2 行绑定修改。"))
    .waitFor();
  assert.deepEqual(
    writes[0].items.map((i) => i.courseKey),
    ["MATH1131", "BIOLOGY1113"],
  );
  assert.equal(await table.locator('[data-dirty="true"]').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
}
try {
  for (const locale of ["en", "zh"]) {
    await setup(locale, 1440);
    await setup(locale, 390, "invalid");
    await setup(locale, 768, true);
  }
  console.log(
    "Grid bulk fill, clipboard, navigation, staged highlights, atomic save and row conflict recovery passed.",
  );
} catch (error) {
  if (active && !active.isClosed()) {
    await active.screenshot({ path: output + "/failed.png" });
    console.error((await active.locator("body").innerText()).slice(0, 2400));
  }
  throw error;
} finally {
  await browser.close();
}
