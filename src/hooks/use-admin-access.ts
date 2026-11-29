"use client";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";

const ACCESS_EVENT = "waho:admin-access";
export function refreshAdminAccess() {
  window.dispatchEvent(new Event(ACCESS_EVENT));
  const channel =
    typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel(ACCESS_EVENT);
  channel?.postMessage("refresh");
  channel?.close();
}

type Access = {
  admin: boolean;
  development: boolean;
  accountId: string | null;
  expiresAt: number | null;
};
const denied: Access = {
  admin: false,
  development: false,
  accountId: null,
  expiresAt: null,
};
export function useAdminAccess() {
  const { data: session } = authClient.useSession();
  const accountId = session?.user.id ?? null;
  const [access, setAccess] = useState<Access>(denied);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let pending: AbortController | null = null;
    const refresh = () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void fetch("/api/account/access", {
        cache: "no-store",
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      })
        .then(async (response) => {
          if (!response.ok) throw Error("access_unavailable");
          return response.json() as Promise<Access>;
        })
        .then((value) => {
          if (active && !controller.signal.aborted) setAccess(value);
        })
        .catch(() => {
          if (active && !controller.signal.aborted) setAccess(denied);
        })
        .finally(() => {
          if (active && !controller.signal.aborted) setLoading(false);
        });
    };
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const interval = window.setInterval(visible, 15000);
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(ACCESS_EVENT);
    if (channel) channel.onmessage = refresh;
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener(ACCESS_EVENT, refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      pending?.abort();
      window.clearInterval(interval);
      channel?.close();
      window.removeEventListener("focus", refresh);
      window.removeEventListener(ACCESS_EVENT, refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [accountId]);
  useEffect(() => {
    if (!access.admin || !access.expiresAt) return;
    const timer = window.setTimeout(
      () => setAccess(denied),
      Math.min(Math.max(access.expiresAt - Date.now(), 0), 2147483647),
    );
    return () => window.clearTimeout(timer);
  }, [access.admin, access.expiresAt]);
  return {
    ...access,
    admin:
      access.admin && (access.development || access.accountId === accountId),
    loading,
    refresh: refreshAdminAccess,
  };
}
