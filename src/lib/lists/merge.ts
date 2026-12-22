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
  if (
    typeof value === "object" &&
    "versions" in value &&
    Array.isArray(value.versions)
  )
    return value.versions
      .map(
        (v) =>
          v.name +
          " (" +
          v.courses.length +
          " / " +
          v.courses.reduce(
            (n: number, c: { hours: number }) => n + c.hours,
            0,
          ) +
          " cr)",
      )
      .join(" · ");
  if (Array.isArray(value)) return value.map(describe).join(" → ");
  if (typeof value === "object")
    return Object.entries(value)
      .filter(([key]) => key !== "id")
      .map(([, v]) => describe(v))
      .filter(Boolean)
      .join(" · ");
  return String(value);
}
// Two editors can independently add the same catalog entry under different
// UUIDs. Keep the receiving UUID for discussion links. A later merge may have
// the sender's UUID in its base, so align all three snapshots before diffing.
function alignItems(base: ListContent, ours: ListContent, theirs: ListContent) {
  function index(doc: ListContent) {
    const ids = new Set<string>();
    const grouped = new Map<string, string | null>();
    const catalog = new Map<string, string | null>();
    const rows = doc.groups.flatMap((g) =>
      g.items.map((item) => {
        const key = JSON.stringify([
          item.term,
          item.subject,
          item.catalogNumber,
          item.campus,
          item.classNumber,
        ]);
        const group = g.id + key;
        ids.add(item.id);
        grouped.set(group, grouped.has(group) ? null : item.id);
        catalog.set(key, catalog.has(key) ? null : item.id);
        return { item, key, group };
      }),
    );
    return { ids, grouped, catalog, rows };
  }
  const original = index(base),
    local = index(ours),
    incoming = index(theirs);
  function match(
    from: typeof original,
    to: typeof original,
    row: (typeof original.rows)[number],
    allowMove: boolean,
  ) {
    const { item, key, group } = row;
    if (to.ids.has(item.id)) return item.id;
    // A known baseline may follow a move. New additions in separate groups
    // remain separate, and ambiguous duplicates never elect a winner.
    const id =
      (from.grouped.get(group) && to.grouped.get(group)) ||
      (allowMove && from.catalog.get(key) && to.catalog.get(key));
    return id && !from.ids.has(id) ? id : undefined;
  }
  const oldIds = new Map<string, string>(),
    incomingIds = new Map<string, string>();
  const reserved = new Set<string>();
  for (const row of original.rows) {
    const id = row.item.id;
    const left = match(
      original,
      local,
      row,
      incoming.ids.has(id) || !incoming.catalog.has(row.key),
    );
    const right = match(
      original,
      incoming,
      row,
      local.ids.has(id) || !local.catalog.has(row.key),
    );
    if (!left && !right) continue;
    if (
      left !== right &&
      ((left && incoming.ids.has(left)) || (right && local.ids.has(right)))
    )
      continue;
    const canonical = left ?? id;
    if (id !== canonical) oldIds.set(id, canonical);
    if (right && right !== canonical) incomingIds.set(right, canonical);
    if (left) reserved.add(left);
    if (right) reserved.add(right);
  }
  const parallel = new Map<string, ListItem>();
  for (const row of local.rows) {
    const { item } = row;
    if (original.ids.has(item.id) || reserved.has(item.id)) continue;
    const right = match(local, incoming, row, false);
    if (
      !right ||
      right === item.id ||
      original.ids.has(right) ||
      reserved.has(right)
    )
      continue;
    incomingIds.set(right, item.id);
    // No shared annotation or title existed. Let the ordinary field and
    // order logic combine independent work and surface divergent edits.
    parallel.set(item.id, { ...item, title: "", note: "", score: null });
  }
  function rename(doc: ListContent, ids: Map<string, string>) {
    if (!ids.size) return doc;
    return {
      ...doc,
      groups: doc.groups.map((g) => ({
        ...g,
        items: g.items.map((item) =>
          ids.has(item.id) ? { ...item, id: ids.get(item.id)! } : item,
        ),
      })),
    };
  }
  return {
    base: rename(base, oldIds),
    theirs: rename(theirs, incomingIds),
    parallel,
  };
}

