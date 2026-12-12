"use client";
import { Input } from "@/components/ui/input";
import { useActionNotice } from "@/hooks/use-action-notice";
import { useEffect, useState } from "react";
import { Mail, ShieldCheck } from "@/components/ui/icons";
import { DraftForm } from "@/components/forms/draft-guard";
import { Button } from "@/components/ui/button";
import { OtpInput } from "./otp-input";
import { text, type Locale } from "@/lib/i18n";
type Profile = {
  display_name: string;
  show_name: boolean;
  show_nickname: boolean;
  show_email: boolean;
};
type State = {
  institution: {
    verified: boolean;
    email: string | null;
    primary: boolean;
    verifiedAt?: string;
  };
  profile: Profile;
};
export function InstitutionalProfile({ locale }: { locale: Locale }) {
  const [data, setData] = useState<State | null>(null),
    [profile, setProfile] = useState<Profile>({
      display_name: "",
      show_name: false,
      show_nickname: false,
      show_email: false,
    }),
    [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useActionNotice(),
    [cooldown, setCooldown] = useState(0),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    void fetch("/api/account/institution", {
      signal: c.signal,
      cache: "no-store",
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((value) => {
        setData(value);
        setProfile(value.profile);
      })
      .catch(() => {
        if (!c.signal.aborted)
          setNotice(
            text(locale, "Email settings unavailable.", "邮箱设置暂不可用。"),
          );
      });
    return () => c.abort();
  }, [locale, setNotice]);
  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => setCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  async function submit(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/account/institution", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-waho-locale": locale,
        },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      if (!r.ok) {
        if (r.status === 429) {
          setCooldown(60);
          throw Error("rate");
        }
        throw Error(result.error);
      }
      if (body.action === "send") {
        setSent(true);
        setCooldown(60);
        setNotice(
          text(
            locale,
            "Check your school inbox. Code expires in 5 minutes.",
            "请查收学校邮箱，验证码五分钟内有效。",
          ),
        );
      } else {
        setData((old) =>
          old ? { ...old, institution: result.institution } : old,
        );
        setEmail("");
        setCode("");
        setSent(false);
        setRevision((n) => n + 1);
        setNotice(text(locale, "Saved.", "已保存。"));
      }
    } catch (e) {
      setNotice(
        text(
          locale,
          e instanceof Error && e.message === "rate"
            ? "Wait a minute before trying again."
            : "Could not verify or save. Check your email and latest code.",
          e instanceof Error && e.message === "rate"
            ? "请稍等一分钟再试。"
            : "未能验证或保存，请检查学校邮箱及最新验证码。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-7 w-full min-w-0 border-t border-border pt-5 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title">
      <h2>
        <Mail size={18} />
        {text(locale, "School email & public identity", "学校邮箱与公开身份")}
      </h2>
      <p className="mb-3 text-control leading-[1.7] text-muted-foreground">
        {text(
          locale,
          "School-email verification is required for on-site contributions. It does not connect a university account.",
          "本站投稿需验证学校邮箱，不会关联学校账号。",
        )}
      </p>
      {data?.institution.verified ? (
        <div className="flex items-center gap-3 border-l-[3px] border-[#489680] bg-[#e6f2e9] px-3 py-3 text-[#236050] [&_small]:mt-0.5 [&_small]:block [&_small]:text-meta [&_small]:wrap-anywhere [&_small]:text-[#405a53] [&_span]:min-w-0 [&_strong]:block [&_strong]:text-control [&_svg]:shrink-0">
          <ShieldCheck size={17} />
          <span>
            <strong>{text(locale, "Email verified", "邮箱已验证")}</strong>
            <small>
              {data.institution.email}
              {data.institution.verifiedAt
                ? " · " +
                  new Date(data.institution.verifiedAt).toLocaleString(
                    locale === "zh" ? "zh-CN" : "en-US",
                  )
                : ""}
            </small>
          </span>
        </div>
      ) : (
        <DraftForm
          key={"mail" + revision}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(
              sent ? { action: "verify", code } : { action: "send", email },
            );
          }}
        >
          <div className="m-[14px_0] grid gap-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control">
            <label>
              {text(locale, "OSU / OSUMC email", "OSU／OSUMC 邮箱")}
              <Input
                type="email"
                required
                autoComplete="email"
                value={email}
                disabled={busy || sent || !data}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@osu.edu"
              />
            </label>
          </div>
          {sent ? (
            <OtpInput
              value={code}
              onChange={setCode}
              label={text(locale, "Verification code", "验证码")}
              disabled={busy}
              autoFocus
            />
          ) : null}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={busy || !data || (!sent && cooldown > 0)}
            >
              {text(
                locale,
                sent
                  ? "Verify school email"
                  : cooldown
                    ? "Resend in " + cooldown + "s"
                    : "Send verification code",
                sent
                  ? "验证学校邮箱"
                  : cooldown
                    ? cooldown + " 秒后可重发"
                    : "发送验证码",
              )}
            </Button>
            {sent ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setSent(false);
                  setCode("");
                }}
              >
                {text(locale, "Change email", "修改邮箱")}
              </Button>
            ) : null}
          </div>
        </DraftForm>
      )}
      {data ? (
        <DraftForm
          key={"profile" + revision}
          className="mt-6 grid gap-x-4 gap-y-3 [&_p]:-mt-2 [&_p]:text-control [&_p]:leading-relaxed [&_p]:text-muted-foreground [&>label]:grid [&>label]:gap-1.5 [&>label]:font-medium"
          onSubmit={(e) => {
            e.preventDefault();
            void submit({ action: "profile", ...profile });
          }}
        >
          <h3>{text(locale, "Public identity", "公开身份")}</h3>
          <p>
            {text(
              locale,
              "Anonymous by default. Changing what others can see does not remove private security records.",
              "默认匿名。修改公开范围不会删除后台安全记录。",
            )}
          </p>
          <label>
            {text(locale, "Optional public name", "可选公开姓名")}
            <Input
              placeholder={text(
                locale,
                "Name to display when shared",
                "填写希望公开的姓名",
              )}
              value={profile.display_name}
              maxLength={60}
              onChange={(e) =>
                setProfile({ ...profile, display_name: e.target.value })
              }
            />
          </label>
          <div className="flex flex-wrap gap-x-5 [&_input]:size-4 [&_input]:accent-primary [&_label]:flex [&_label]:min-h-11 [&_label]:cursor-pointer [&_label]:items-center [&_label]:gap-2 [&_label]:text-control">
            {(
              [
                ["show_name", "Name", "姓名"],
                ["show_nickname", "Nickname", "昵称"],
                ["show_email", "Email", "邮箱"],
              ] as const
            ).map(([key, en, zh]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={profile[key]}
                  onChange={(e) =>
                    setProfile({ ...profile, [key]: e.target.checked })
                  }
                />
                {text(locale, "Show " + en, "公开" + zh)}
              </label>
            ))}
          </div>
          <Button className="min-h-11 justify-self-start" disabled={busy}>
            {text(locale, "Save visibility", "保存公开范围")}
          </Button>
        </DraftForm>
      ) : null}
      {notice ? (
        <p
          className="border-l-[3px] border-[#a78041] bg-warning-soft px-3 py-2 text-control wrap-anywhere"
          role="status"
        >
          {notice}
        </p>
      ) : null}
    </section>
  );
}
