import { browserStorage } from "../preferences/browser-storage.ts";
import { cacheBypassed } from "../debug/flags.ts";
import { isVerifiedSectionAvailability } from "./section-availability.ts";
import type { SectionAvailability } from "./types";

export const PREVIEW_SEAT_TTL = 15 * 60_000;
const KEY = "course-atlas:section-availability:v1";
const LIMIT = 512;
type Store = Pick<Storage, "getItem" | "setItem">;

/** Only verified, public section counts belong in this disposable browser cache. */
export function createAvailabilityCache(
  storage: () => Store = browserStorage,
  now = Date.now,
) {
  let previous: string | null = null;
  let records = new Map<string, SectionAvailability>();

  function fresh(value: SectionAvailability) {
    const age = now() - Date.parse(value.fetchedAt);
    return age >= 0 && age < PREVIEW_SEAT_TTL;
  }
  function load() {
    try {
      const raw = storage().getItem(KEY);
      if (raw === previous) return;
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      const entries = Object.entries(parsed ?? {}).filter(
        (entry): entry is [string, SectionAvailability] =>
          isVerifiedSectionAvailability(entry[1]) && fresh(entry[1]),
      );
      records = new Map(entries.slice(-LIMIT));
      previous = raw;
    } catch {
      // Private browsing and malformed storage still allow in-memory reads.
    }
  }
  return {
    get(key: string) {
      if (cacheBypassed()) return null;
      load();
      const value = records.get(key);
      return value && fresh(value) ? value : null;
    },
    set(key: string, value: SectionAvailability) {
      if (!fresh(value) || cacheBypassed()) return;
      load();
      const current = records.get(key);
      if (
        current &&
        Date.parse(current.fetchedAt) > Date.parse(value.fetchedAt)
      )
        return;
      records.delete(key);
      records.set(key, value);
      for (const [oldKey, old] of records) {
        if (!fresh(old) || records.size > LIMIT) records.delete(oldKey);
      }
      try {
        const raw = JSON.stringify(Object.fromEntries(records));
        storage().setItem(KEY, raw);
        previous = raw;
      } catch {
        // A disabled or full store only affects persistence across reloads.
      }
    },
  };
}
