import { isolate, date } from "./fixtures.mjs";
import { routes, states, localOrigin } from "./routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const [
  base = "http://localhost:3000",
  name = "home",
  locale = "en",
  width = "1440",
] = process.argv.slice(2);
const entry = [...routes, ...states].find(([id]) => id === name);
if (!entry)
  throw Error("Choose a route: " + routes.map(([id]) => id).join(", "));
const origin = localOrigin(base);
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
try {
  const context = await browser.newContext({
    viewport: { width: Number(width), height: Number(width) < 768 ? 844 : 900 },
    locale: locale === "zh" ? "zh-CN" : "en-US",
    timezoneId: "America/New_York",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await isolate(context, origin, name, locale, new Set());
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(date));
  await page.goto(origin + entry[1]);
  console.log("Close the preview window to exit.");
  await page.waitForEvent("close", { timeout: 0 });
} finally {
  await browser.close();
}
