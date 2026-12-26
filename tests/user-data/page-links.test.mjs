import assert from "node:assert/strict";
import { test } from "node:test";
import {
  pageShareHref,
  courseShareHref,
} from "../../src/lib/saved/page-link.ts";
import { snapshot } from "./fixtures.mjs";
test("public page links remove secrets, foreign origins, paging and private workspace routes", () => {
  for (const value of [
    "https://foreign.test/",
    "//foreign.test/",
    "/\\foreign.test/",
    "/account",
    "/saved",
    "/share/123",
    "/transfer/123",
    "/history",
    "/diagnostics",
    "/?q=password%3Dsecret",
  ])
    assert.throws(() => pageShareHref(value));
  assert.equal(
    pageShareHref("/?q=MATH+1151&cursor=private&token=secret&via=old#k=secret"),
    "/?q=MATH+1151",
  );
  assert.equal(
    pageShareHref("/reference#instruction-modes"),
    "/reference#instruction-modes",
  );
  assert.equal(pageShareHref("/reference#k=secret"), "/reference");
});
test("course sharing preserves its exact identity, term, campus and selected detail context", () => {
  const c = snapshot.items[0].payload;
  const url = new URL(
    courseShareHref(
      c,
      "course=" +
        c.id +
        "&detailTab=ratings&ratingSource=rmp&ratingInstructor=4321&focusSection=12345&cursor=old",
    ),
    "https://site.test",
  );
  assert.equal(url.searchParams.get("course"), c.id);
  assert.equal(url.searchParams.get("term"), c.termCode);
  assert.equal(url.searchParams.get("campus"), c.campusCode.toLowerCase());
  assert.equal(url.searchParams.get("detailTab"), "ratings");
  assert.equal(url.searchParams.get("ratingSource"), "rmp");
  assert.equal(url.searchParams.get("ratingInstructor"), "4321");
  assert.equal(url.searchParams.get("cursor"), null);
  assert.equal(
    new URL(
      courseShareHref(
        c,
        `course=${c.id}&detailTab=sections&ratingInstructor=stale`,
      ),
      "https://site.test",
    ).searchParams.get("ratingInstructor"),
    null,
  );
  assert.equal(
    new URL(
      courseShareHref(c, "course=other&detailTab=syllabus"),
      "https://site.test",
    ).searchParams.get("detailTab"),
    null,
  );
});
test("share only validated controls from the active course tab", () => {
  const c = snapshot.items[0].payload;
  const share = (tab, query) =>
    new URL(
      courseShareHref(c, "course=" + c.id + "&detailTab=" + tab + "&" + query),
      "https://site.test",
    ).searchParams;
  const history = share(
    "history",
    "historyCampus=MNS&historyTerm=1268&historyView=bars&historyGlossary=open&historyYear=2026&historySeason=AU&historyStrict=1&sectionFilters=open",
  );
  assert.equal(history.get("term"), c.termCode);
  assert.equal(history.get("campus"), c.campusCode.toLowerCase());
  for (const [field, value] of Object.entries({
    Campus: "MNS",
    Term: "1268",
    View: "bars",
    Glossary: "open",
    Year: "2026",
    Season: "AU",
    Strict: "1",
  }))
    assert.equal(history.get("history" + field), value);
  assert(!history.has("sectionFilters"));
  const unsafe = share(
    "history",
    "historyCampus=private&historyTerm=1268&historyTerm=1258&historyView=secret&historyGlossary=yes&historyYear=private&historyStrict=false&historySeason=fall",
  );
  assert(![...unsafe.keys()].some((key) => key.startsWith("history")));
  const sections = share(
    "sections",
    "historyView=bars&sectionFilters=open&syllabusLayout=reading",
  );
  assert.equal(sections.get("sectionFilters"), "open");
  assert(!sections.has("historyView"));
  assert(!sections.has("syllabusLayout"));
  assert(!share("ratings", "courseSurvey=private").has("courseSurvey"));
  assert.equal(
    share("syllabus", "syllabusLayout=reading").get("syllabusLayout"),
    "reading",
  );
  assert(
    !pageShareHref("/?detailTab=history&historyTerm=1268").includes(
      "historyTerm",
    ),
  );
});
