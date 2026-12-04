import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = process.env.PEOPLE_TEST_BASE_URL ?? "http://127.0.0.1:3000";
const live = process.env.PEOPLE_EVIDENCE_LIVE === "1";
const output = process.env.PEOPLE_TEST_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const names = {
  "gramila.1": "Thomas Gramila",
  "osman.1": "Alan Osman",
  "noarchive.999999": "Test Instructor",
};
const source = "https://physics.osu.edu/people/gramila.1";
const archive =
  "https://web.archive.org/web/20120721072238/http://economics.osu.edu/directory";
const day = new Date().toISOString().slice(0, 10);
const current = {
  name: names["gramila.1"],
  kind: "department_directory",
  title: "Emeritus Professor",
  organization: "Department of Physics",
  url: source,
  archive: null,
  observed: day,
  verified: day,
};
const historical = {
  name: names["osman.1"],
  kind: "archived_directory",
  title: "Senior Lecturer",
  organization: "Department of Economics",
  url: "http://economics.osu.edu/directory",
  archive,
  observed: "2012-07-21",
  verified: day,
};
const terms = ["Spring 2024", "Autumn 2023", "Spring 2023", "Autumn 2022"];
const zhTerms = ["2024 春季", "2023 秋季", "2023 春季", "2022 秋季"];
const teaching = terms.map((term) => ({
  ...current,
  kind: "official_teaching",
  title: null,
  organization: null,
  campus: "COL",
  course: "PHYSICS4700",
  term,
  observed: null,
  url: null,
}));
const entries = {
  "gramila.1": [current, ...teaching],
  "osman.1": [historical],
  "noarchive.999999": [],
};

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
try {
  for (const [locale, width] of [
    ["en", 1440],
    ["zh", 390],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 980 },
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: "reduce",
    });
    const errors = [];
    try {
      await ctx.addInitScript(
        ({ locale, names }) => {
          localStorage.setItem("course-atlas:locale:v1", locale);
          localStorage.setItem("course-atlas:translation-guide:v1", "done");
          localStorage.setItem(
            "course-atlas:saved-instructors:v1",
            JSON.stringify(
              Object.entries(names).map(([id, name]) => ({
                id,
                name,
                email: id + "@osu.edu",
                courses: [],
                savedAt: new Date().toISOString(),
              })),
            ),
          );
        },
        { locale, names },
      );
      // Verify the user's click opens the exact attributed source without requiring the archive to be online.
      for (const url of [source, archive])
        await ctx.route(url, (route) =>
          route.fulfill({ body: "Source destination" }),
        );
      const page = await ctx.newPage();
      page.on("pageerror", (err) => errors.push(err.message));
      let failure = null;
      await page.route("**/api/**", async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/api/people/evidence") {
          const account = url.searchParams.get("account");
          if (account === "osman.1" && failure === "bad-status")
            return route.fulfill({
              status: 503,
              json: { error: "Unavailable" },
            });
          if (account === "osman.1" && failure === "bad-payload")
            return route.fulfill({ json: {} });
          if (live) return route.continue();
          return route.fulfill({
            json: { entries: entries[account] ?? [], nextOffset: null },
          });
        }
        if (url.pathname === "/api/people/lookup") {
          const { term } = route.request().postDataJSON();
          if (live && (term === "gramila.1" || term === "osman.1"))
            return route.continue();
          const matched = term === "gramila.1";
          return route.fulfill({
            json: {
              status: "available",
              source: matched ? "department-profile" : "osu-search",
              ...(matched ? { sourceUrl: source } : {}),
              cache: "database",
              verifiedAt: new Date().toISOString(),
              results: matched
                ? [
                    {
                      name: current.name,
                      roles: ["professor", "employee"],
                      appointments: [
                        {
                          title: current.title,
                          organization: current.organization,
                        },
                      ],
                    },
                  ]
                : [],
            },
          });
        }
        if (url.pathname === "/api/auth/get-session")
          return route.fulfill({ json: null });
        if (url.pathname === "/api/account/access")
          return route.fulfill({
            json: {
              admin: false,
              development: false,
              accountId: null,
              expiresAt: null,
            },
          });
        if (url.pathname === "/api/build-info") return route.continue();
        return route.fulfill({
          json: {
            status: "no-data",
            results: [],
            summaries: {},
            source: {},
            data: [],
          },
        });
      });
      await page.goto(base + "/saved", { waitUntil: "domcontentloaded" });
      const popup = page.locator("[data-directory-popover]");
      const trigger = (account) =>
        page
          .locator("article")
          .filter({ hasText: names[account] })
          .locator("[data-directory-role-trigger]");
      const open = async (account) => {
        const received = page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname === "/api/people/evidence" &&
            new URL(r.url()).searchParams.get("account") === account,
        );
        await trigger(account).click();
        await received;
        await popup.waitFor();
      };
      const clickSource = async (link, destination) => {
        assert.equal(await link.getAttribute("href"), destination);
        const opened = ctx.waitForEvent("page");
        await link.click();
        const external = await opened;
        await external.waitForURL(destination);
        await external.close();
      };
      const close = async () => {
        await page.keyboard.press("Escape");
        await popup.waitFor({ state: "hidden" });
      };
      await open("gramila.1");
      await popup.getByText("Emeritus Professor", { exact: true }).waitFor();
      assert.equal(
        await trigger("gramila.1").getAttribute("data-role"),
        "emeritus",
      );
      const evidence = popup.locator("section").filter({
        has: page.getByRole("heading", {
          name:
            locale === "en"
              ? "Documented appointments and teaching"
              : "有据可查的人员资料",
        }),
      });
      const courseRows = evidence
        .getByRole("listitem")
        .filter({ hasText: "PHYSICS4700" });
      assert.equal(await courseRows.count(), 4);
      for (const term of locale === "zh" ? zhTerms : terms)
        assert.equal(await courseRows.filter({ hasText: term }).count(), 1);
      await clickSource(
        evidence.getByRole("link", {
          name: locale === "en" ? "Department directory" : "院系名册",
        }),
        source,
      );
      if (output)
        await page.screenshot({ path: output + "/current-" + width + ".png" });
      await close();
      failure = "bad-status";
      await open("osman.1");
      const retry = popup.getByRole("button", {
        name: locale === "en" ? "Retry" : "重试",
        exact: true,
      });
      await retry.waitFor();
      failure = "bad-payload";
      const malformed = page.waitForResponse((r) =>
        r.url().includes("/api/people/evidence"),
      );
      await retry.click();
      await malformed;
      await retry.waitFor();
      failure = null;
      await retry.click();
      await evidence
        .getByRole("link", {
          name: locale === "en" ? "Archived directory" : "历史名册",
        })
        .waitFor();
      const historyRow = evidence
        .getByRole("listitem")
        .filter({ hasText: "Senior Lecturer" });
      assert.match(await historyRow.innerText(), /2012-07-21/);
      assert.equal(
        await popup.getByText("Senior Lecturer", { exact: true }).count(),
        0,
      );
      assert.doesNotMatch(
        (await trigger("osman.1").getAttribute("title")) ?? "",
        /Senior Lecturer/,
      );
      await clickSource(historyRow.getByRole("link"), archive);
      if (output)
        await page.screenshot({ path: output + "/archived-" + width + ".png" });
      await close();
      await open("noarchive.999999");
      await popup
        .getByRole("status")
        .filter({ hasText: /Loading records|正在读取资料/ })
        .waitFor({ state: "hidden" });
      assert.equal(await evidence.count(), 0);
      assert.equal(await retry.count(), 0);
      await close();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        ),
        false,
      );
      assert.deepEqual(errors, []);
      console.log(
        locale,
        width,
        live ? "live evidence" : "fixtures",
        "current, archive, empty, retry and links passed",
      );
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
