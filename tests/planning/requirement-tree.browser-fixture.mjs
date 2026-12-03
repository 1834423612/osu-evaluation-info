import assert from "node:assert/strict";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  serializePlan,
} from "../../src/lib/planning/model.ts";

export async function checkRequirementTree(page) {
  const screenshotStyle =
    "nextjs-portal, [data-debug-tools], [data-language-notice] {visibility:hidden !important}";
  async function capturePanel(panel, name) {
    // Capture the component in document coordinates without scrolling it under the sticky toolbar.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.mouse.move(0, 0);
    const clip = await panel.boundingBox();
    assert.ok(clip);
    await page.screenshot({
      path: "/tmp/planning-evidence/" + name + ".png",
      fullPage: true,
      clip,
      style: screenshotStyle,
    });
  }
  const plan = emptyPlan();
  for (const mode of ["planned", "official"]) {
    const documentId = "audit-" + mode;
    const programId = "science-" + mode;
    plan.documents.push({
      id: documentId,
      source: "expanded-audit",
      auditMode: mode,
      pdfOrigin: "export",
      catalogTerm: null,
    });
    plan.programs.push({
      id: programId,
      documentId,
      title:
        mode === "planned" ? "Computer Science - CSE" : "Mathematics - MATH",
      code: mode === "planned" ? "CSE" : "MATH",
      declaration: "declared",
      appliedVersion: "AU2026",
      catalogTerm: "Autumn2026",
      remainingCredits: null,
    });
    const rule = (id, parentId, title, kind, status, alternatives = []) => ({
      id: id + "-" + mode,
      parentId: parentId && parentId + "-" + mode,
      programId,
      documentId,
      title,
      kind,
      reportedStatus: status,
      alternatives,
      page: 1,
      minimumCredits: null,
      minimumCourses: null,
    });
    plan.requirements.push(
      rule("core", null, "Core studies", "all", "remaining"),
      rule("math", "core", "Mathematics sequence", "any", "remaining"),
      rule("calculus", "math", "Calculus", "courses", "remaining", [
        { subject: "MATH", number: "1151" },
      ]),
      rule("writing", "core", "Writing", "courses", "completed"),
    );
  }
  plan.programs.push({
    ...plan.programs[0],
    id: "statistics-planned",
    title: "Statistics - STAT",
    code: "STAT",
  });
  plan.requirements.push({
    ...plan.requirements[2],
    programId: "statistics-planned",
    id: "statistics-core",
    parentId: null,
    title: "Statistics core",
    alternatives: [{ subject: "STAT", number: "3201" }],
  });
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: PLAN_STORAGE_KEY,
    value: serializePlan(plan),
  });
  await page.reload();
  await page.getByText("Saved on this device", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  const panel = page
    .getByRole("region", { name: "Degree requirements" })
    .and(page.locator("section:not([data-compact])"));
  await panel
    .getByRole("heading", { name: "Computer Science", exact: true })
    .waitFor();
  await capturePanel(panel, "requirements-desktop-en");
  const programs = panel.getByRole("combobox", { name: /^Program/ });
  await programs.selectOption({ label: "Statistics - STAT" });
  await panel.getByRole("button", { name: /^Statistics core/ }).waitFor();
  await programs.selectOption({ label: "Computer Science - CSE" });
  const root = panel.getByRole("button", { name: /^Core studies/ });
  const math = panel.getByRole("button", { name: /^Mathematics sequence/ });
  const calculus = panel.getByRole("button", { name: /^Calculus/ });
  // Compare resolved colors so a missing Tailwind rule cannot silently fall back to transparent.
  const palette = await root.evaluate((button) => {
    const panel = button.closest("section");
    const header = panel.querySelector("header");
    const folder = button.firstElementChild;
    const sample = document.createElement("span");
    sample.style.transition = "none";
    panel.append(sample);
    const color = (value) => {
      sample.style.backgroundColor = value;
      return getComputedStyle(sample).backgroundColor;
    };
    try {
      return [
        [
          getComputedStyle(header).backgroundColor,
          color("color-mix(in srgb, var(--positive) 5%, var(--surface))"),
        ],
        [
          getComputedStyle(button).backgroundColor,
          color("color-mix(in srgb, var(--positive) 7%, var(--surface))"),
        ],
        [
          getComputedStyle(button).borderTopColor,
          color("color-mix(in srgb, var(--positive) 30%, var(--line))"),
        ],
        [
          getComputedStyle(folder).backgroundColor,
          color("color-mix(in srgb, var(--positive) 13%, var(--surface))"),
        ],
        [getComputedStyle(folder).color, color("var(--positive)")],
      ];
    } finally {
      sample.remove();
    }
  });
  assert.deepEqual(
    palette.map(([actual]) => actual),
    palette.map(([, expected]) => expected),
  );
  await panel.getByRole("button", { name: "Collapse all" }).click();
  await root.focus();
  await root.press("ArrowRight");
  await root.press("ArrowRight");
  assert.equal(
    await math.evaluate((node) => node === document.activeElement),
    true,
  );
  await math.press("ArrowRight");
  await math.press("ArrowRight");
  assert.equal(
    await calculus.evaluate((node) => node === document.activeElement),
    true,
  );
  const search = panel.getByRole("searchbox", {
    name: "Find a requirement or course",
  });
  await search.fill("math1151");
  await panel.getByRole("button", { name: "MATH 1151", exact: true }).waitFor();
  assert.equal(await root.getAttribute("aria-expanded"), "true");
  assert.equal(
    await panel.getByRole("button", { name: /^Writing/ }).count(),
    0,
  );
  await search.fill("no such subject");
  await panel.getByText("No matching requirements").waitFor();
  await panel.getByRole("button", { name: "Show all requirements" }).click();
  await panel.getByRole("button", { name: "Completed 1" }).click();
  await panel.getByRole("button", { name: /^Writing/ }).waitFor();
  assert.equal(await calculus.count(), 0);
  await panel.getByRole("button", { name: "Official", exact: true }).click();
  await panel
    .getByRole("heading", { name: "Mathematics", exact: true })
    .waitFor();
  assert.equal(await search.inputValue(), "");
  await page.setViewportSize({ width: 320, height: 900 });
  await panel.getByRole("button", { name: /Status breakdown/ }).click();
  await panel.getByRole("button", { name: "Remaining 1" }).click();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await search.fill("ＭＡＴＨ１１５１");
  await panel.getByRole("button", { name: /^Add to plan MATH 1151/ }).click();
  await page.waitForFunction((key) => {
    const plan = JSON.parse(localStorage.getItem(key));
    return plan.allocations.some(
      (item) => item.requirementId === "calculus-official" && item.confirmed,
    );
  }, PLAN_STORAGE_KEY);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await panel.getByRole("button", { name: "Official", exact: true }).click();
  await search.fill("MATH1151");
  await panel.getByText(/In plan · /).waitFor();
  assert.match(await calculus.innerText(), /BDP Remaining/);
  assert.equal(
    await panel.getByRole("button", { name: /^Add to plan MATH 1151/ }).count(),
    0,
  );
  await page
    .getByRole("button", { name: "Switch to Chinese", exact: true })
    .click();
  await page.setViewportSize({ width: 320, height: 900 });
  const chinese = page.getByRole("region", { name: "学业要求", exact: true });
  await chinese.getByRole("searchbox", { name: "查找要求或课程" }).fill("");
  await chinese.getByRole("button", { name: /状态分布/ }).click();
  await chinese.getByRole("button", { name: "待完成 1" }).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await capturePanel(chinese, "requirements-mobile-zh");
}
