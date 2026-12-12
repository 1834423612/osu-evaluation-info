"use client";
import { debugTools } from "@/lib/debug/client";
import { loopbackHost } from "@/lib/development/hosts";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

export function DataSource({
  locale,
  preview,
}: {
  locale: Locale;
  preview: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch {
      setMessage(
        t(
          "Could not switch. Check the dev server.",
          "切换失败，请检查本地开发服务。",
        ),
      );
      setBusy(false);
    }
  }
  async function swap() {
    const url = new URL(location.href);
    if (preview) {
      const result = await fetch("/api/debug/source", { cache: "no-store" });
      const { port } = await result.json();
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error();
      const home = sessionStorage.getItem("waho:dev-host");
      if (loopbackHost(location.hostname) && home && loopbackHost(home))
        url.hostname = home;
      url.port = String(port);
    } else {
      if (!/^\d+$/.test(process.env.NEXT_PUBLIC_WAHO_PREVIEW_PORT ?? ""))
        throw Error();
      if (!/^\/(?:popular|ssle|updates|rmp(?:\/\d+)?)?$/.test(url.pathname)) {
        url.pathname = "/";
        url.search = "";
      }
      for (const key of Array.from(url.searchParams.keys()))
        if (
          !/^(q|query|term|campus|subject|catalog|course|mode|tab|page|lang)$/.test(
            key,
          )
        )
          url.searchParams.delete(key);
      url.hash = "";
      if (loopbackHost(location.hostname)) {
        url.hash = "waho-from-" + location.hostname;
        url.hostname = "127.0.0.1";
      } else {
        // Don't strand phone users when a firewall blocks the second port.
        url.port = process.env.NEXT_PUBLIC_WAHO_PREVIEW_PORT!;
        await fetch(new URL("/api/debug/source", url), {
          cache: "no-store",
          credentials: "omit",
          mode: "no-cors",
          signal: AbortSignal.timeout(6000),
        });
      }
      url.port = process.env.NEXT_PUBLIC_WAHO_PREVIEW_PORT!;
    }
    if (debugTools.getSnapshot().expanded) debugTools.toggle();
    location.assign(url.href);
    setBusy(false);
  }
  async function login(id: string) {
    const res = await fetch("/api/debug/sandbox", {
      method: "POST",
      headers: { "content-type": "application/json", "x-waho-sample": id },
      body: "{}",
    });
    if (!res.ok) throw Error();
    if (debugTools.getSnapshot().expanded) debugTools.toggle();
    location.reload();
  }
  return (
    <section
      className="grid gap-2 border-b border-border py-3 text-meta"
      aria-label={t("Data source", "数据源")}
    >
      <div className="flex items-center gap-2 font-semibold">
        <Iconify
          iconify={preview ? "lucide:cloud" : "lucide:database"}
          size={16}
        />
        {preview
          ? t("Production · public reads", "线上 · 仅读公开数据")
          : t("Local · sample database", "本地 · 测试数据库")}
        <Button
          className="ml-auto"
          size="sm"
          disabled={busy}
          variant="outline"
          onClick={() => void run(swap)}
        >
          <Iconify iconify="lucide:arrow-left-right" size={14} />
          {preview ? t("Back to local", "返回本地") : t("View live", "看线上")}
        </Button>
      </div>
      {!preview && (
        <>
          <span className="text-muted-foreground">
            {t("Sign in as a sample user", "登录测试账号")}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              ["alex", t("Alex · Admin", "Alex · 管理员")],
              ["jordan", t("Jordan · Student", "Jordan · 学生")],
              ["sam", t("Sam · Student", "Sam · 学生")],
              ["guest", t("Robin · Unverified", "Robin · 未验证")],
            ].map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void run(() => login(id))}
              >
                {label}
              </Button>
            ))}
          </div>
        </>
      )}
      {message && (
        <span role="alert" className="text-primary">
          {message}
        </span>
      )}
    </section>
  );
}
