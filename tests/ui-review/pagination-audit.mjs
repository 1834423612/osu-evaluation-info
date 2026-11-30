import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { date, fixtureResponse, isolate } from "./fixtures.mjs";
import { profile, reviews } from "./catalog-fixtures.mjs";
import { inventoryControls } from "./control-inventory.mjs";
import { localOrigin } from "./routes.mjs";
const [source, directory] = process.argv.slice(2);
const origin = localOrigin(source),
  root = resolve(directory);
await mkdir(root, { recursive: false });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const results = [];
const pageSlice = (array, index, size) =>
  array.slice((index - 1) * size, index * size);
function series(n, make) {
  return Array.from({ length: n }, (_, i) => make(i + 1));
}
const people = series(49, (i) => ({
  ...profile,
  id: String(1000 + i),
  name: "Library person " + i,
}));
const comments = series(25, (i) => ({
  ...reviews[(i - 1) % reviews.length],
  id: String(i),
  comment: "Fixture review " + i + ".",
}));
const users = series(51, (i) => ({
  id: "account-" + i,
  name: "Account person " + i,
  email: "review" + i + "@example.test",
  verified: true,
  admin: false,
}));
const audit = series(51, (i) => ({
  id: String(i),
  userId: "account-" + i,
  action: "grant",
  actor: "Review administrator",
  createdAt: date,
  reason: "Audit reason " + i + ".",
}));
const adminRow = fixtureResponse(new URL("/api/admin/rmp", origin), "admin-rmp")
  .json.items[0];
const reconciliations = series(61, (i) => ({
  ...adminRow,
  professorId: String(3000 + i),
  name: "Queue person " + i,
  professorName: "Queue person " + i,
  token: "TOKEN" + i,
}));
const cases = [
  {
    name: "rmp",
    path: "/rmp",
    api: "/api/rmp/professors",
    role: "link",
    size: 24,
    marker: (i) => "Library person " + i,
  },
  {
    name: "rmp-profile",
    path: "/rmp/123",
    api: "/api/rmp/professors/123",
    role: "link",
    size: 12,
    marker: (i) => "Fixture review " + i + ".",
  },
  {
    name: "admin-users",
    path: "/admin/users",
    api: "/api/admin/users",
    role: "button",
    size: 25,
    marker: (i) => "review" + i + "@example.test",
  },
  {
    name: "admin-audit",
    path: "/admin/users",
    api: "/api/admin/users",
    role: "button",
    size: 25,
    marker: (i) => "Audit reason " + i + ".",
  },
  {
    name: "admin-rmp",
    path: "/admin/rmp",
    api: "/api/admin/rmp",
    role: "button",
    size: 30,
    marker: (i) => "TOKEN" + i,
  },
];
try {
  for (const c of cases)
    for (const width of [390, 1440]) {
      const run = {
          name: c.name,
          width,
          revision: process.env.REVIEW_REVISION,
          steps: [],
          errors: [],
        },
        missing = new Set();
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        timezoneId: "America/New_York",
        locale: "en-US",
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      try {
        await isolate(ctx, origin, c.name, "en", missing);
        await ctx.route(
          (url) => url.origin === origin && url.pathname === c.api,
          async (route) => {
            const url = new URL(route.request().url()),
              p = url.searchParams,
              offset = Number(p.get("offset") ?? 0),
              page = Number(p.get("page") ?? 1);
            let json;
            if (c.name === "rmp") {
              json = {
                profiles: people.slice(offset, offset + 24),
                total: people.length,
                nextOffset: offset + 24 < people.length ? offset + 24 : null,
              };
            } else if (c.name === "rmp-profile") {
              json = {
                ...fixtureResponse(url, c.name).json,
                reviews: comments.slice(offset, offset + 12),
                total: comments.length,
                nextOffset: offset + 12 < comments.length ? offset + 12 : null,
              };
            } else if (c.name === "admin-rmp") {
              if (p.has("access")) return route.fallback();
              json = {
                ...fixtureResponse(url, c.name).json,
                items: pageSlice(reconciliations, page, 30),
                page,
                total: reconciliations.length,
              };
            } else {
              json = {
                ...fixtureResponse(url, "admin-users").json,
                items: pageSlice(users, page, 25),
                page,
                total: users.length,
                audit: pageSlice(audit, Number(p.get("auditPage") ?? 1), 25),
              };
            }
            return route.fulfill({ json });
          },
        );
        const page = await ctx.newPage();
        await page.clock.setFixedTime(new Date(date));
        page.on("pageerror", (e) => run.errors.push(e.message));
        await page.goto(origin + c.path, { waitUntil: "load" });
        const next = page.getByRole(c.role, {
          name: c.name === "admin-audit" ? "Next audit page" : "Next",
          exact: true,
        });
        const prev = page.getByRole(c.role, {
          name: c.name === "admin-audit" ? "Previous audit page" : "Previous",
          exact: true,
        });
        for (const [index, n] of [1, 2, 3, 2, 1].entries()) {
          if (index) await (index < 3 ? next : prev).click({ timeout: 4000 });
          await page
            .getByText(c.marker(1 + (n - 1) * c.size), { exact: true })
            .first()
            .waitFor({ timeout: 5000 });
          const terminal = n === 1 ? prev : n === 3 ? next : null;
          if (terminal)
            assert(
              (await terminal.count()) === 0 || !(await terminal.isEnabled()),
            );
          const shot = c.name + "-" + width + "-" + index + ".png";
          await page.screenshot({
            path: join(root, shot),
            animations: "disabled",
          });
          run.steps.push({
            page: n,
            screenshot: shot,
            controls: await page.evaluate(inventoryControls),
          });
        }
      } catch (e) {
        run.errors.push(e.message.split("\n")[0]);
      } finally {
        run.unconfigured = [...missing];
        await ctx.close();
        results.push(run);
        await writeFile(join(root, "results.json"), JSON.stringify(results));
        console.log(c.name, width, run.steps.length, run.errors.join("; "));
      }
    }
} finally {
  await browser.close();
}
if (results.some((r) => r.errors.length || r.steps.length !== 5))
  process.exitCode = 1;