// Stable paths are independent of array offsets. Preview and commit run this same function
// against the same locked versions. Only incoming changes need a decision.
export function mergeContent(
  base: ListContent,
  ours: ListContent,
  theirs: ListContent,
  choices?: Record<string, "ours" | "theirs">,
): { changes: MergePreview["changes"]; content: ListContent } {
  // Reuse the same layout decision as preview, including overflow fallback.
  const atomicLayout =
    choices &&
    mergeContent(base, ours, theirs).changes.some(
      (row: MergePreview["changes"][number]) => row.key === "groups",
    );
  const aligned = alignItems(base, ours, theirs);
  base = aligned.base;
  theirs = aligned.theirs;
  const changes: MergePreview["changes"] = [];
  function choose<T>(key: string, b: T, a: T, t: T): T {
    if (equal(b, t) || equal(a, t)) return a;
    const conflict = !equal(a, b);
    changes.push({
      key,
      ...(conflict ? { base: describe(b) } : {}),
      ...(a === undefined
        ? { absent: "ours" as const }
        : t === undefined
          ? { absent: "theirs" as const }
          : {}),
      ours: describe(a),
      theirs: describe(t),
      conflict,
    });
    if (choices && conflict && !Object.hasOwn(choices, key))
      throw new UserDataError("conflict", 409);
    return choices?.[key] === "ours" ? a : t;
  }
  // A placement choice governs both the departure and the arrival.
  const moveSides = new Map<string, "ours" | "theirs">();
  function sequence<T extends { id: string }>(
    path: string,
    b: T[],
    a: T[],
    t: T[],
    combine: (key: string, b: T, a: T, t: T) => T,
    parallel?: Map<string, T>,
  ): T[] {
    const before = new Map(b.map((x) => [x.id, x])),
      local = new Map(a.map((x) => [x.id, x])),
      incoming = new Map(t.map((x) => [x.id, x]));
    const rows = new Map<string, T>();
    const ids = new Set([...local.keys(), ...incoming.keys()]);
    for (const id of ids) {
      const old = before.get(id) ?? parallel?.get(id),
        left = local.get(id),
        right = incoming.get(id);
      const key = path + " / " + id;
      const side = moveSides.get(id);
      const selected = side
        ? side === "ours"
          ? left
          : right
        : old && left && right
          ? combine(key, old, left, right)
          : choose(key, old, left, right);
      if (selected) rows.set(id, selected);
    }
    // A row moved into this group by both forks has no position in the base,
    // but its relative order on each side is still a decision. Only one-sided
    // insertions should be placed by their nearest surviving predecessor.
    const shared = (x: T) => local.has(x.id) && incoming.has(x.id);
    const common = (seq: T[]) => seq.filter(shared).map((x) => x.id);
    const changeIndex = changes.length;
    const order = [
      ...choose(path + " / order", common(b), common(a), common(t)),
    ];
    if (changes.length > changeIndex) {
      const labels = (seq: T[]) =>
        seq
          .filter(shared)
          .map((row) => {
            if ("subject" in row && "catalogNumber" in row)
              return (
                String(row.subject) +
                " " +
                String(row.catalogNumber) +
                ("classNumber" in row && row.classNumber
                  ? " #" + row.classNumber
                  : "")
              );
            return "title" in row ? String(row.title) : row.id;
          })
          .join(" → ");
      if (changes[changeIndex].conflict) changes[changeIndex].base = labels(b);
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
      items: sequence(
        key + " / items",
        b.items,
        a.items,
        t.items,
        mergeItem,
        aligned.parallel,
      ),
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
  const study = choose("study", base.study, ours.study, theirs.study);
  if (study) content.study = study;
  else delete content.study;
  content.cover = choose("cover", base.cover, ours.cover, theirs.cover);
  // Only couple the whole layout when a group itself was added/deleted
  // or one side removed an item the other side moved. Ordinary moves
  // govern membership, independently from the course, note and score.
  function locations(groups: ListGroup[]) {
    return new Map(
      groups.flatMap((g) =>
        g.items.map((item) => [item.id, { group: g.id, item }] as const),
      ),
    );
  }
  const old = locations(base.groups),
    left = locations(ours.groups),
    right = locations(theirs.groups);
  const moves = new Set<string>();
  const overlappingMove = [
    ...new Set([...old.keys(), ...left.keys(), ...right.keys()]),
  ].some((id) => {
    const b = old.get(id),
      a = left.get(id),
      t = right.get(id);
    if (!b) return !!(a && t && a.group !== t.group);
    if (!a || !t)
      return (a ?? t)?.group !== undefined && (a ?? t)?.group !== b.group;
    if (b.group === a.group && b.group === t.group) return false;
    if (
      ![base, ours, theirs].every((doc) =>
        [b.group, a.group, t.group].every((group) =>
          doc.groups.some((g) => g.id === group),
        ),
      )
    )
      return true;
    moves.add(id);
    return false;
  });
  const mergeGroups = () =>
    sequence("groups", base.groups, ours.groups, theirs.groups, mergeGroup);
  const start = changes.length;
  if (atomicLayout || overlappingMove)
    content.groups = choose("groups", base.groups, ours.groups, theirs.groups);
  else {
    const resolved = new Map<string, ListItem>();
    for (const id of moves) {
      const original = old.get(id)!,
        current = left.get(id)!,
        incoming = right.get(id)!;
      const path = "groups / " + current.group + " / items / " + id;
      const index = changes.length;
      const destination = choose(
        path + " / move",
        original.group,
        current.group,
        incoming.group,
      );
      if (changes.length > index) {
        const label = (doc: ListContent, group: string, item: ListItem) => {
          const at = doc.groups.findIndex((g) => g.id === group);
          return (
            at +
            1 +
            " · " +
            doc.groups[at].title +
            " · " +
            item.subject +
            " " +
            item.catalogNumber +
            (item.classNumber ? " #" + item.classNumber : "")
          );
        };
        const change = changes[index];
        if (change.conflict)
          change.base = label(base, original.group, original.item);
        change.ours = label(ours, current.group, current.item);
        change.theirs = label(theirs, incoming.group, incoming.item);
      }
      moveSides.set(id, destination === current.group ? "ours" : "theirs");
      resolved.set(
        id,
        mergeItem(path, original.item, current.item, incoming.item),
      );
    }
    content.groups = mergeGroups();
    if (resolved.size)
      content.groups = content.groups.map((group) => ({
        ...group,
        items: group.items.map((item) => resolved.get(item.id) ?? item),
      }));
    if (!choices && !listContentSchema.safeParse(content).success) {
      changes.splice(start);
      content.groups = choose(
        "groups",
        base.groups,
        ours.groups,
        theirs.groups,
      );
    }
  }
  const known = new Set(changes.map((change) => change.key));
  if (
    choices &&
    (Object.keys(choices).some((key) => !known.has(key)) ||
      !listContentSchema.safeParse(content).success)
  )
    throw new UserDataError("conflict", 409);
  // A selected historical baseline may have a different label or may no
  // longer exist in the current document. Describe the reviewed snapshots.
  if (!choices)
    for (const change of changes) {
      const [kind, groupId, , itemId] = change.key.split(" / ");
      if (kind !== "groups" || !groupId || groupId === "order") continue;
      const group =
        ours.groups.find((g) => g.id === groupId) ??
        theirs.groups.find((g) => g.id === groupId);
      if (!group) continue;
      const item =
        itemId && itemId !== "order"
          ? (left.get(itemId) ?? right.get(itemId))?.item
          : undefined;
      change.context = {
        group: group.title,
        ...(item
          ? {
              course: item.subject + " " + item.catalogNumber,
              section: item.classNumber ? "#" + item.classNumber : "",
            }
          : {}),
      };
    }
  return { changes, content };
}
