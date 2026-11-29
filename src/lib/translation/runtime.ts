import { createTranslationGateway } from "./gateway.ts";
import { debugBypassRequest } from "../debug/server.ts";
import { createTranslationHandler } from "./handler.ts";
import { createTranslationProviders } from "./providers.ts";
import { createDatabaseTranslationUsage } from "./usage.ts";
import { createTranslationUsageHandler } from "./usage-handler.ts";
import { createMemoryTranslationState } from "./state-store.ts";
import {
  createPostgresTranslationState,
  createTranslationStatePool,
} from "./postgres-state.ts";
import { serverProviderRegistrations } from "./registration.ts";
import { saveBrowserProviderStates } from "./browser-state.ts";
import { createAcademicGlossaryStore } from "./glossary-store.ts";
import { DEFAULT_ACADEMIC_GLOSSARY } from "./glossary.ts";

/** Share provider coordination and usage reporting for both translation API routes. */
function createRuntime() {
  const usage = createDatabaseTranslationUsage();
  const providers = createTranslationProviders();
  const statePool = process.env.DATABASE_URL?.trim()
    ? createTranslationStatePool()
    : null;
  const persistentState = statePool
    ? createPostgresTranslationState(statePool)
    : null;
  const store = persistentState
    ? persistentState
    : createMemoryTranslationState();
  const glossaryStore = statePool
    ? createAcademicGlossaryStore(statePool)
    : null;
  let lastGlossary = DEFAULT_ACADEMIC_GLOSSARY;
  let glossaryRead: Promise<typeof lastGlossary> | null = null;
  function readGlossary() {
    if (!glossaryStore) return Promise.resolve(lastGlossary);
    // Share simultaneous reads only. A subsequent request sees operator updates immediately.
    glossaryRead ??= glossaryStore
      .read()
      .then((snapshot) => {
        lastGlossary = snapshot;
        return snapshot;
      })
      .catch(() => lastGlossary)
      .finally(() => {
        glossaryRead = null;
      });
    return glossaryRead;
  }
  const gateway = createTranslationGateway(
    providers,
    usage.observe,
    Date.now,
    store,
    serverProviderRegistrations(providers),
    { glossary: readGlossary },
  );
  let lastMaintenance = -Infinity;
  return {
    readGlossary,
    handle: createTranslationHandler(
      gateway.translateBatch,
      Date.now,
      debugBypassRequest,
    ),
    reportUsage: createTranslationUsageHandler(
      usage.observe,
      Date.now,
      (events) =>
        statePool
          ? saveBrowserProviderStates(statePool, events)
          : Promise.resolve(),
    ),
    async flushUsage() {
      await usage.flush();
      if (persistentState && Date.now() - lastMaintenance >= 3600000) {
        lastMaintenance = Date.now();
        await persistentState.prune().catch(() => undefined);
      }
    },
  };
}

const shared = globalThis as typeof globalThis & {
  osuTranslationRuntimeV6?: ReturnType<typeof createRuntime>;
};
/** Share NAS permits, circuit state and bounded caches across requests and dev reloads. */
export const translationRuntime = (shared.osuTranslationRuntimeV6 ??=
  createRuntime());
