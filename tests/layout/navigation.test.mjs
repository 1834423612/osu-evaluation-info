import assert from "node:assert/strict";
import test from "node:test";
import {
  navigationItems,
  navigationPage,
  navigationGroup,
} from "../../src/lib/layout/navigation.ts";
import { localizedDocumentTitle } from "../../src/lib/brand.ts";

test("navigation assigns every public destination once at each header width", () => {
  const expected = {
    explore: ["/", "/lists", "/popular", "/rmp", "/updates", "/ssle"],
    study: ["/timetable", "/calendar", "/planning", "/gpa"],
    saved: ["/saved", "/share", "/transfer"],
    personal: ["/account", "/history"],
    guides: ["/reference", "/methodology", "/feedback", "/diagnostics"],
  };
  assert.equal(new Set(navigationItems.map((item) => item.href)).size, 19);
  for (const [group, links] of Object.entries(expected)) {
    assert.deepEqual(
      navigationItems
        .filter((item) => item.group === group)
        .map((item) => item.href),
      links,
    );
  }
  for (const tier of [0, 1, 2]) {
    for (const item of navigationItems) {
      assert.equal(navigationPage(item.href), item.page);
      const direct =
        (item.page === "planning" && tier > 0) ||
        (item.page === "calendar" && tier > 1);
      assert.equal(
        navigationGroup(item.page, tier),
        direct ? undefined : item.group,
      );
    }
  }
});

test("nested public pages stay with their parent, admin and unrelated prefixes never borrow selection", () => {
  assert.equal(navigationPage("/planning/share/123"), "planning");
  assert.equal(navigationPage("/calendar/shared"), "calendar");
  assert.equal(navigationPage("/timetable/share"), "timetable");
  assert.equal(navigationPage("/lists/pathways/PSYCH-BS"), "lists");
  assert.equal(navigationPage("/admin/feedback", "feedback"), undefined);
  assert.equal(navigationPage("/shareholder"), undefined);
  assert.equal(navigationPage("/missing", "reference"), "reference");
});

test("document titles distinguish the four study destinations in both languages", () => {
  for (const locale of ["en", "zh"]) {
    assert.equal(
      new Set(
        ["/planning", "/calendar", "/timetable", "/gpa"].map((path) =>
          localizedDocumentTitle(locale, path),
        ),
      ).size,
      4,
    );
    assert.ok(
      localizedDocumentTitle(locale, "/timetable").startsWith(
        locale === "en" ? "Class schedule" : "我的课程表",
      ),
    );
    assert.ok(
      localizedDocumentTitle(locale, "/gpa").startsWith(
        locale === "en" ? "GPA calculator" : "GPA 计算器",
      ),
    );
  }
});
