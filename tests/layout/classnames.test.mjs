import assert from "node:assert/strict";
import test from "node:test";
import { cn } from "../../src/lib/utils.ts";

test("semantic type roles keep independent foreground colors", () => {
  for (const role of [
    "page-title",
    "section-title",
    "card-title",
    "course-title",
    "body",
    "control",
    "meta",
    "metric",
    "chart-code",
    "chart-code-dense",
  ]) {
    const classes = cn("text-" + role, "text-muted-foreground").split(" ");
    assert(classes.includes("text-" + role), role);
    assert(classes.includes("text-muted-foreground"), role);
  }
});
test("type size overrides preserve color, alignment and responsive states", () => {
  assert.equal(
    cn("text-meta text-left text-primary", "text-control"),
    "text-left text-primary text-control",
  );
  assert.equal(
    cn("text-control text-primary", "text-destructive"),
    "text-control text-destructive",
  );
  assert.equal(
    cn("sm:text-meta sm:text-muted-foreground", "sm:text-control"),
    "sm:text-muted-foreground sm:text-control",
  );
});
