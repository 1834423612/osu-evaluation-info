import assert from "node:assert/strict";

export async function studyTab(page, name) {
  const tab = page.locator('[data-study-tab="' + name + '"]');
  await tab.waitFor({ timeout: 60000 });
  if ((await tab.getAttribute("aria-selected")) !== "true")
    await tab.press("Enter");
  const panel = await tab.getAttribute("aria-controls");
  assert(panel, "A study tab must identify its panel");
  await page.locator('[role="tabpanel"][id="' + panel + '"]:visible').waitFor();
  assert.equal(await tab.getAttribute("aria-selected"), "true");
}

// The result mounts one pair at a time. Navigate with the public load bars
// and scope every observation to one semester so adjacent rows never double-count.
export async function readStudyTerms(page, inspect) {
  await studyTab(page, "terms");
  const bars = page.locator("[data-floating-obstacle][role=group] > button");
  await bars.first().waitFor();
  const count = await bars.count();
  const values = [];
  for (let i = 0; i < count; i++) {
    await bars.nth(i).press("Enter");
    const section = page.locator('[data-term-index="' + i + '"]');
    await page.locator('[data-term-index="' + i + '"]:focus').waitFor();
    assert.equal(await bars.nth(i).getAttribute("aria-pressed"), "true");
    assert.equal(
      await section.getAttribute("id"),
      await bars.nth(i).getAttribute("aria-controls"),
    );
    assert.equal(
      await page.locator("[data-term-index]").count(),
      Math.min(2, count - (i - (i % 2))),
    );
    values.push(await inspect(section, i));
  }
  assert.equal(values.length, count);
  return values;
}
export async function findStudyItem(page, item) {
  await studyTab(page, "terms");
  const bars = page.locator("[data-floating-obstacle][role=group] > button");
  await bars.first().waitFor();
  for (let i = 0; i < (await bars.count()); i += 2) {
    await bars.nth(i).press("Enter");
    await page.locator('[data-term-index="' + i + '"]:focus').waitFor();
    if (await item.isVisible()) return;
  }
  assert.fail("Not found across the complete schedule: " + item);
}
