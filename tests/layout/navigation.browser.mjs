import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(
  process.env.NAV_TEST_BASE_URL ?? "http://localhost:3000",
);
const output = process.env.NAV_TEST_OUTPUT ?? "/tmp/osu-navigation";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
let active;
const destinations = [
  "/",
  "/rmp",
  "/updates",
  "/popular",
  "/ssle",
  "/timetable",
  "/gpa",
  "/planning",
  "/calendar",
  "/saved",
  "/lists",
  "/share",
  "/transfer",
  "/account",
  "/history",
  "/reference",
  "/feedback",
  "/diagnostics",
  "/methodology",
];
async function auditDestinations(page, header, locale, width) {
  assert(
    await header.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    `${locale}/${width}: header overflows at a navigation breakpoint`,
  );
  for (const box of await header
    .locator("a:visible, button:visible")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().toJSON()),
    )) {
    assert(
      box.x >= -1 && box.right <= width + 1,
      `${locale}/${width}: header control is clipped at a navigation breakpoint`,
    );
  }
  const slogan = header.locator(".brand-school");
  assert(
    await slogan.isVisible(),
    `${locale}/${width}: brand slogan is visible`,
  );
  const [title, tagline, actions] = await Promise.all([
    header.locator(".brand [lang]").boundingBox(),
    slogan.boundingBox(),
    header.locator(".header-actions").boundingBox(),
  ]);
  assert(
    tagline.y >= title.y + title.height - 1 &&
      tagline.y <= title.y + title.height + 3,
  );
  assert(
    tagline.x + tagline.width <= actions.x + 1,
    "brand and actions do not overlap",
  );
  assert(
    tagline.height <= 17,
    `${locale}/${width}: brand slogan stays on one line`,
  );
  const locations = new Map();
  const record = (href, location) => {
    const route = new URL(href, base).pathname;
    assert(
      !locations.has(route),
      `${locale}/${width}: ${route} appears in both ${locations.get(route)} and ${location}`,
    );
    locations.set(route, location);
  };
  for (const link of await header
    .locator("nav.main-nav a[href]:visible")
    .all()) {
    record(await link.getAttribute("href"), "primary navigation");
    assert.equal(await link.getAttribute("aria-haspopup"), null);
    assert.equal(
      await link.locator('svg[aria-hidden="true"]:visible').count(),
      1,
    );
  }
  for (const group of ["explore", "study", "saved", "personal", "guides"]) {
    const trigger = header.locator(`[data-nav-group="${group}"]`);
    assert(await trigger.isVisible(), group + " trigger visible");
    assert(
      await trigger.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      group + " label fits",
    );
    if (group === "personal")
      assert.equal(
        await trigger.locator(":scope > span:empty:not([role=status])").count(),
        0,
        "the personal menu has no empty status badge",
      );
    const disclosure = trigger.locator("svg").last();
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    if (group !== "guides") assert(await disclosure.isVisible());
    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    const menu = page.getByRole("menu");
    await menu.waitFor();
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    if (group !== "guides") {
      await page.waitForFunction((group) => {
        const chevron = document.querySelector(
          `header [data-nav-group="${group}"] svg:last-child`,
        );
        return chevron && getComputedStyle(chevron).rotate === "180deg";
      }, group);
    }
    for (const href of await menu
      .locator("a[href]:visible")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href"))))
      record(href, group);
    await page.keyboard.press("End");
    await page.waitForFunction(() => {
      const node = document.activeElement;
      const menu = node?.closest("[role=menu]");
      const last = menu?.querySelectorAll("[role=menuitem]");
      if (!last?.length || node !== last[last.length - 1]) return false;
      const b = node.getBoundingClientRect();
      return b.top >= 0 && b.bottom <= innerHeight;
    });
    assert(
      await menu.evaluate(
        (node) =>
          node.contains(document.activeElement) &&
          document.activeElement?.getBoundingClientRect().width > 0,
      ),
      `${locale}/${width}/${group}: keyboard reaches a visible item`,
    );
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (group) =>
        document.activeElement ===
        document.querySelector(`header.app-header [data-nav-group="${group}"]`),
      group,
    );
    assert(
      await trigger.evaluate((node) => document.activeElement === node),
      `${locale}/${width}/${group}: closing restores focus`,
    );
  }
  assert.deepEqual(
    [...locations.keys()].sort(),
    [...destinations].sort(),
    `${locale}/${width}: every header destination remains available exactly once`,
  );
}

