"use client";
import { authenticatedAccount } from "./scope.ts";
import {
  publicationFetch,
  publicationScope,
} from "../user-data/publication-fetch.ts";
import { ensureActorSession } from "./share-links.ts";
export type TransferSummary = {
  id: string;
  title: string;
  items: number;
  capability: string;
  code: string | null;
  expiresAt: string;
  pairs: { id: string; challenge: string; approved: boolean }[];
};
export const TRANSFER_EVENT = "course-atlas:transfer-change";
export class TransferRequestError extends Error {
  readonly status: number;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }

  get linkUnavailable() {
    return (
      (this.status === 404 && this.message === "not_available") ||
      (this.status === 410 && this.message === "expired")
    );
  }
}

export async function transferRequest<T>(
  path: string,
  body?: unknown,
): Promise<T> {
  const account = authenticatedAccount();
  if (
    body &&
    !(typeof body === "object" && "action" in body && body.action === "status")
  )
    await ensureActorSession();
  if (account !== authenticatedAccount())
    throw new TransferRequestError(401, "account_changed");
  const r = await publicationFetch(
    "/api/transfers" + path,
    body
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Waho-Publication-Scope": publicationScope(account),
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        }
      : { cache: "no-store", signal: AbortSignal.timeout(15000) },
  );
  const data = await r.json();
  if (!r.ok)
    throw new TransferRequestError(r.status, data.error ?? "unavailable");
  return data;
}
export function transferLink(origin: string, id: string, capability: string) {
  return (
    origin +
    "/transfer/" +
    encodeURIComponent(id) +
    "#k=" +
    encodeURIComponent(capability)
  );
}
