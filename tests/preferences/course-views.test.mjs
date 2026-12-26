import assert from "node:assert/strict";
import test from "node:test";
import { studyAddress } from "../../src/lib/planning/study-view-keys.ts";
import { courseSearchOutcome } from "../../src/lib/catalog/search-analytics.ts";
import { searchHistorySnapshot } from "../../src/lib/history/model.ts";
import { HISTORY_DETAIL_PARAMS } from "../../src/lib/history/selection.ts";
import { clearDetailParams } from "../../src/lib/preferences/detail-route.ts";
import {
  COURSE_DETAIL_VIEW_PARAMS,
  preferredCourseView,
  saveCourseView,
} from "../../src/lib/preferences/course-views.ts";

test("only presentation keys may change without invalidating the study resume address", () => {
  const address = "?plan=alpha&term=Spring2027&tool=education";
  assert.equal(
    studyAddress(
      address +
        "&studyPane=schedule&studyFormat=png&studyChecks=open&planView=map&gradeMode=pooled",
    ),
    address,
  );
  assert.equal(studyAddress("?studyFormat=json"), "");
  for (const change of [
    "?plan=beta",
    "?term=Autumn2027",
    "?tool=requirements",
    "?unexpected=true",
  ]) {
    assert.notEqual(studyAddress(change), "");
  }
});

function fixture() {
  const records = new Map();
  const storage = () => ({
    setItem: (key, value) => records.set(key, value),
    getItem: (key) => records.get(key) ?? null,
  });
  return { records, storage };
}

test("View choices do not become filters or get replayed with unrelated searches", () => {
  const search = new URLSearchParams(
    "term=1272&q=MATH+1151&campus=col&filters=1",
  );
  const views = new URLSearchParams(search);
  for (const key of [...HISTORY_DETAIL_PARAMS, ...COURSE_DETAIL_VIEW_PARAMS])
    views.set(key, "unknown");
  assert.deepEqual(
    courseSearchOutcome(views, null, 1),
    courseSearchOutcome(search, null, 1),
  );
  assert.deepEqual(searchHistorySnapshot(views), searchHistorySnapshot(search));
  clearDetailParams(views);
  assert.equal(views.toString(), search.toString());
});

test("An explicit link takes precedence but never changes the last local selection", () => {
  const { storage, records } = fixture();
  const params = new URLSearchParams(
    "term=1272&campus=col&course=1234&sectionFilters=closed",
  );
  assert.equal(saveCourseView("sectionFilters", "open", storage), "open");
  assert.equal(
    preferredCourseView("sectionFilters", params, storage),
    "closed",
  );
  assert.equal(preferredCourseView("sectionFilters", null, storage), "open");
  params.append("sectionFilters", "open");
  assert.equal(preferredCourseView("sectionFilters", params, storage), "open");
  assert.equal(
    preferredCourseView(
      "sectionFilters",
      new URLSearchParams("sectionFilters=bad"),
      storage,
    ),
    "open",
  );
  assert.deepEqual([...records.values()], ["open"]);
});

test("Displayed views are independent and cannot persist selected semesters, teachers or free text", () => {
  const { storage, records } = fixture();
  const selections = {
    detailTab: "history",
    ratingSource: "rmp",
    courseSurvey: "SSLE",
    instructorSurvey: "SEI",
    sectionFilters: "open",
    syllabusLayout: "reading",
    syllabusCompare: "lines",
    syllabusContext: "all",
    syllabusTranslation: "replace",
    syllabusZoom: "125",
    historyView: "bars",
    gradeMode: "pooled",
    listLayout: "rows",
    listOrder: "rated",
    listNotes: "hidden",
    listReader: "sections",
    planView: "map",
    progressView: "catalog",
    studyPane: "schedule",
    studyFormat: "pdf",
    studyJson: "v2",
    studyChecks: "open",
    studyFocus: "critical",
    studyChoices: "bundle",
  };
  for (const [key, value] of Object.entries(selections)) {
    assert.equal(saveCourseView(key, value, storage), value);
    assert.equal(
      saveCourseView(key, "alex.42@example.org", storage),
      undefined,
    );
    assert.equal(preferredCourseView(key, null, storage), value);
  }
  assert.deepEqual([...records.values()], Object.values(selections));
  for (const key of [
    "targetTerm",
    "term",
    "campus",
    "ratingInstructor",
    "q",
    "__proto__",
    "toString",
  ]) {
    assert.equal(saveCourseView(key, "1272", storage), undefined);
    assert.equal(
      preferredCourseView(key, new URLSearchParams(key + "=1272"), storage),
      undefined,
    );
  }
  assert.equal(records.size, Object.keys(selections).length);
  assert.deepEqual([...COURSE_DETAIL_VIEW_PARAMS].sort(), [
    "courseSurvey",
    "gradeMode",
    "instructorSurvey",
    "sectionFilters",
    "syllabusCompare",
    "syllabusContext",
    "syllabusLayout",
    "syllabusTranslation",
    "syllabusZoom",
  ]);
});

test("Invalid stored options and restricted storage keep URL and caller defaults usable", () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  assert.equal(saveCourseView("listLayout", "covers", blocked), "covers");
  assert.equal(preferredCourseView("listLayout", null, blocked), undefined);
  assert.equal(
    preferredCourseView(
      "listLayout",
      new URLSearchParams("listLayout=rows"),
      blocked,
    ),
    "rows",
  );
  assert.equal(
    preferredCourseView("listOrder", null, () => ({
      getItem: () => "private",
    })),
    undefined,
  );
});
