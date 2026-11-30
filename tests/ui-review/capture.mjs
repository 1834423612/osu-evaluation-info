import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { fixtureMarker } from "./ready.mjs";
import { date, isolate } from "./fixtures.mjs";
import { routes, states, highRisk, localOrigin } from "./routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const [source, output, mode = "screens", only = ""] = process.argv.slice(2);
if (
  !source ||
  !output ||
  !["screens", "matrix", "states", "flows"].includes(mode)
)
  throw Error(
    "Usage: node capture.mjs LOCAL_URL NEW_DIRECTORY [screens|matrix|states|flows] [route,...]",
  );
const saveImages = mode !== "matrix" || process.env.REVIEW_MATRIX_IMAGES === "1";
const origin = localOrigin(source),
  root = resolve(output);
await mkdir(root, { recursive: false });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
const fixtureHash = createHash("sha256");
for (const file of [
  "./fixtures.mjs",
  "./catalog-fixtures.mjs",
  "./routes.mjs",
  "../user-data/fixtures.mjs",
]) {
  fixtureHash
    .update(file)
    .update(await readFile(new URL(file, import.meta.url)));
}
await writeFile(
  join(root, "run.json"),
  JSON.stringify(
    {
      origin,
      mode,
      saveImages,
      revision: process.env.REVIEW_REVISION ?? null,
      browser: browser.version(),
      fixedTime: date,
      timezone: "America/New_York",
      fixtureSha256: fixtureHash.digest("hex"),
    },
    null,
    2,
  ),
);
const rows = [],
  jobs = [];
