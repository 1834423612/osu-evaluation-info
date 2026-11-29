import { createHash } from "node:crypto";
import type {
  TranslationNode,
  ServerTranslationProvider,
} from "./providers.ts";
import type { ProviderRegistration } from "./state-store.ts";

/** Fingerprint server-only configuration without storing credentials in shared state. */
export function serverProviderRegistration(
  nodes: TranslationNode[],
  environment: NodeJS.ProcessEnv = process.env,
  id: ServerTranslationProvider = "ollama",
): ProviderRegistration {
  const node = nodes.find((entry) => entry.id === id);
  return {
    id,
    configured: Boolean(node),
    // Store only a one-way fingerprint. Changed credentials/model clear stale health and fence old work.
    configHash: createHash("sha256")
      .update(
        JSON.stringify(
          id === "ollama"
            ? [
                environment.KJCH_AI_SERVICES_API_URL?.trim(),
                environment.KJCH_AI_SERVICES_MODEL?.trim(),
                environment.KJCH_AI_SERVICES_CF_CLIENT_ID?.trim(),
                environment.KJCH_AI_SERVICES_CF_CLIENT_SECRET?.trim(),
              ]
            : [
                id,
                environment.BILIBILI_TRANSLATION_ENABLED,
                node?.timeoutMs,
                node?.slowMs,
                node?.cooldownMs,
                node?.concurrency,
              ],
        ),
      )
      .digest("hex"),
    policy: node
      ? {
          timeoutMs: node.timeoutMs,
          slowMs: node.slowMs,
          cooldownMs: node.cooldownMs,
          concurrency: node.concurrency,
        }
      : { timeoutMs: 6000, slowMs: 2500, cooldownMs: 30000, concurrency: 1 },
  };
}

/** Include absent nodes so disabling a configured service fences in-flight work. */
export function serverProviderRegistrations(
  nodes: TranslationNode[],
  environment: NodeJS.ProcessEnv = process.env,
) {
  return (["bilibili-35b", "bilibili-9b", "ollama"] as const).map((id) =>
    serverProviderRegistration(nodes, environment, id),
  );
}
