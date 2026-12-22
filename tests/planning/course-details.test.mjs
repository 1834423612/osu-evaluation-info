import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (name) =>
  readFileSync(
    new URL("../../src/components/" + name, import.meta.url),
    "utf8",
  );
test("planning details reuse catalog sections, ratings, syllabus and seat watching", () => {
  const source = read("catalog/course-detail-workspace.tsx");
  for (const component of [
    "SectionsPanel",
    "EvaluationPanel",
    "RmpPanel",
    "SyllabusPanel",
    "SeatWatchPanel",
    "CourseFees",
    "CourseIdentityFacts",
    "CourseSaveButton",
    "PageShare",
  ])
    assert.match(source, new RegExp("<" + component));
  for (const path of [
    "catalog/course-card.tsx",
    "planning/course-inspector.tsx",
  ]) {
    assert.match(read(path), /<CourseDetailDrawer/);
    assert.match(read(path), /<CourseDetailWorkspace/);
  }
  const drawer = read("catalog/course-detail-drawer.tsx");
  for (const component of ["DrawerContent", "SheetContent"])
    assert.match(drawer, new RegExp("<" + component));
});
test("planning workspaces guard outside dismissal and support deliberate mobile handle dismissal", () => {
  const source = read("ui/workspace-dialog.tsx");
  assert.equal(
    (source.match(/if \(closeOnly\) event.preventDefault\(\)/g) ?? []).length,
    4,
  );
  assert.match(source, /if \(mobile && !closeOnly\)/);
  assert.match(source, /dismissible=\{!closeOnly\}/);
  assert.match(source, /data-slot="sheet-content"/);
  assert.match(source, /\{mobile && \(\s*<DrawerDismissHandle/);
  assert.match(source, /onDismiss=\{\(\) => change\(false\)\}/);
  const board = read("planning/semester-board.tsx");
  const dialogs = board.match(/<PlanningDialog\b[^>]*?\bcloseOnly\b/g) ?? [];
  assert.equal(
    dialogs.length,
    2,
    "the planning and simulation dialogs still guard outside dismissal",
  );
  assert.match(
    read("planning/planning-surface.tsx"),
    /<WorkspaceDialog \{\.\.\.props\} \/>/,
  );
});

test("workspace filters, survey sessions, admin decisions and planner controls share site choices", () => {
  for (const file of [
    "admin/binding-filters",
    "admin/rmp-admin-page",
    "admin/rmp-grid-row",
    "debug/ssle-preview",
    "planning/requirement-map",
    "ssle/month-calendar",
    "ssle/primitives",
  ]) {
    const source = read(file + ".tsx");
    assert.ok(source.includes("<ChoiceSelect"), file);
    assert.ok(!/<select\b/.test(source), file);
  }
  for (const file of [
    "planning/course-groups",
    "planning/course-results",
    "catalog/sections-panel",
    "catalog/section-row",
  ]) {
    assert.ok(read(file + ".tsx").includes("<Checkbox"), file);
  }
});
