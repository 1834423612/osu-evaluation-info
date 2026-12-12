import { UserDataError } from "../user-data/http.ts";
import {
  listContentSchema,
  type ListContent,
  type ListGroup,
  type ListItem,
  type MergePreview,
} from "./model.ts";

function equal(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function describe(value: unknown): string {
  if (value === undefined || value === null) return "—";
  if (Array.isArray(value)) return value.map(describe).join(" → ");
  if (typeof value === "object")
    return Object.entries(value)
      .filter(([key]) => key !== "id")
      .map(([, v]) => describe(v))
      .filter(Boolean)
      .join(" · ");
  return String(value);
}
// Stable paths are independent of array offsets. Preview and commit run this same function
// against the same locked versions. Only incoming changes need a decision.
export function mergeContent(
  base: ListContent,
  ours: ListContent,
  theirs: ListContent,
  choices?: Record<string, "ours" | "theirs">,
) {
  const changes: MergePreview["changes"] = [];
  function choose<T>(key: string, b: T, a: T, t: T): T {
    if (equal(b, t) || equal(a, t)) return a;
    const conflict = !equal(a, b);
    changes.push({ key, ours: describe(a), theirs: describe(t), conflict });
    if (choices && conflict && !Object.hasOwn(choices, key))
      throw new UserDataError("conflict", 409);
    return choices?.[key] === "ours" ? a : t;
  }
  function sequence<T extends { id: string }>(
    path: string,
    b: T[],
    a: T[],
    t: T[],
    combine: (key: string, b: T, a: T, t: T) => T,
  ): T[] {
    const before = new Map(b.map((x) => [x.id, x])),
      local = new Map(a.map((x) => [x.id, x])),
      incoming = new Map(t.map((x) => [x.id, x]));
    const rows = new Map<string, T>();
    const ids = new Set([...local.keys(), ...incoming.keys()]);
    for (const id of ids) {
      const old = before.get(id),
        left = local.get(id),
        right = incoming.get(id);
      const key = path + " / " + id;
      const selected =
        old && left && right
          ? combine(key, old, left, right)
          : choose(key, old, left, right);
      if (selected) rows.set(id, selected);
    }
    // Compare only common rows for reordering. Independently inserted rows keep their
    // nearest surviving predecessor, including insertions at the start.
    const common = (seq: T[]) =>
      seq
        .filter(
          (x) => before.has(x.id) && local.has(x.id) && incoming.has(x.id),
        )
        .map((x) => x.id);
    const changeIndex = changes.length;
    const order = [
      ...choose(path + " / order", common(b), common(a), common(t)),
    ];
    if (changes.length > changeIndex) {
      const labels = (seq: T[]) =>
        seq
          .map((row) => {
            if ("subject" in row && "catalogNumber" in row)
              return String(row.subject) + " " + String(row.catalogNumber);
            return "title" in row ? String(row.title) : row.id;
          })
          .join(" → ");
      changes[changeIndex].ours = labels(a);
      changes[changeIndex].theirs = labels(t);
    }
    for (const seq of [a, t]) {
      let index = 0;
      for (const { id } of seq) {
        if (!rows.has(id)) continue;
        const at = order.indexOf(id);
        if (at < 0) order.splice(index++, 0, id);
        else index = at + 1;
      }
    }
    return order.map((id) => rows.get(id)!);
  }
  function mergeItem(
    key: string,
    b: ListItem,
    a: ListItem,
    t: ListItem,
  ): ListItem {
    const { note: oldNote, score: oldScore, ...old } = b;
    const { note: myNote, score: myScore, ...mine } = a;
    const { note: theirNote, score: theirScore, ...other } = t;
    const name = key + " / " + a.subject + " " + a.catalogNumber;
    return {
      ...choose(name + " / course", old, mine, other),
      note: choose(name + " / note", oldNote, myNote, theirNote),
      score: choose(name + " / score", oldScore, myScore, theirScore),
    };
  }
  function mergeGroup(
    key: string,
    b: ListGroup,
    a: ListGroup,
    t: ListGroup,
  ): ListGroup {
    return {
      id: a.id,
      title: choose(key + " / title", b.title, a.title, t.title),
      items: sequence(key + " / items", b.items, a.items, t.items, mergeItem),
    };
  }
  const content = { ...ours };
  for (const name of [
    "title",
    "description",
    "major",
    "career",
    "year",
    "term",
    "session",
  ] as const)
    content[name] = choose(name, base[name], ours[name], theirs[name]);
  const tags = choose(
    "tags",
    base.tags ?? [],
    ours.tags ?? [],
    theirs.tags ?? [],
  );
  if (tags.length) content.tags = tags;
  else delete content.tags;
  content.cover = choose("cover", base.cover, ours.cover, theirs.cover);
  content.groups = sequence(
    "groups",
    base.groups,
    ours.groups,
    theirs.groups,
    mergeGroup,
  );
  if (choices && !listContentSchema.safeParse(content).success)
    throw new UserDataError("conflict", 409);
  return { changes, content };
}