async function openStudyTool(page, path) {
  const trigger = page.locator('[data-nav-group="study"]');
  await trigger.press("ArrowDown");
  const link = page.locator('[role=menuitem][href="' + path + '"]');
  await link.waitFor();
  const [document] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().resourceType() === "document" &&
        new URL(response.url()).pathname === path,
    ),
    link.press("Enter"),
  ]);
  await page.waitForURL(base + path, { waitUntil: "domcontentloaded" });
  return document;
}

async function checkAdministrator(locale) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 710 },
    reducedMotion: "reduce",
  });
  await isolate(context, base, "admin-users", locale, new Set());
  active = await context.newPage();
  const header = active.locator("header.app-header");
  await active.goto(base + "/reference");
  const admin = header.getByRole("button", {
    name: locale === "zh" ? "管理后台" : "Administration",
  });
  await admin.waitFor();
  for (const [width, height] of [
    [320, 710],
    [640, 300],
    [1024, 768],
    [1280, 720],
  ]) {
    await active.setViewportSize({ width, height });
    await auditDestinations(active, header, locale, width);
    await admin.press("ArrowDown");
    const menu = active.getByRole("menu");
    await menu.waitFor();
    assert.deepEqual(
      await menu
        .locator("a[href]")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
      [
        "/admin/feedback",
        "/admin/community",
        "/admin/history",
        "/admin/rmp",
        "/admin/users",
        "/admin/statistics",
      ],
    );
    await active.keyboard.press("End");
    await active.waitForFunction(() => {
      const el = document.activeElement;
      return (
        el?.getAttribute("href") === "/admin/statistics" &&
        el.getBoundingClientRect().bottom <= innerHeight
      );
    });
    await active.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await admin.locator(":scope:focus").waitFor();
  }
  await context.close();
}

