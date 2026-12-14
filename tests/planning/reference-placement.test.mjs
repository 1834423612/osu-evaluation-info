import test from "node:test";
import assert from "node:assert/strict";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import {
  boardCourses,
  addPlanningCourse,
} from "../../src/lib/planning/workspace.ts";
import {
  referenceDestination,
  insertReferenceCourse,
  pinnedCampus,
} from "../../src/lib/planning/reference-placement.ts";

const math = { subject: "MATH", number: "1151" };
const stat = { subject: "STAT", number: "1430.02" };
const id = () => crypto.randomUUID();
const target = { term: "Spring2027", campus: "MNS" };

test("GE and sample additions retain the explicit destination and never import printed credits", () => {
  const plan = emptyPlan();
  const next = insertReferenceCourse(
    plan,
    { ...math, credits: 99, status: "completed" },
    target,
    id,
  );
  const [row] = boardCourses(next);
  assert.equal(pinnedCampus(next, target.term), "MNS");
  assert.equal(row.course.credits, null);
  assert.equal(row.course.status, "planned");
  assert.equal(row.term, "Spring2027");
  assert.equal(boardCourses(plan).length, 0);
  assert.equal(referenceDestination(next, stat, target).blocked, null);
  assert.throws(
    () => insertReferenceCourse(next, stat, { ...target, campus: "COL" }, id),
    /campus/,
  );
  assert.equal(pinnedCampus(next, target.term), "MNS");
});

test("adding from another term never moves an existing placement even when the lookup races a change", () => {
  const plan = addPlanningCourse(emptyPlan(), math, "Autumn2027", id);
  const earlier = referenceDestination(plan, math, target);
  assert.equal(earlier.blocked, "planned");
  assert.equal(earlier.term, "Autumn2027");
  assert.equal(earlier.campus, "COL");
  assert.throws(() => insertReferenceCourse(plan, math, target, id), /planned/);
  assert.equal(boardCourses(plan)[0].term, "Autumn2027");
  const other = insertReferenceCourse(plan, stat, target, id);
  assert.equal(pinnedCampus(other, target.term), "MNS");
  assert.equal(pinnedCampus(other, "Autumn2027"), "COL");
});

test("respect an empty pinned semester, a transcript campus and an in-progress record", () => {
  const pinned = emptyPlan();
  pinned.schedule.campuses = { Spring2027: "COL" };
  assert.equal(referenceDestination(pinned, math, target).blocked, "campus");
  const plan = addPlanningCourse(emptyPlan(), math, "Spring2027", id);
  plan.semesters[0].campus = "LMA";
  plan.semesters[0].courses[0].status = "in-progress";
  assert.equal(referenceDestination(plan, stat, target).blocked, "campus");
  assert.equal(referenceDestination(plan, math, target).blocked, "recorded");
  assert.throws(
    () => insertReferenceCourse(plan, math, { ...target, campus: "LMA" }, id),
    /recorded/,
  );
  assert.equal(pinnedCampus(plan, "Spring2027"), "LMA");
});

test("reject non-calendar buckets and unknown campus codes", () => {
  assert.throws(() =>
    insertReferenceCourse(
      emptyPlan(),
      math,
      { ...target, term: "unassigned" },
      id,
    ),
  );
  assert.throws(() =>
    insertReferenceCourse(emptyPlan(), stat, { ...target, campus: "XYZ" }, id),
  );
});
