import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { syntheticPdf } from "../planning/synthetic-pdf.mjs";
import { date, isolate, seedData } from "./fixtures.mjs";
import { fixtureMarker } from "./ready.mjs";
import { localOrigin, routes, states } from "./routes.mjs";

const [url, directory, subset = "files"] = process.argv.slice(2);
if (!["files", "masked"].includes(subset))
  throw Error("Unknown input audit subset");
const origin = localOrigin(url);
await mkdir(directory);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const results = [];
const json = (data) => ({
  name: "synthetic.json",
  mimeType: "application/json",
  buffer: Buffer.from(data),
});
const seed = seedData("en", "planning");
const cases = [
  {
    name: "calendar",
    accept: ".ics",
    file: {
      name: "schedule.ics",
      mimeType: "text/calendar",
      buffer: await readFile(
        new URL("../calendar/fixtures/schedule.ics", import.meta.url),
      ),
    },
    valid: /Calendar imported|Imported calendar|CSE 2111/i,
    invalid: /Could not read this calendar/i,
  },
  {
    name: "planning",
    accept: ".json",
    file: json(seed.planValue),
    valid: /^Restore planning backup$/i,
    invalid: /Invalid planning backup/i,
  },
  {
    name: "planning",
    accept: ".pdf",
    file: {
      name: "synthetic.pdf",
      mimeType: "application/pdf",
      buffer: syntheticPdf(),
    },
    valid: /report[s]? imported|plan is ready/i,
  },
  {
    name: "saved",
    accept: ".json",
    file: json(JSON.stringify(seed.snapshot)),
    valid: /^Close import$/i,
    invalid: /Invalid file/i,
  },
  {
    name: "diagnostics",
    accept: "image/jpeg",
    file: {
      name: "no-metadata.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from([255, 216, 255, 217]),
    },
    validSelector: '[data-probe="exif"] [data-status="available"]',
    invalidSelector: '[data-probe="exif"] [data-status="failed"]',
  },
  {
    name: "admin-rmp",
    accept: ".json",
    file: json(
      JSON.stringify({
        schemaVersion: 1,
        jobId: "12345678-1234-4234-8234-123456789abc",
        snapshotFingerprint: "a".repeat(64),
        sourceLabel: "Fixture suggestion",
        items: [
          {
            professorId: 123,
            campus: "COL",
            token: "1151",
            recordFingerprint: "b".repeat(64),
            expectedVersion: 0,
            action: "bind",
            courseKey: "MATH1151",
            reason: "Synthetic review",
            evidenceUrls: [],
            confidence: 0.5,
          },
        ],
      }),
    ),
    valid: /Imported as a pending proposal/i,
    invalid: /request failed/i,
  },
  { name: "account-guest", email: true },
  { name: "account", email: true },
];
try {
  for (const width of [390, 1440])
    for (const sample of subset === "masked"
      ? [
          { name: "account-guest", masked: true },
          { name: "account", masked: true },
        ]
      : cases) {
      const { name } = sample;
      const [, path, expected] = [...routes, ...states].find(
        (row) => row[0] === name,
      );
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        locale: "en-US",
        timezoneId: "America/New_York",
        serviceWorkers: "block",
      });
      const result = {
        name,
        width,
        accept: sample.accept,
        revision: process.env.REVIEW_REVISION,
        checks: [],
        unconfigured: [],
      };
      const missing = new Set();
      try {
        await isolate(context, origin, name, "en", missing);
        if (name === "account") {
          await context.route(origin + "/api/account/institution", (route) =>
            route.fulfill({
              json: {
                institution: {
                  verified: false,
                  email: null,
                  primary: false,
                  verifiedAt: null,
                },
                profile: {
                  display_name: "Alex Morgan",
                  show_name: false,
                  show_nickname: true,
                  show_email: false,
                },
              },
            }),
          );
        }
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date(date));
        await page.goto(origin + path);
        const marker = fixtureMarker(name, expected);
        if (marker)
          await page
            .getByText(marker, { exact: false })
            .filter({ visible: true })
            .first()
            .waitFor({ timeout: 7000 });
        if (sample.masked) {
          result.maskedLabels = [];
          const guest = name === "account-guest";
          const labels = guest
            ? ["Password", "New password"]
            : [
                "Current password (if set)",
                "New password · at least 8 characters",
              ];
          for (const [index, label] of labels.entries()) {
            if (guest && index)
              await page
                .getByRole("button", {
                  name: "Set or reset password",
                  exact: true,
                })
                .click();
            const field = page
              .locator(
                'input[autocomplete="' +
                  (index ? "new-password" : "current-password") +
                  '"]',
              )
              .filter({ visible: true })
              .first();
            assert.equal(await field.getAttribute("type"), "password");
            const value = "Synthetic form check 001";
            if (index) {
              await field.fill("x");
              assert.equal(
                await field.evaluate((el) => el.validity.tooShort),
                true,
              );
              result.checks.push(label + " enforces minimum length");
            }
            await field.fill(value);
            assert.equal(await field.inputValue(), value);
            assert.equal(await field.evaluate((el) => el.validity.valid), true);
            if (guest) {
              await page
                .getByRole("button", { name: "Show password", exact: true })
                .click();
              assert.equal(await field.getAttribute("type"), "text");
              await page
                .getByRole("button", { name: "Hide password", exact: true })
                .click();
              assert.equal(await field.getAttribute("type"), "password");
            }
            await field.fill("");
            assert.equal(await field.inputValue(), "");
            result.maskedLabels.push(label);
            result.checks.push(
              label + " accepts and clears a synthetic masked draft",
            );
          }
        } else if (sample.email) {
          const field = page
            .locator('input[type="email"]')
            .filter({ visible: true })
            .first();
          await field.fill("invalid", { timeout: 4000 });
          assert.equal(
            await field.evaluate((el) => el.validity.typeMismatch),
            true,
          );
          result.checks.push("invalid email rejected by native control");
          await field.fill("alex@example.test");
          assert.equal(await field.evaluate((el) => el.validity.valid), true);
          result.checks.push("synthetic address accepted by native control");
          await field.fill("");
          assert.equal(await field.inputValue(), "");
          result.checks.push("draft cleared");
        } else {
          const input = page
            .locator('input[type="file"][accept*="' + sample.accept + '"]')
            .first();
          await input.waitFor({ state: "attached", timeout: 4000 });
          await input.setInputFiles([]);
          assert.equal(await input.evaluate((el) => el.files.length), 0);
          result.checks.push("empty selection leaves no file");
          if (name === "diagnostics") {
            await page
              .getByRole("checkbox", { name: /Device & fingerprint probes/i })
              .check({ timeout: 3000 });
            await page
              .getByLabel("Find a probe", { exact: true })
              .fill("exif", { timeout: 3000 });
          }
          if (sample.invalid || sample.invalidSelector) {
            await input.setInputFiles({
              ...sample.file,
              buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 0x30),
            });
            await (
              sample.invalidSelector
                ? page.locator(sample.invalidSelector)
                : page.getByText(sample.invalid)
            )
              .filter({ visible: true })
              .first()
              .waitFor({ timeout: 5000 });
            result.checks.push("invalid sample shows validation feedback");
          }
          await input.setInputFiles(sample.file);
          await (
            sample.validSelector
              ? page.locator(sample.validSelector)
              : page.getByText(sample.valid)
          )
            .filter({ visible: true })
            .first()
            .waitFor({ timeout: sample.accept === ".pdf" ? 30000 : 6000 });
          result.checks.push("valid sample shows result");
          if (name === "saved") {
            await page
              .getByRole("button", { name: "Close import", exact: true })
              .click();
            result.checks.push("preview cancelled");
          }
          if (sample.name === "planning" && sample.accept === ".json") {
            const dialog = page.getByRole("dialog");
            await dialog
              .getByRole("button", { name: "Close", exact: true })
              .click({ timeout: 4000 });
            await dialog.waitFor({ state: "hidden" });
            result.checks.push("preview cancelled");
          }
        }
        await page.screenshot({
          path: join(
            directory,
            name +
              "-" +
              (
                sample.accept || (sample.masked ? "masked" : "email")
              ).replaceAll("/", "-") +
              "-" +
              width +
              ".png",
          ),
          animations: "disabled",
        });
      } catch (error) {
        result.error = error.message.split("\n")[0];
        const page = context.pages()[0];
        if (page)
          result.feedback = await page
            .locator("main")
            .innerText()
            .catch(() => "");
      } finally {
        await context.close();
        result.unconfigured = [...missing];
        results.push(result);
        await writeFile(
          join(directory, "results.json"),
          JSON.stringify(results, null, 2),
        );
        console.log(
          name,
          width,
          sample.accept || (sample.masked ? "masked" : "email"),
          result.checks.length,
          result.error || "",
        );
      }
    }
} finally {
  await browser.close();
}
