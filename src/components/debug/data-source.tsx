"use client";
import { authClient } from "@/lib/auth/client";
import { debugTools } from "@/lib/debug/client";
import { loopbackHost } from "@/lib/development/hosts";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

function sampleRetryTime(response: Response) {
  const delay = Number(response.headers.get("retry-after"));
  const seconds =
    Number.isInteger(delay) && delay >= 1 && delay <= 60 ? delay : 60;
  return Date.now() + seconds * 1000;
}

export function DataSource({
  locale,
  preview,
}: {
  locale: Locale;
  preview: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { data: session } = authClient.useSession();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retryAt, setRetryAt] = useState<number | null>(null);
  useEffect(() => {
    if (retryAt === null) return;
    const timer = window.setTimeout(
      () => setRetryAt(null),
      Math.max(0, retryAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [retryAt]);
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
    if (res.status === 429) {
      setRetryAt(sampleRetryTime(res));
      setBusy(false);
      return;
    }
    if (res.status === 403) {
      setMessage(
        t(
          "Open the DEV address printed by pnpm dev on localhost, your LAN or Tailscale.",
          "请通过 pnpm dev 输出的本机、局域网或 Tailscale 地址打开测试库。",
        ),
      );
      setBusy(false);
      return;
    }
    if (!res.ok) throw Error();
    if (debugTools.getSnapshot().expanded) debugTools.toggle();
    location.reload();
  }
  return (
    <section aria-label={t("Data source", "数据源")} data-telemetry-private>
      <div
        className={`flex items-center justify-between gap-2 border-l-[3px] px-3 py-2.5 ${preview ? "border-[#b86c24] bg-[#fff0d6] text-[#774518]" : "border-[#308265] bg-[#e3f3ec] text-[#19543e]"}`}
      >
        <span className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-2 text-control leading-5 font-semibold">
          <Iconify
            iconify={preview ? "lucide:cloud" : "lucide:database"}
            size={17}
            className="mt-0.5 shrink-0"
          />
          {preview
            ? t("Production · public reads", "线上 · 仅读公开数据")
            : t("Local · sample database", "本地 · 测试数据库")}
        </span>
        <Button
          className="min-h-10 shrink-0 gap-1.5 bg-card px-2 text-control"
          size="sm"
          disabled={busy}
          variant="outline"
          onClick={() => void run(swap)}
        >
          <Iconify iconify="lucide:arrow-left-right" size={14} />
          {preview ? t("Back to local", "返回本地") : t("View live", "看线上")}
        </Button>
      </div>
      {preview ? (
        <p className="my-2 text-meta leading-5 text-muted-foreground">
          {t(
            "Sign-in, writes and private data are unavailable in this preview.",
            "这里只能浏览公开数据。登录、写入和私人数据均不可用。",
          )}
        </p>
      ) : (
        <fieldset className="mt-4 mb-2 min-w-0 border-0">
          <legend className="mb-1 text-control font-semibold">
            {t("Sign in as a sample user", "登录测试账号")}
          </legend>
          <div className="grid grid-cols-2 divide-y divide-border [&>button:nth-last-child(2)]:border-b-0">
            {[
              {
                id: "alex",
                name: "Alex",
                role: t("Admin", "管理员"),
                color: "bg-[#f6d5d8] text-[#8b233b]",
              },
              {
                id: "jordan",
                name: "Jordan",
                role: t("Student", "学生"),
                color: "bg-[#d1e6de] text-[#235744]",
              },
              {
                id: "sam",
                name: "Sam",
                role: t("Student", "学生"),
                color: "bg-[#deddf4] text-[#443b7c]",
              },
              {
                id: "guest",
                name: "Robin",
                role: t("Unverified", "未验证"),
                color: "bg-[#f6e6bd] text-[#765228]",
              },
            ].map(({ id, name, role, color }) => {
              const current = session?.user.id.startsWith("dev-" + id + "-");
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={current ? "true" : undefined}
                  aria-label={name + " · " + role}
                  className="group flex min-h-16 min-w-0 cursor-pointer items-center gap-2 py-2 pr-1 text-left hover:bg-[#f3efe9] disabled:cursor-not-allowed disabled:opacity-60 aria-[current=true]:cursor-default aria-[current=true]:opacity-100 sm:px-2"
                  disabled={busy || current || retryAt !== null}
                  onClick={() => void run(() => login(id))}
                >
                  <span
                    aria-hidden
                    className={`grid size-8 shrink-0 place-items-center rounded-full text-control font-bold sm:size-9 ${color}`}
                  >
                    {name[0]}
                  </span>
                  <span className="grid min-w-0 gap-0.5 leading-5">
                    <span className="inline-flex items-center gap-1 text-control font-semibold group-hover:text-primary">
                      {name}
                      {current && (
                        <Iconify
                          iconify="lucide:check"
                          className="text-[#25664c]"
                          size={15}
                        />
                      )}
                    </span>
                    <span className="text-meta text-muted-foreground">
                      {role}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {retryAt !== null && (
        <p
          role="status"
          className="mt-2 border-l-[3px] border-[#b86c24] bg-[#fff0d6] px-3 py-2 text-control text-[#774518]"
        >
          {t(
            "Too many sample sign-ins. Try again at ",
            "测试账号切换频繁，请在 ",
          )}
          <time
            className="font-semibold whitespace-nowrap tabular-nums"
            dateTime={new Date(retryAt).toISOString()}
          >
            {new Date(retryAt).toLocaleTimeString(
              locale === "zh" ? "zh-CN" : "en-US",
              { timeStyle: "medium" },
            )}
          </time>
          {t(".", " 再试。")}
        </p>
      )}
      {message && (
        <span role="alert" className="text-control text-primary">
          {message}
        </span>
      )}
    </section>
  );
}
