import assert from "node:assert/strict";
import { methodology as en } from "../../src/content/methodology/en.ts";
import { methodology as zh } from "../../src/content/methodology/zh.ts";

const requested = [
  ["c995479e", "SU2019–AU2024"],
  ["2cf72a17", "SP2025"],
  ["b857eb39", "SU2025"],
  ["71e861cb", "AU2025"],
  ["36e4d3bb", "SP2026"],
  ["43eeb95c", "SU2026"],
];

// The published copy and rendered anchors must agree in each language.
for (const content of [en, zh]) {
  const section = content.sections.find((s) => s.id === "grade-distributions");
  assert(section, "No grade distribution methodology");
  for (const [id, range] of requested) {
    const matching = section.links.filter(
      (link) =>
        link.href === "https://foia.grades.llc/schools/osu/requests/" + id,
    );
    assert.equal(matching.length, 1);
    assert(matching[0].label.includes(range));
    if (id === "c995479e") assert(matching[0].label.includes("SP2022–AU2024"));
  }
  assert(
    section.links.some((link) => link.href === "https://grades.llc/terms"),
  );
}

export async function verifyMethodology(page, base, t) {
  await page.goto(base + "/methodology#grade-distributions", {
    waitUntil: "load",
  });
  const section = page.locator("#grade-distributions");
  await section.waitFor();
  await section
    .getByRole("heading", {
      name: t("How to read grade distributions", "如何阅读成绩分布？"),
      exact: true,
    })
    .waitFor();
  assert.match(await section.innerText(), /The Ohio State University/);
  assert.match(await section.innerText(), /Grades LLC/);
  for (const [id, range] of requested) {
    const link = section.locator(
      'a[href="https://foia.grades.llc/schools/osu/requests/' + id + '"]',
    );
    assert.equal(await link.count(), 1);
    assert((await link.innerText()).includes(range));
    assert.match(await link.getAttribute("rel"), /noreferrer/);
  }
}