for (const entry of mode === "states" ? states : routes) {
  const [name] = entry;
  if (
    mode === "flows" &&
    ![
      "planning-share",
      "calendar-shared",
      "share-preview",
      "transfer-receive",
    ].includes(name)
  )
    continue;
  if (only && !only.split(",").includes(name)) continue;
  const widths =
    mode === "matrix"
      ? new Set([320, 360, 600, 768, 844, 1024, 1920])
      : new Set([390, 1440]);
  if (mode === "matrix" && highRisk.includes(name)) {
    for (const width of [639, 640, 641, 767, 769, 1023, 1025, 720])
      widths.add(width);
    if (name === "home")
      for (const width of [539, 540, 541, 542]) widths.add(width);
    if (name === "calendar")
      for (const width of [799, 800, 801]) widths.add(width);
  }
  for (const width of widths) {
    const locales = mode === "screens" ? ["en"] : ["zh", "en"];
    for (const locale of locales)
      jobs.push({
        entry,
        width,
        height:
          width === 844
            ? 390
            : mode === "matrix" && width === 720
              ? 450
              : width < 768
                ? 844
                : 900,
        locale,
      });
  }
}
async function run({
  entry: [name, path, routeExpected],
  width,
  height,
  locale,
}) {
  const expected = fixtureMarker(name, routeExpected);
  const record = {
    name,
    path: path.split("#")[0],
    width,
    height,
    locale,
    unconfigured: [],
    errors: [],
    issues: [],
  };
  const unhandled = new Set(),
    context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: mode === "matrix" && width === 720 ? 2 : 1,
      timezoneId: "America/New_York",
      locale: locale === "zh" ? "zh-CN" : "en-US",
      hasTouch: width < 700,
      serviceWorkers: "block",
      reducedMotion: "reduce",
      colorScheme: "light",
    });
  try {
    await isolate(
      context,
      origin,
      mode === "flows" && name === "planning-share" ? "account" : name,
      locale,
      unhandled,
    );
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(date));
    page.on("pageerror", (error) => record.errors.push(error.message));
    const response = await page.goto(origin + path, {
      timeout: 90000,
      waitUntil: "load",
    });
    record.status = response?.status();
    if (record.status !== (name === "not-found" ? 404 : 200))
      record.issues.push("Unexpected document status");
    if (["transfer-receive", "transfer-claimed"].includes(name))
      await page
        .getByRole("button", { name: /Receive favorites|接收收藏/ })
        .click({ timeout: 10000 });
    await page.locator("main").first().waitFor({ timeout: 12000 });
    if (expected)
      try {
        await page
          .getByText(expected, { exact: false })
          .filter({ visible: true })
          .first()
          .waitFor({ timeout: 8500 });
      } catch {
        record.issues.push("Missing expected content: " + expected);
      }
    if (mode === "flows") {
      if (name === "planning-share") {
        await page
          .getByRole("button", {
            name: /Save to my account|一键转存至我的账号/,
          })
          .click({ timeout: 12000 });
        const savedPlan = page.getByRole("link", { name: /Open my plan|打开我的方案/ });
        await savedPlan.waitFor();
        const inline = await savedPlan.evaluate((link) => {
          const range = document.createRange();
          range.selectNodeContents(link.firstChild);
          const label = range.getBoundingClientRect();
          const icon = link.querySelector("svg").getBoundingClientRect();
          return label.right <= icon.left + 1 && icon.top < label.bottom && label.top < icon.bottom;
        });
        if (!inline) record.issues.push("Saved plan link wraps the arrow below its label");
      } else if (name === "calendar-shared") {
        if (width >= 768) {
          const clock = page.locator(".ui-components-calendar-calendar-week-eventTime:visible").first();
          await clock.waitFor();
          const fits = await clock.evaluate((node) => {
            const time = node.getBoundingClientRect();
            const cell = node.closest(".ui-components-calendar-calendar-week-event").getBoundingClientRect();
            return node.scrollWidth <= node.clientWidth + 1 && time.bottom <= cell.bottom + 1 && time.right <= cell.right + 1;
          });
          if (!fits) record.issues.push("A visible time range extends beyond the week event");
        }
        const selection = page.getByRole("checkbox", { name: /Study group/ });
        if (!(await selection.isChecked())) await selection.click();
        await page
          .getByRole("button", {
            name: /Copy selected calendars|复制选中的日历/,
          })
          .click();
        await page.getByText(/Calendars copied|已复制日历/).waitFor();
      } else {
        await page
          .getByRole("button", { name: /Save selected|转存所选/ })
          .click();
        await page
          .getByText(
            name === "share-preview"
              ? /0 added · 4 already saved|0 项已转存 · 4 项已收藏/
              : /Transfer completed|转存已完成/,
          )
          .first()
          .waitFor();
      }
      record.completedAction = name;
    }
    await page.evaluate(() => document.fonts.ready);
    await page
      .waitForLoadState("networkidle", { timeout: 3500 })
      .catch(() => {});
    Object.assign(
      record,
      await page.evaluate(() => {
        const doc = document.documentElement,
          main = document.querySelector("main");
        const controls = [
          ...main.querySelectorAll(
            "button,a[href],input,select,textarea,[role=combobox]",
          ),
        ].filter(
          (el) => el.checkVisibility() && el.getBoundingClientRect().width,
        );
        const outside = controls
          .filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.left >= -1 && r.right <= innerWidth + 1) return false;
            for (let p = el.parentElement; p && p !== doc; p = p.parentElement)
              if (
                ["auto", "scroll", "hidden", "clip"].includes(
                  getComputedStyle(p).overflowX,
                )
              )
                return false;
            return true;
          })
          .map((el) => ({
            label: (el.innerText || el.getAttribute("aria-label") || el.tagName)
              .trim()
              .slice(0, 80),
            left: Math.round(el.getBoundingClientRect().left),
            right: Math.round(el.getBoundingClientRect().right),
          }));
        return {
          title: document.title,
          headings: [...main.querySelectorAll("h1,h2")]
            .slice(0, 8)
            .map((el) => el.innerText),
          documentWidth: doc.scrollWidth,
          pixelRatio: devicePixelRatio,
          headingBounds: [...main.querySelectorAll("h1,h2,h3")]
            .filter((el) => el.checkVisibility())
            .slice(0, 12)
            .map((el) => ({
              text: el.innerText.slice(0, 80),
              level: el.tagName,
              size: getComputedStyle(el).fontSize,
              width: Math.round(el.getBoundingClientRect().width),
            })),
          narrowTargets: controls.filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width < 24 || r.height < 24;
          }).length,
          outside,
          controlCount: controls.length,
        };
      }),
    );
    if (record.documentWidth > width + 1 || record.outside.length)
      record.issues.push("Horizontal overflow");
    if (saveImages) {
      record.file = name + "-" + locale + "-" + width + ".png";
      const bytes = await page.screenshot({
        path: join(root, record.file),
        animations: "disabled",
        timeout: 15000,
      });
      record.sha256 = createHash("sha256").update(bytes).digest("hex");
    }
    await page.keyboard.press("Tab");
    record.firstTab = await page.evaluate(() => {
      const el = document.activeElement,
        r = el.getBoundingClientRect();
      return {
        label: (el.getAttribute("aria-label") || el.textContent)
          .trim()
          .slice(0, 80),
        visible:
          el !== document.body &&
          r.width > 0 &&
          r.height > 0 &&
          r.left >= -1 &&
          r.right <= innerWidth + 1,
      };
    });
    if (!record.firstTab.visible)
      record.issues.push("Keyboard focus outside viewport");
  } catch (error) {
    record.issues.push(error.message);
  } finally {
    record.unconfigured = [...unhandled].sort();
    await context.close();
  }
  rows.push(record);
  await writeFile(
    join(root, name + "-" + locale + "-" + width + ".json"),
    JSON.stringify(record, null, 2),
  );
  console.log(
    name,
    width,
    locale,
    record.issues.join(" | "),
    record.errors.join(" | "),
  );
}
try {
  if (!jobs.length) throw Error("No matching route examples");
  await Promise.all(
    Array.from(
      { length: Number(process.env.REVIEW_WORKERS ?? 2) },
      async () => {
        while (jobs.length) await run(jobs.shift());
      },
    ),
  );
} finally {
  await browser.close();
  await writeFile(
    join(root, "manifest.json"),
    JSON.stringify(
      rows.sort(
        (a, b) =>
          a.name.localeCompare(b.name) ||
          a.width - b.width ||
          a.locale.localeCompare(b.locale),
      ),
      null,
      2,
    ),
  );
}
if (rows.some((r) => r.issues.length || r.errors.length)) process.exitCode = 1;
