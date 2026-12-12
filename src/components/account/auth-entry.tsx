"use client";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useActionNotice } from "@/hooks/use-action-notice";
import Link from "next/link";
import { POLICY_VERSION } from "@/content/legal/policy";
import {
  confirmDiscard,
  DraftForm,
  useDraftGuard,
} from "@/components/forms/draft-guard";
import { useEffect, useId, useState } from "react";
import {
  Fingerprint,
  ArrowRight,
  LoaderCircle,
  Eye,
  EyeOff,
  Mail,
  KeyRound,
} from "@/components/ui/icons";
import { authErrorMessage } from "@/lib/auth/errors";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import { LibraryKey } from "./library-key";
import { OtpInput } from "./otp-input";
type Mode = "password" | "passkey" | "register" | "email" | "reset";
export function AuthEntry({
  locale,
  emailEnabled,
  onSignedIn,
}: {
  locale: Locale;
  emailEnabled: boolean;
  onSignedIn: () => Promise<unknown>;
}) {
  const passwordId = useId();
  const [mode, setMode] = useState<Mode>("password"),
    [email, setEmail] = useState(""),
    [name, setName] = useState(""),
    [password, setPassword] = useState(""),
    [otp, setOtp] = useState(""),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useActionNotice(),
    [cooldown, setCooldown] = useState(0),
    [visible, setVisible] = useState(false),
    [recovery, setRecovery] = useState(""),
    [accepted, setAccepted] = useState(true);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(
      () => setCooldown((x) => Math.max(0, x - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [cooldown]);
  useDraftGuard(sent);
  function change(next: Mode, completed = false) {
    if (
      !completed &&
      (mode === "register" || mode === "reset" || sent) &&
      !confirmDiscard()
    )
      return;
    setMode(next);
    if (next === "register") setAccepted(false);
    else if (mode === "register") setAccepted(true);
    setSent(false);
    setOtp("");
    setPassword("");
    setNotice("");
    setVisible(false);
  }
  async function run(
    action: () => Promise<{
      error?: unknown;
    } | void>,
  ) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await action();
      if (result?.error) {
        const error = result.error as {
          status?: number;
          code?: string;
        };
        if (error.status === 429 || error.code === "TOO_MANY_REQUESTS")
          setCooldown(60);
        setNotice(authErrorMessage(locale, result.error));
      }
    } catch {
      setNotice(
        text(
          locale,
          "Could not connect. Try again in a moment.",
          "暂时无法连接，请稍后重试。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  const headers = {
    "x-waho-locale": locale,
    "x-waho-policy-version": POLICY_VERSION,
  };
  async function send() {
    if (cooldown) return;
    const result =
      mode === "register" && !sent
        ? await authClient.signUp.email(
            { email: email.trim(), name: name.trim(), password },
            { headers },
          )
        : mode === "reset"
          ? await authClient.emailOtp.requestPasswordReset(
              { email: email.trim() },
              { headers },
            )
          : await authClient.emailOtp.sendVerificationOtp(
              {
                email: email.trim(),
                type: mode === "register" ? "email-verification" : "sign-in",
              },
              { headers },
            );
    if (!result.error) {
      setSent(true);
      setCooldown(60);
      setNotice(
        text(
          locale,
          "If eligible, a code is on its way. It expires in 5 minutes.",
          "符合条件的邮箱将收到验证码，5 分钟内有效。",
        ),
      );
    }
    return result;
  }
  async function submit() {
    if (!accepted) return { error: { code: "POLICY_REQUIRED" } };
    if (mode === "passkey") {
      if (!window.isSecureContext || !window.PublicKeyCredential)
        return { error: { code: "PASSKEY_UNAVAILABLE" } };
      const result = await authClient.signIn.passkey({
        fetchOptions: {
          headers: {
            ...headers,
            "x-waho-passkey-email": email.trim().toLowerCase(),
          },
        },
      });
      if (!result.error) await onSignedIn();
      return result;
    }
    if (mode === "password") {
      const result = await authClient.signIn.email(
        {
          email: email.trim(),
          password,
        },
        { headers },
      );
      if (!result.error) {
        setPassword("");
        await onSignedIn();
      }
      return result;
    }
    if (!sent) return send();
    if (mode === "register") {
      const verified = await authClient.emailOtp.verifyEmail({
        email: email.trim(),
        otp,
      });
      if (verified.error) return verified;
      const result = await authClient.signIn.email(
        {
          email: email.trim(),
          password,
        },
        { headers },
      );
      if (!result.error) {
        setPassword("");
        setOtp("");
        await onSignedIn();
      }
      return result;
    }
    if (mode === "reset") {
      const result = await authClient.emailOtp.resetPassword({
        email: email.trim(),
        otp,
        password,
      });
      if (!result.error) {
        change("password", true);
        setNotice(
          text(
            locale,
            "Password updated. Sign in to continue.",
            "密码已更新，请登录。",
          ),
        );
      }
      return result;
    }
    const result = await authClient.signIn.emailOtp(
      {
        email: email.trim(),
        otp,
      },
      { headers },
    );
    if (!result.error) {
      setOtp("");
      await onSignedIn();
    }
    return result;
  }
  return (
    <div
      className="mx-auto grid max-w-md items-start gap-8 py-1 md:max-w-none md:grid-cols-[minmax(0,1fr)_minmax(22rem,27rem)] md:gap-10 md:py-5 lg:gap-16"
      data-telemetry-private
    >
      <aside className="relative isolate hidden min-h-[28rem] flex-col justify-center overflow-hidden bg-[#2c2538] text-[#fff6e5] md:flex md:self-stretch">
        <div
          aria-hidden
          className="absolute inset-y-0 left-3 w-1 border-x border-white/20"
        />
        <span
          aria-hidden
          className="absolute top-0 right-8 h-16 w-7 bg-[#e14050] [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)]"
        />
        <LibraryKey className="mx-auto w-full max-w-[24rem]" />
        <div className="px-8 pb-8 lg:px-12">
          <h2 className="text-[1.625rem] leading-tight font-bold tracking-tight">
            {text(
              locale,
              "Your courses, on every device",
              "选课进度，随身带走",
            )}
          </h2>
          <p className="mt-3 max-w-[32ch] text-body leading-relaxed text-[#e4dcd5]">
            {text(
              locale,
              "Sync saved courses, your plan and calendars. Choose what stays on this device.",
              "同步收藏、学期规划和日程。哪些内容只留在这台设备，由你决定。",
            )}
          </p>
        </div>
      </aside>
      <section className="min-w-0 md:py-4">
        <div className="mb-5 flex items-center justify-between">
          <LibraryKey className="mr-3 w-[5.25rem] shrink-0 md:hidden" />
          <ToggleGroup
            type="single"
            value={mode === "register" ? "register" : "password"}
            onValueChange={(next) => {
              if (next === "register" || next === "password") change(next);
            }}
            aria-label={text(locale, "Account access", "账号入口")}
            spacing={4}
            className="flex-1 justify-end gap-x-4 rounded-none md:justify-start [&_button]:min-h-11 [&_button]:rounded-none [&_button]:border-b-2 [&_button]:border-transparent [&_button]:bg-transparent! [&_button]:px-0! [&_button]:text-control [&_button]:font-medium [&_button]:text-muted-foreground [&_button:hover]:text-primary [&_button[data-state=on]]:border-primary [&_button[data-state=on]]:text-primary"
            disabled={busy}
          >
            <ToggleGroupItem value="password">
              {text(locale, "Sign in", "登录")}
            </ToggleGroupItem>
            <ToggleGroupItem value="register">
              {text(locale, "Create account", "注册")}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="mb-4 [&_h2]:m-[0_0_9px] [&_h2]:text-section-title [&_h2]:font-bold [&_h2]:tracking-[-0.025em] [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.7] [&_p]:text-muted-foreground">
          <h1 className="mb-1 text-page-title font-semibold">
            {text(
              locale,
              mode === "register"
                ? "Create an account"
                : mode === "reset"
                  ? "Reset your password"
                  : "Sign in to your account",
              mode === "register"
                ? "创建账号"
                : mode === "reset"
                  ? "重置登录密码"
                  : "登录账号",
            )}
          </h1>
          <p className={!sent && mode === "password" ? "sr-only" : ""}>
            {text(
              locale,
              sent
                ? "Enter the code sent to your email."
                : mode === "register"
                  ? "Register with your email address."
                  : mode === "passkey"
                    ? "Enter your email, then use a passkey on your device."
                    : mode === "reset"
                      ? "Verify your email to set a new password."
                      : mode === "email"
                        ? "We’ll send a sign-in code to your email."
                        : "Email + account password.",
              sent
                ? "输入邮件中的验证码。"
                : mode === "register"
                  ? "使用邮箱注册账号。"
                  : mode === "passkey"
                    ? "输入邮箱后，使用设备上的通行密钥登录。"
                    : mode === "reset"
                      ? "通过邮件验证码，为账号设置新密码。"
                      : mode === "email"
                        ? "我们会向你的邮箱发送登录验证码。"
                        : "邮箱 + 账号密码。",
            )}
          </p>
        </div>
        {mode !== "register" && mode !== "reset" ? (
          <ToggleGroup
            type="single"
            value={mode}
            onValueChange={(next) => {
              if (next === "password" || next === "passkey" || next === "email")
                change(next);
            }}
            aria-label={text(locale, "Sign-in method", "登录方式")}
            spacing={1}
            className="mb-5 grid w-full grid-cols-3 gap-0 rounded-none border-b border-border [&_button]:min-h-11 [&_button]:rounded-none [&_button]:px-1! [&_button]:text-control [&_button]:font-medium [&_button]:hover:bg-secondary [&_button_svg]:shrink-0 max-[360px]:[&_button_svg]:hidden [&_button[data-state=on]]:bg-[#e9e4d9] [&_button[data-state=on]]:text-[#35283d] [&_button[data-state=on]]:shadow-[inset_0_-2px_#35283d]"
            disabled={busy}
            size="sm"
          >
            {(
              [
                {
                  value: "password",
                  label: text(locale, "Password", "密码"),
                  Icon: KeyRound,
                },
                {
                  value: "passkey",
                  label: text(locale, "Passkey", "通行密钥"),
                  Icon: Fingerprint,
                },
                {
                  value: "email",
                  label: text(locale, "Email code", "验证码"),
                  Icon: Mail,
                },
              ] as const
            ).map(({ value, label, Icon }) => (
              <ToggleGroupItem value={value} key={value}>
                <Icon size={16} aria-hidden="true" />
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : null}
        <DraftForm
          guard={
            mode === "register" ||
            mode === "reset" ||
            (mode === "email" && sent)
          }
          onSubmit={(e) => {
            e.preventDefault();
            void run(submit);
          }}
          className="grid gap-4 [&_label:not([data-consent])]:grid [&_label:not([data-consent])]:gap-1.5 [&_label:not([data-consent])]:text-control [&_label:not([data-consent])]:font-medium [&_label:not([data-consent])]:text-secondary-foreground"
          aria-busy={busy}
        >
          {mode === "register" ? (
            <label>
              {text(locale, "Display name", "昵称")}
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={60}
                autoComplete="nickname"
                disabled={sent || busy}
                placeholder={text(
                  locale,
                  "How should we call you?",
                  "希望我们如何称呼你？",
                )}
              />
            </label>
          ) : null}
          <label>
            {text(locale, "Email", "邮箱")}
            <Input
              type="email"
              autoComplete="username"
              name="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              required
              maxLength={254}
              disabled={busy || sent}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          {mode === "password" || mode === "register" || mode === "reset" ? (
            <div className="grid gap-2">
              <label htmlFor={passwordId}>
                {text(
                  locale,
                  mode === "reset" ? "New password" : "Password",
                  mode === "reset" ? "新密码" : "密码",
                )}
              </label>
              <div className="relative">
                <Input
                  id={passwordId}
                  className="pe-11 max-sm:pe-10"
                  type={visible ? "text" : "password"}
                  autoComplete={
                    mode === "password" ? "current-password" : "new-password"
                  }
                  value={password}
                  minLength={mode === "password" ? 1 : 8}
                  maxLength={128}
                  required
                  disabled={busy || (mode === "register" && sent)}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "password"
                      ? text(locale, "Your password", "请输入密码")
                      : text(locale, "At least 8 characters", "至少 8 个字符")
                  }
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="absolute end-0 top-1/2 size-11 -translate-y-1/2 text-muted-foreground"
                  type="button"
                  aria-label={text(
                    locale,
                    visible ? "Hide password" : "Show password",
                    visible ? "隐藏密码" : "显示密码",
                  )}
                  onClick={() => setVisible((x) => !x)}
                >
                  {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                </Button>
              </div>
            </div>
          ) : null}
          {mode === "passkey" ? (
            <div className="flex items-center gap-3 border-l-2 border-[#846440] bg-[#f4ebd9] p-3 text-[#665128] [&_small]:mt-[5px] [&_small]:block [&_small]:text-meta [&_small]:leading-[1.6] [&_small]:font-normal [&_small]:text-muted-foreground [&_span]:text-control [&_span]:font-medium [&_span]:text-foreground">
              <Fingerprint size={22} aria-hidden="true" />
              <span>
                {text(
                  locale,
                  "Your email + your device",
                  "邮箱 + 设备通行密钥",
                )}
                <small>
                  {text(
                    locale,
                    "Use a passkey already added to this account.",
                    "请选择已为此账号添加的通行密钥。",
                  )}
                </small>
              </span>
            </div>
          ) : null}
          {sent ? (
            <OtpInput
              value={otp}
              onChange={setOtp}
              label={text(locale, "Verification code", "验证码")}
              autoFocus
              disabled={busy}
            />
          ) : null}
          <label
            data-consent
            className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-2 text-meta leading-normal text-secondary-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2"
          >
            <input
              className="mt-0.5 size-4 accent-primary"
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              required
              disabled={busy}
            />
            <span>
              {text(locale, "I agree to the ", "我已阅读并同意")}
              <Link href="/legal/terms" target="_blank">
                {text(locale, "Terms", "使用条款")}
              </Link>
              {text(locale, " and ", "及")}
              <Link href="/legal/privacy" target="_blank">
                {text(locale, "Privacy Notice", "隐私说明")}
              </Link>
              。
              <Link href="/legal/security" target="_blank">
                {text(locale, "Account data & security", "账号数据与安全")}
              </Link>
            </span>
          </label>
          {notice ? (
            <p
              role="status"
              className="m-0 border-l-[3px] border-primary bg-accent px-3 py-2 text-control leading-normal text-accent-foreground"
            >
              {notice}
            </p>
          ) : null}
          <Button
            type="submit"
            className="min-h-12 w-full rounded-md text-body font-semibold"
            disabled={
              busy ||
              !accepted ||
              ((mode === "email" || mode === "register" || mode === "reset") &&
                !emailEnabled) ||
              (!sent &&
                mode !== "password" &&
                mode !== "passkey" &&
                cooldown > 0)
            }
          >
            {busy ? (
              <LoaderCircle
                size={17}
                className="[animation:ui-components-account-account-account-spin_800ms_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
              />
            ) : mode === "passkey" ? (
              <Fingerprint size={18} />
            ) : null}
            {text(
              locale,
              busy
                ? "Please wait…"
                : mode === "passkey"
                  ? "Verify with your device"
                  : mode === "password"
                    ? "Sign in"
                    : !sent
                      ? cooldown > 0
                        ? "Send code in " + cooldown + "s"
                        : "Send verification code"
                      : mode === "register"
                        ? "Create account"
                        : mode === "reset"
                          ? "Reset password"
                          : "Verify and sign in",
              busy
                ? "请稍候…"
                : mode === "passkey"
                  ? "验证设备并登录"
                  : mode === "password"
                    ? "登录"
                    : !sent
                      ? cooldown > 0
                        ? cooldown + " 秒后可发送"
                        : "发送验证码"
                      : mode === "register"
                        ? "完成注册"
                        : mode === "reset"
                          ? "重置密码"
                          : "验证并登录",
            )}
            {!busy ? <ArrowRight size={16} /> : null}
          </Button>
          <div className="flex justify-between gap-3 [&_button]:min-h-9 [&_button]:cursor-pointer [&_button]:bg-transparent [&_button]:p-[3px_0] [&_button]:text-meta [&_button]:text-muted-foreground [&_button]:[border:0] [&_button:disabled]:cursor-default [&_button:disabled]:opacity-[0.55] [&_button:hover]:text-primary">
            {sent ? (
              <>
                <button
                  type="button"
                  disabled={busy || cooldown > 0}
                  onClick={() => void run(send)}
                >
                  {cooldown
                    ? text(
                        locale,
                        "Resend in " + cooldown + "s",
                        cooldown + " 秒后重发",
                      )
                    : text(locale, "Resend code", "重新发送")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setNotice("");
                    setSent(false);
                    setOtp("");
                  }}
                >
                  {text(locale, "Change details", "修改信息")}
                </button>
              </>
            ) : mode === "password" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => change("reset")}
              >
                {text(locale, "Set or reset password", "设置或重置密码")}
              </button>
            ) : mode === "reset" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => change(emailEnabled ? "email" : "password")}
              >
                {text(locale, "Back to sign in", "返回登录")}
              </button>
            ) : null}
          </div>
        </DraftForm>
        {!emailEnabled ? (
          <p className="m-0 border-l-[3px] border-[#b4833e] bg-[#f7eedc] px-3 py-2 text-meta leading-relaxed text-[#6f4d1a]">
            {text(
              locale,
              "Email is unavailable. Existing passwords and passkeys still work.",
              "邮件服务暂不可用，可使用已有密码或通行密钥登录。",
            )}
          </p>
        ) : null}
        <details className="filter-match-count mt-4 border-t border-border text-control text-muted-foreground [&_form]:mt-2 [&_form]:grid [&_form]:gap-3 [&_label]:grid [&_label]:gap-2 [&_label]:font-medium [&_label]:text-secondary-foreground [&_summary]:min-h-11 [&_summary]:cursor-pointer [&_summary]:py-3 [&_summary]:hover:text-primary">
          <summary>{text(locale, "Use a recovery code", "使用恢复码")}</summary>
          <DraftForm
            onSubmit={(e) => {
              e.preventDefault();
              if (!accepted) {
                setNotice(
                  authErrorMessage(locale, { code: "POLICY_REQUIRED" }),
                );
                return;
              }
              void run(async () => {
                const result = await authClient.$fetch("/recovery/verify", {
                  method: "POST",
                  headers,
                  body: { code: recovery },
                });
                if (!result.error) {
                  setRecovery("");
                  await onSignedIn();
                }
                return result;
              });
            }}
          >
            <label>
              {text(locale, "Recovery code", "恢复码")}
              <Input
                value={recovery}
                onChange={(e) => setRecovery(e.target.value)}
                autoComplete="off"
                required
                maxLength={100}
              />
            </label>
            <Button variant="outline" disabled={busy || !accepted}>
              {text(locale, "Continue", "继续")}
            </Button>
          </DraftForm>
        </details>
      </section>
    </div>
  );
}
