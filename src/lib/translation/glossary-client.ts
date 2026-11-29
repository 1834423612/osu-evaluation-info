import { readJsonLimited, withDeadline } from "./http.ts";
import {
  DEFAULT_ACADEMIC_GLOSSARY,
  MAX_GLOSSARY_BYTES,
  parseAcademicGlossary,
} from "./glossary.ts";

/** Refresh terminology at most every 15 seconds; retain the last valid version during outages. */
export function createBrowserGlossaryClient(
  fetcher: typeof fetch = fetch,
  now = Date.now,
) {
  let current = DEFAULT_ACADEMIC_GLOSSARY;
  let checkedAt = -Infinity;
  let pending: Promise<typeof current> | null = null;
  let refresh = 0;
  return {
    version: () => current.version,
    cacheIdentity: () => `${current.version}:${refresh}`,
    read(force = false) {
      if (pending) return pending;
      if (!force && now() - checkedAt < 15_000) return Promise.resolve(current);
      // A refresh must not serve a result cached under the previous terminology snapshot.
      refresh++;
      pending = withDeadline(async (signal) => {
        const response = await fetcher("/api/translate/glossary", {
          cache: "no-store",
          redirect: "error",
          signal,
        });
        if (!response.ok) {
          void response.body?.cancel().catch(() => undefined);
          return current;
        }
        const snapshot = parseAcademicGlossary(
          await readJsonLimited(response, MAX_GLOSSARY_BYTES + 2048, signal),
        );
        if (snapshot && snapshot.revision >= current.revision)
          current = snapshot;
        return current;
      }, 2000)
        .catch(() => current)
        .finally(() => {
          checkedAt = now();
          pending = null;
        });
      return pending;
    },
  };
}
