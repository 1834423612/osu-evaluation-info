import assert from "node:assert/strict";
import test from "node:test";
import { draftChecks } from "../../src/lib/lists/draft-review.ts";
import { equivalentContent } from "../../src/lib/lists/equivalence.ts";
import { listContentSchema, studySchema } from "../../src/lib/lists/model.ts";
import {
  listSections,
  assignToTerm,
  ordinaryItem,
  reorderTerm,
} from "../../src/lib/lists/sections.ts";

const math = {
  code: "MATH 1151",
  title: "Calculus",
  period: "1268",
  hours: 5,
  areas: ["F1"],
  requirement: "Placement",
  options: [],
  next: [],
  review: false,
};
const stat = {
  ...math,
  code: "STAT 4193",
  title: "Statistics",
  period: "1272",
  hours: 2,
};
const bio = { ...math, code: "BIOLOGY 1113", title: "Biology", hours: 4 };
const source = {
  id: crypto.randomUUID(),
  subject: "MATH",
  catalogNumber: "1151",
  title: "Calculus",
  term: "1258",
  campus: "MNS",
  classNumber: "987",
  note: "Start here",
  score: 5,
};
const study = studySchema.parse({
  program: "",
  campus: "COL",
  versionLabel: "",
  track: "",
  minimum: 0,
  assumptions: "",
  sources: [],
  versions: [
    {
      name: "Original",
      note: "",
      courses: [stat, math, bio],
      checks: [],
      gaps: [],
    },
    { name: "Light", note: "", courses: [bio], checks: [], gaps: [] },
  ],
});
const group = { id: crypto.randomUUID(), title: "Electives", items: [source] };
const content = listContentSchema.parse({
  title: "Study",
  description: "",
  major: "",
  career: "",
  year: "",
  term: "",
  session: "",
  cover: {
    kind: "icon",
    icon: "lucide:folder",
    color: "#ffffff",
    background: "#334455",
  },
  study,
  groups: [{ id: crypto.randomUUID(), title: "Later", items: [] }, group],
});

test("preview and public sections share a chronological view, hide placeholders, preserve repeats and drafts", () => {
  const copy = structuredClone(content);
  const sections = listSections(content, 0, "en");
  assert.deepEqual(
    sections.map((s) => s.period || s.title),
    ["1268", "1272", "Electives"],
  );
  assert.equal(sections[0].title, "Autumn 2026");
  assert.equal(sections[0].items.length, 2);
  assert.equal(sections[0].items[0].planned.hours, 5);
  assert.equal(sections[2].items[0].note, source.note);
  assert.equal(listSections(content, 1, "zh")[0].items.length, 1);
  assert.deepEqual(listSections({ ...content, study: undefined }, 0, "en"), [
    group,
  ]);
  assert.deepEqual(listSections({ groups: [content.groups[0]] }, 0, "en"), []);
  assert.deepEqual(content, copy);
});

test("a confirmed course move keeps author annotations, original section, grading context and academic settings", () => {
  const moved = assignToTerm(math, source);
  const data = structuredClone(content);
  data.study.versions[0].courses[1] = moved;
  data.groups[1].items = [];
  const parsed = listContentSchema.parse(JSON.parse(JSON.stringify(data)));
  const row = listSections(parsed, 0, "en")[0].items[0];
  assert.equal(row.note, source.note);
  assert.equal(row.score, source.score);
  assert.equal(row.classNumber, "");
  const restored = ordinaryItem(row.planned, study.campus, source.id);
  const { placement, ...entry } = restored;
  assert.deepEqual(entry, source);
  assert.equal(placement.requirement, math.requirement);
  assert.equal(
    equivalentContent(
      { ...content, groups: [{ ...group, items: [restored] }] },
      { ...content, groups: [group] },
    ),
    false,
  );
  assert.deepEqual(assignToTerm({ ...math, hours: 3 }, restored), moved);
  assert.deepEqual(assignToTerm(stat, source), stat);
  const movedAgain = assignToTerm({ ...math, period: "1272" }, restored);
  assert.equal(movedAgain.review, true);
  data.study.versions[0].courses[1].score = 6;
  assert.equal(listContentSchema.safeParse(data).success, false);
});

test("ordering within a semester leaves other terms in place", () => {
  const original = [math, stat, bio];
  assert.deepEqual(reorderTerm(original, 2, -1), [bio, stat, math]);
  assert.deepEqual(reorderTerm(original, 0, -1), original);
  assert.deepEqual(original, [math, stat, bio]);
});

test("suggestions distinguish a duplicate scheduled section from another class or a different offering", () => {
  const original = { ...source, term: "1268", campus: "COL" };
  const converted = assignToTerm(math, original);
  const version = { ...study.versions[0], courses: [converted, bio] };
  const sections = listSections(
    {
      study: { ...study, versions: [version] },
      groups: [
        {
          ...group,
          items: [
            original,
            { ...original, id: crypto.randomUUID(), classNumber: "100" },
            source,
          ],
        },
      ],
    },
    0,
    "en",
  );
  const checks = draftChecks(sections, "");
  assert.deepEqual(
    checks.map((c) => [c.position, c.first, c.issues]),
    [[[2, 1], [1, 1], ["repeat"]]],
  );
  const old = { ...source, subject: "Math" };
  const { placement, ...roundTrip } = ordinaryItem(
    assignToTerm(math, old),
    "COL",
    old.id,
  );
  assert.deepEqual(roundTrip, old);
  assert.equal(placement.code, math.code);
});