async function assertCurrentDestination(page, header, path, group, width) {
  const direct =
    (path === "/planning" && width >= 1024) ||
    (path === "/calendar" && width >= 1280);
  await page.waitForFunction(
    ({ group, direct }) => {
      const active = [
        ...document.querySelectorAll(
          'header.app-header [data-nav-group][data-active="true"]',
        ),
      ];
      return direct
        ? active.length === 0
        : active.length === 1 &&
            active[0].getAttribute("data-nav-group") === group;
    },
    { group, direct },
  );
  assert.equal(
    await header.locator('[data-nav-group][data-active="true"]').count(),
    direct ? 0 : 1,
  );
  if (direct)
    assert.equal(
      await header
        .locator(`nav a[href="${path}"]:visible`)
        .getAttribute("aria-current"),
      "page",
    );
  return direct ? null : group;
}
try {
  for (const locale of ["en", "zh"])
    for (const width of [320, 360, 390, 768, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 950 },
        locale: locale === "zh" ? "zh-CN" : "en-US",
        reducedMotion: "reduce",
      });
      await context.addInitScript((locale) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      }, locale);
      // The header writes the document language on mount, even when the SSR
      // locale is already correct. Observe that write before activating menus.
      await context.addInitScript(() => {
        const observer = new MutationObserver((records) => {
          if (
            records.some((record) => record.target === document.documentElement)
          ) {
            document.documentElement.dataset.navTestHydrated = "true";
            observer.disconnect();
          }
        });
        observer.observe(document, {
          subtree: true,
          attributes: true,
          attributeFilter: ["lang"],
        });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      active = page;
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (route) => {
        const u = new URL(route.request().url());
        if (u.origin !== new URL(base).origin)
          return route.fulfill({
            body: "",
            contentType: "application/javascript",
          });
        if (u.pathname === "/api/debug/session")
          return route.fulfill({ json: { authorized: false } });
        if (u.pathname === "/api/auth/get-session")
          return route.fulfill({ json: null });
        if (u.pathname === "/api/account/access")
          return route.fulfill({
            json: {
              admin: false,
              development: false,
              accountId: null,
              expiresAt: null,
            },
          });
        if (u.pathname.startsWith("/api/"))
          return route.fulfill({
            status: 503,
            json: { error: "Test: data unavailable" },
          });
        return route.continue();
      });
      for (const [path, group, selected] of [
        ["/", "explore", "explore"],
        ["/rmp", "explore", "rmp"],
        ["/updates", "explore", "updates"],
        ["/popular", "explore", "popular"],
        ["/rmp/1117448", "explore", "rmp"],
        ["/saved", "saved", "saved"],
        ["/lists", "explore", "lists"],
        ["/ssle", "explore", "ssle"],
        ["/timetable", "study", "timetable"],
        ["/gpa", "study", "gpa"],
        ["/planning", "study", "planning"],
        ["/calendar", "study", "calendar"],
        ["/account", "personal", "account"],
        ["/history", "personal", "history"],
        ["/share", "saved", "share"],
        ["/transfer", "saved", "transfer"],
        ["/methodology", "guides", "methodology"],
        ["/reference", "guides", "reference"],
        ["/feedback", "guides", "feedback"],
        ["/diagnostics", "guides", "diagnostics"],
      ]) {
        console.log(`Checking navigation ${locale}/${width}${path}`);
        const response = ["/timetable", "/gpa"].includes(path)
          ? await openStudyTool(page, path)
          : await page.goto(base + path, { waitUntil: "domcontentloaded" });
        assert(response?.ok(), path + " document status " + response?.status());
        await page.waitForFunction(
          (locale) =>
            document.documentElement.dataset.navTestHydrated === "true" &&
            document.documentElement.lang ===
              (locale === "zh" ? "zh-CN" : "en"),
          locale,
        );
        const header = page.locator("header.app-header");
        assert.equal(await header.locator("[data-admin-nav]").count(), 0);
        if (path === "/timetable" || path === "/gpa") {
          assert.equal(
            await page
              .locator("script#umami-tracker, script#umami-recorder")
              .count(),
            0,
          );
          const expected =
            path === "/gpa"
              ? locale === "zh"
                ? "GPA 计算器"
                : "GPA calculator"
              : locale === "zh"
                ? "我的课程表"
                : "Class schedule";
          await page.waitForFunction(
            (title) => document.title.startsWith(title),
            expected,
          );
        }
        if (path === "/reference" && (width === 390 || width === 1440)) {
          await page.evaluate(() => window.scrollTo(0, 400));
          const trigger = header.locator('[data-nav-group="explore"]');
          const initial = await page.evaluate(() => scrollY);
          assert(initial > 0, "scrolled fixture");
          for (const close of ["trigger", "outside", "keyboard"]) {
            const triggerBox = await trigger.boundingBox();
            const tap = () =>
              page.mouse.click(
                triggerBox.x + triggerBox.width / 2,
                triggerBox.y + triggerBox.height / 2,
              );
            await tap();
            const menu = page.getByRole("menu");
            await menu.waitFor();
            if (close === "trigger") await tap();
            else if (close === "outside") await page.mouse.click(8, 600);
            else await page.keyboard.press("Escape");
            await menu.waitFor({ state: "hidden" });
            await page.waitForFunction(() =>
              document.activeElement?.matches('[data-nav-group="explore"]'),
            );
            assert.equal(
              await page.evaluate(() => scrollY),
              initial,
              `navigation close with ${close} preserves scroll`,
            );
          }
        }
        if (path === "/") {
          await auditDestinations(page, header, locale, width);
          if (width === 1440) {
            for (const boundary of [639, 640, 1023, 1024, 1279, 1280]) {
              await page.setViewportSize({ width: boundary, height: 950 });
              await auditDestinations(page, header, locale, boundary);
            }
            await page.setViewportSize({ width, height: 950 });
          }
        }
        if (width === 1440 && (path === "/planning" || path === "/calendar")) {
          for (const boundary of path === "/planning"
            ? [1023, 1024]
            : [1279, 1280]) {
            await page.setViewportSize({ width: boundary, height: 950 });
            await assertCurrentDestination(page, header, path, group, boundary);
          }
          await page.setViewportSize({ width, height: 950 });
        }
        assert(
          await header.evaluate(
            (node) => node.scrollWidth <= node.clientWidth + 1,
          ),
          `${locale}/${width}/${path}: header overflow`,
        );
        for (const node of await header
          .locator("a:visible, button:visible")
          .all()) {
          const b = await node.boundingBox();
          assert(
            b.x >= -1 && b.x + b.width <= width + 1,
            `${locale}/${width}/${path}: clipped navigation`,
          );
        }
        const selectedGroup = await assertCurrentDestination(
          page,
          header,
          path,
          group,
          width,
        );
        if (selectedGroup) {
          const trigger = header.locator(`[data-nav-group="${selectedGroup}"]`);
          assert.equal(await trigger.getAttribute("aria-current"), "true");
          await trigger.click();
          const menu = page.getByRole("menu");
          await menu.waitFor();
          assert.equal(
            await menu
              .locator('[aria-current="page"]')
              .getAttribute("data-nav-page"),
            selected,
          );
          const b = await menu.boundingBox();
          assert(b.x >= 0 && b.x + b.width <= width + 1);
          if (
            path === "/rmp" ||
            path === "/methodology" ||
            path === "/timetable"
          )
            await page.screenshot({
              path: `${output}/${selected}-${locale}-${width}.png`,
            });
          await page.keyboard.press("Escape");
          await trigger.focus();
          await page.waitForFunction(
            (group) =>
              getComputedStyle(
                document.querySelector(`[data-nav-group="${group}"]`),
              ).outlineWidth === "2px",
            group,
          );
          const focus = await trigger.evaluate((node) => {
            const s = getComputedStyle(node);
            return {
              outline: s.outlineWidth,
              shadow: s.boxShadow,
              color: s.outlineColor,
            };
          });
          assert.equal(focus.outline, "2px");
          assert.equal(focus.shadow, "none");
          assert.notEqual(focus.color, "rgba(0, 0, 0, 0)");
          assert.notEqual(focus.color, "transparent");
          await page.keyboard.press("ArrowDown");
          await menu.waitFor();
          await page.keyboard.press("Escape");
        }
        if (path === "/rmp") {
          const campus = page.getByRole("combobox", {
            name: locale === "zh" ? "校区" : "Campus",
            exact: true,
          });
          await campus.click();
          if (width === 390)
            await page.screenshot({
              path: `${output}/select-${locale}-${width}.png`,
            });
          await page
            .locator('[role="option"][data-choice-value="MNS"]')
            .click();
          await page
            .getByRole("button", {
              name: locale === "zh" ? "搜索" : "Search",
              exact: true,
            })
            .click();
          await page.waitForURL(
            (url) => url.searchParams.get("campus") === "MNS",
            { waitUntil: "domcontentloaded" },
          );
          assert.equal(new URL(page.url()).searchParams.get("campus"), "MNS");
        }
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  for (const locale of ["en", "zh"]) await checkAdministrator(locale);
  console.log(
    "Navigation: 20 routes, bilingual 320/360/390/768/1440px and 639/640/1023/1024/1279/1280 boundaries, unique primary/menu destinations, responsive current routes, keyboard menus, focus restoration, bounded popovers and custom-select form submission passed",
  );
} catch (error) {
  await active?.screenshot({ path: `${output}/failure.png` }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
