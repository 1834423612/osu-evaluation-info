import test from "node:test";
import assert from "node:assert/strict";
import { projectEducation } from "../../src/lib/planning/education-model.ts";
import { readEducation } from "../../src/lib/planning/education-http.ts";
const row = {
  key: "1.1",
  code: "CHEM 1208",
  role: "sequence",
  partner: "CHEM 1206",
  relation: "prior_course",
  flags: [],
  first: "1268",
  last: "1272",
  locator: "p.1",
};
const offering = {
  code: row.code,
  title: "Chemistry",
  career: "Undergraduate",
  active: "A",
  lo: "3",
  hi: "3",
  tags: ["F5"],
};
const check = (list, live, scope = "BA") =>
  projectEducation(list, live, {
    scope,
    term: "1272",
    campus: "COL",
    category: "F5",
  });
test("GE lookup separates printed windows, exact undergraduate offerings and observed category tags", () => {
  const [exact] = check([row], [offering]);
  assert.equal(exact.credits, 3);
  assert.equal(exact.tag, true);
  assert.equal(exact.window, "inside");
  assert.equal(exact.partner, row.partner);
  assert.equal(exact.partnerOffered, false);
  assert.equal(
    check([row], [offering, { ...offering, code: row.partner }])[0]
      .partnerOffered,
    true,
  );
  assert.equal(
    check([{ ...row, last: "1268" }], [offering])[0].window,
    "outside",
  );
  assert.equal(
    check([{ ...row, flags: ["unqualified_term_ambiguous"] }], [offering])[0]
      .window,
    "review",
  );
  for (const patch of [
    { code: "CHEM 1208.01" },
    { career: "Graduate" },
    { active: "I" },
  ])
    assert.equal(check([row], [{ ...offering, ...patch }])[0].credits, null);
  assert.equal(check([row], [offering, offering])[0].state, "ambiguous");
  assert.equal(check([row], [{ ...offering, hi: "5" }])[0].credits, null);
  assert.equal(check([row], [{ ...offering, tags: [] }])[0].tag, false);
  assert.equal(check([row], null)[0].tag, null);
  assert.equal(
    check([{ ...row, flags: ["title_match_only"] }], [offering])[0].credits,
    null,
  );
  assert.equal(
    check([{ ...row, code: null, role: "language_offered" }], [offering])[0]
      .state,
    "reference",
  );
});
test("university lookup never borrows ASC lists, inactive offerings or historic tags", () => {
  assert.equal(check([row], null, "UG").length, 0);
  assert.equal(check([row], [{ ...offering, tags: null }], "UG").length, 0);
  assert.equal(check([row], [{ ...offering, active: "I" }], "UG").length, 0);
  const [entry] = check([row], [offering], "UG");
  assert.equal(entry.role, "catalog");
  assert.equal(entry.partner, null);
});
test("education API rejects personal context, faculty scope and duplicates before opening the pool", async () => {
  const send = (q) =>
    readEducation(new Request("http://localhost/?" + q), () => {
      throw Error("do not expose");
    });
  const valid = "view=courses&scope=BA&term=1272&campus=COL&category=F5";
  for (const q of [
    "view=index&plan=secret",
    valid + "&term=1272",
    valid + "&student=x",
    valid.replace("BA", "faculty"),
    valid.replace("F5", "F9"),
    valid.replace("1272", "1273"),
    valid.replace("COL", "ALL"),
  ])
    assert.equal((await send(q)).status, 400);
  const res = await send(valid);
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await res.text(), /expose/);
});
