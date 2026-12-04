import type { SyncItem } from "./items.ts";
import { sameItem } from "./protocol.ts";

export type SyncDifference = {
  path: string[];
  local: unknown;
  cloud: unknown;
  listDifference?: boolean;
  recordKeys?: string[];
};

export function syncItemDifferences(
  local: SyncItem | null,
  cloud: SyncItem | null,
): SyncDifference[] {
  const differences: SyncDifference[] = [];
  if (!local && !cloud) return differences;
  if (!local || !cloud)
    differences.push({ path: ["saved"], local: !!local, cloud: !!cloud });
  function visit(a: unknown, b: unknown, path: string[]) {
    if (sameItem(a, b)) return;
    if (Array.isArray(a) && Array.isArray(b)) {
      if ((path[0] === "members" || path[0] === "tags") && path.length === 1) {
        const own = new Set(a),
          remote = new Set(b);
        const localOnly = a.filter((value) => !remote.has(value));
        const cloudOnly = b.filter((value) => !own.has(value));
        if (localOnly.length || cloudOnly.length)
          differences.push({
            path,
            local: localOnly,
            cloud: cloudOnly,
            listDifference: true,
          });
        else differences.push({ path, local: a, cloud: b });
      } else if (
        [...a, ...b].every((value) => !value || typeof value !== "object")
      ) {
        differences.push({ path, local: a, cloud: b });
      } else {
        // Use stable identity when both snapshots expose it. Meetings without IDs retain their saved position.
        const identity = ["id", "classNumber", "email"].find((key) =>
          [a, b].every(
            (rows) =>
              rows.every(
                (row) =>
                  row &&
                  typeof row === "object" &&
                  typeof row[key] === "string" &&
                  row[key],
              ) && new Set(rows.map((row) => row[key])).size === rows.length,
          ),
        );
        if (identity) {
          const device = new Map(a.map((row) => [row[identity], row]));
          const cloud = new Map(b.map((row) => [row[identity], row]));
          const ids = new Set([...device.keys(), ...cloud.keys()]);
          for (const id of ids) {
            const row = device.get(id) ?? cloud.get(id);
            const label =
              row.classNumber && row.classNumber !== id
                ? "#" + row.classNumber + " (" + id + ")"
                : String(id);
            visit(device.get(id), cloud.get(id), [...path, label]);
          }
          const deviceOrder = [...device.keys()].filter((id) => cloud.has(id)),
            cloudOrder = [...cloud.keys()].filter((id) => device.has(id));
          if (!sameItem(deviceOrder, cloudOrder))
            differences.push({
              path: [...path, "order"],
              local: deviceOrder,
              cloud: cloudOrder,
            });
        } else {
          for (let index = 0; index < Math.max(a.length, b.length); index++)
            visit(a[index], b[index], [...path, String(index + 1)]);
        }
      }
      return;
    }
    if (a && b && typeof a === "object" && typeof b === "object") {
      const own = a as Record<string, unknown>,
        remote = b as Record<string, unknown>;
      for (const key of new Set([...Object.keys(own), ...Object.keys(remote)]))
        visit(own[key], remote[key], [...path, key]);
      return;
    }
    differences.push({ path, local: a, cloud: b });
  }
  if (local && cloud && local.kind !== cloud.kind)
    differences.push({ path: ["kind"], local: local.kind, cloud: cloud.kind });
  if (local && cloud) visit(local.payload, cloud.payload, []);
  else {
    const device = local?.payload as Record<string, unknown> | undefined;
    const remote = cloud?.payload as Record<string, unknown> | undefined;
    for (const key of Object.keys(device ?? remote ?? {})) {
      if (key !== "id") visit(device?.[key], remote?.[key], [key]);
    }
  }
  return differences;
}

export function favoriteConflictDetails(
  local: SyncItem | null,
  cloud: SyncItem | null,
) {
  const changes: SyncDifference[] = [];
  const timestamps: SyncDifference[] = [];
  for (const field of syncItemDifferences(local, cloud)) {
    if (
      local?.kind === "syllabus" &&
      cloud?.kind === "syllabus" &&
      field.path.length === 1 &&
      (field.path[0] === "savedAt" || field.path[0] === "checkedAt")
    ) {
      timestamps.push(field);
    } else {
      changes.push(field);
    }
  }
  return { changes, timestamps };
}
