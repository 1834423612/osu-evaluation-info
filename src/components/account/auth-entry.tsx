"use client";
import { useActionNotice } from "@/hooks/use-action-notice";
import Link from "next/link";
import { POLICY_VERSION } from "@/content/legal/policy";
import {
  confirmDiscard,
  DraftForm,
  useDraftGuard,
} from "@/components/forms/draft-guard";
import { useEffect, useState } from "react";
import {
  Fingerprint,
  ArrowRight,
  LoaderCircle,
  ShieldCheck,
  BookOpen,
  Bookmark,
  Cloud,
  Eye,
  EyeOff,
  Mail,
  KeyRound,
} from "@/components/ui/icons";
import { authErrorMessage } from "@/lib/auth/errors";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { BrandMascot } from "@/components/brand/brand-mascot";
import { text, type Locale } from "@/lib/i18n";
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
      className="surface-panel mx-auto my-4 grid min-h-[560px] max-w-5xl grid-cols-[0.9fr_1.1fr] overflow-hidden rounded-xl border border-border bg-card max-md:grid-cols-1"
      data-telemetry-private
    >
      <aside className="flex flex-col justify-between gap-6 bg-muted/50 p-8 max-md:hidden [&_h2]:m-0 [&_h2]:text-section-title [&_p]:mt-3 [&_p]:max-w-[38ch] [&_p]:text-body [&_p]:leading-relaxed [&_p]:text-muted-foreground">
        <h2>
          {text(locale, "Your courses and plans", "课程与规划，随时可用。")}
        </h2>
        <p>
          {text(
            locale,
            "Sign in to sync saved courses, timetables and calendars across your devices.",
            "登录后，在不同设备间同步收藏、学期规划与日历。",
          )}
        </p>
        <div className="flex [flex:1] flex-col items-center justify-center py-7">
          <BrandMascot size={164} expression="belly-laugh" eager />
          <div className="flex w-full max-w-72 items-center gap-3 rounded-lg border border-border bg-card p-4 text-primary [&_small]:mt-1 [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_span]:text-control [&_span]:font-medium">
            <BookOpen size={18} />
            <span>
              {text(locale, "Your next great class", "下一门心仪好课")}
              <small>
                {text(
                  locale,
                  "Saved, organized, ready.",
                  "收藏妥当，随时出发。",
                )}
              </small>
            </span>
            <Bookmark size={17} />
          </div>
        </div>
        <div className="course-credits preview-summary-label helper-text flex items-center gap-[9px] text-meta text-muted-foreground">
          <Cloud size={16} />
          {text(
            locale,
            "One account. Your favorites, everywhere.",
            "一个账号，随处接续你的收藏。",
          )}
        </div>
      </aside>
      <section className="m-auto w-full max-w-122.5 p-[36px_40px] [@media_(max-width:_640px)]:p-[26px_22px] [@media_(max-width:_850px)]:p-[30px_26px]">
        <div className="mb-7.5 flex rounded-[12px] p-1 [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_button]:[flex:1] [&_button]:cursor-pointer [&_button]:rounded-[8px] [&_button]:bg-transparent [&_button]:p-2.5 [&_button]:text-control [&_button]:text-muted-foreground [&_button]:[border:0] [&_button]:[transition:background_160ms,_color_160ms] [&_button:disabled]:cursor-default [&_button:disabled]:opacity-[0.6] [&_button[aria-pressed='true']]:bg-card [&_button[aria-pressed='true']]:font-semibold [&_button[aria-pressed='true']]:text-foreground [&_button[aria-pressed='true']]:[box-shadow:0_2px_8px_#29252a0a] [@media_(prefers-reduced-motion:_reduce)]:[&_button]:[transition:none]">
          <button
            type="button"
            aria-pressed={mode !== "register"}
            disabled={busy}
            onClick={() => change("password")}
          >
            {text(locale, "Sign in", "登录")}
          </button>
          <button
            type="button"
            aria-pressed={mode === "register"}
            disabled={busy}
            onClick={() => change("register")}
          >
            {text(locale, "Create account", "注册")}
          </button>
        </div>
        <div className="mb-6.5 [&_h2]:m-[0_0_9px] [&_h2]:text-section-title [&_h2]:font-bold [&_h2]:tracking-[-0.025em] [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.7] [&_p]:text-muted-foreground">
          <span className="mb-4.5 grid h-11.5 w-11.5 [place-items:center] rounded-[14px] bg-accent text-primary [border:1px_solid_var(--accent-border)]">
            <ShieldCheck size={23} />
          </span>
          <h2>
            {text(
              locale,
              mode === "register"
                ? "Make yourself at home"
                : mode === "reset"
                  ? "A fresh start"
                  : "Welcome back",
              mode === "register"
                ? "开启你的课程收藏"
                : mode === "reset"
                  ? "重置登录密码"
                  : "欢迎回来",
            )}
          </h2>
          <p>
            {text(
              locale,
              sent
                ? "Enter the code sent to your email."
                : mode === "register"
                  ? "Keep your plans close, on every device."
                  : mode === "passkey"
                    ? "Email + device passkey. No password."
                    : mode === "reset"
                      ? "Verify your email to set a new password."
                      : mode === "email"
                        ? "Email + verification code."
                        : "Email + account password.",
              sent
                ? "输入邮件中的验证码。"
                : mode === "register"
                  ? "在每台设备上，接续你的选课计划。"
                  : mode === "passkey"
                    ? "邮箱 + 设备通行密钥，无需密码。"
                    : mode === "reset"
                      ? "通过邮件验证码，为账号设置新密码。"
                      : mode === "email"
                        ? "邮箱 + 邮件验证码。"
                        : "邮箱 + 账号密码。",
            )}
          </p>
        </div>
        {mode !== "register" && mode !== "reset" ? (
          <div
            className="m-[0_0_22px] grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-1.5 [&_button]:flex [&_button]:min-h-11 [&_button]:cursor-pointer [&_button]:items-center [&_button]:justify-center [&_button]:gap-1.5 [&_button]:rounded-[10px] [&_button]:bg-card [&_button]:p-[8px_4px] [&_button]:text-meta [&_button]:text-muted-foreground [&_button]:[border:1px_solid_var(--line)] [&_button]:[transition:background_160ms,_border-color_160ms,_color_160ms] [&_button:disabled]:cursor-default [&_button:disabled]:opacity-[0.6] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[3px] [&_button[aria-pressed='true']]:[border-color:var(--accent-border)] [&_button[aria-pressed='true']]:bg-accent [&_button[aria-pressed='true']]:font-semibold [&_button[aria-pressed='true']]:text-accent-foreground [@media_(prefers-reduced-motion:_reduce)]:[&_button]:[transition:none]"
            role="group"
            aria-label={text(locale, "Sign-in method", "登录方式")}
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
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                disabled={busy}
                onClick={() => change(value)}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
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
          className="grid gap-4.5 [&_input]:min-h-11.5 [&_input]:w-full [&_input]:rounded-[10px] [&_input]:bg-card [&_input]:p-[11px_13px] [&_input]:text-control [&_input]:text-foreground [&_input]:[border:1px_solid_var(--line)] [&_input]:[transition:border-color_150ms,_box-shadow_150ms] [&_input:disabled]:text-muted-foreground [&_input:disabled]:[background:var(--subtle-surface)] [&_input:focus-visible]:[outline:2px_solid_var(--ring)] [&_input:focus-visible]:outline-offset-[3px] [&_label]:grid [&_label]:gap-2 [&_label]:text-meta [&_label]:font-medium [&_label]:text-secondary-foreground [@media_(prefers-reduced-motion:_reduce)]:[&_input]:[transition:none]"
          aria-busy={busy}
        >
          {mode === "register" ? (
            <label>
              {text(locale, "Display name", "昵称")}
              <input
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
            <input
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
            <label>
              {text(
                locale,
                mode === "reset" ? "New password" : "Password",
                mode === "reset" ? "新密码" : "密码",
              )}
              <div className="relative [&_button]:absolute [&_button]:top-[3px] [&_button]:right-[3px] [&_button]:grid [&_button]:h-10 [&_button]:w-10 [&_button]:cursor-pointer [&_button]:[place-items:center] [&_button]:rounded-[8px] [&_button]:bg-transparent [&_button]:text-muted-foreground [&_button]:[border:0] [&_input]:pr-11.5">
                <input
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
                      ? undefined
                      : text(locale, "At least 8 characters", "至少 8 个字符")
                  }
                />
                <button
                  type="button"
                  aria-label={text(
                    locale,
                    visible ? "Hide password" : "Show password",
                    visible ? "隐藏密码" : "显示密码",
                  )}
                  onClick={() => setVisible((x) => !x)}
                >
                  {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
          ) : null}
          {mode === "passkey" ? (
            <div className="flex items-center gap-3 rounded-[12px] p-[15px] text-primary [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_small]:mt-[5px] [&_small]:block [&_small]:text-meta [&_small]:leading-[1.6] [&_small]:font-normal [&_small]:text-muted-foreground [&_span]:text-control [&_span]:font-medium [&_span]:text-foreground">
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
          <label className="flex! items-start gap-[9px]! text-meta! leading-[1.8] font-normal! [&_a]:text-primary [&_a]:underline [&_a]:[text-underline-offset:3px] [&_input]:mt-[3px] [&_input]:h-4 [&_input]:min-h-4 [&_input]:w-4 [&_input]:shrink-0 [&_input]:p-0 [&_input]:[accent-color:var(--primary)]">
            <input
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
              className="m-0 rounded-[10px] bg-accent p-[12px_14px] text-meta leading-[1.7] text-accent-foreground"
            >
              {notice}
            </p>
          ) : null}
          <Button
            type="submit"
            className="min-h-11.5 w-full rounded-[11px] text-control"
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
          <div className="flex justify-between gap-3 [&_button]:min-h-7.5 [&_button]:cursor-pointer [&_button]:bg-transparent [&_button]:p-[3px_0] [&_button]:text-meta [&_button]:text-muted-foreground [&_button]:[border:0] [&_button:disabled]:cursor-default [&_button:disabled]:opacity-[0.55] [&_button:hover]:text-primary">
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
          <p className="m-0 rounded-[10px] bg-accent p-[12px_14px] text-meta leading-[1.7] text-accent-foreground">
            {text(
              locale,
              "Email is unavailable. Existing passwords and passkeys still work.",
              "邮件服务暂不可用，可使用已有密码或通行密钥登录。",
            )}
          </p>
        ) : null}
        <details className="filter-match-count mt-[25px] pt-4.5 text-meta text-muted-foreground [border-top:1px_solid_var(--line)] [&_form]:mt-3.5 [&_form]:grid [&_form]:gap-3 [&_input]:min-h-11.5 [&_input]:w-full [&_input]:rounded-[10px] [&_input]:bg-card [&_input]:p-[11px_13px] [&_input]:text-control [&_input]:text-foreground [&_input]:[border:1px_solid_var(--line)] [&_input]:[transition:border-color_150ms,_box-shadow_150ms] [&_input:focus-visible]:[outline:2px_solid_var(--ring)] [&_input:focus-visible]:outline-offset-[3px] [&_label]:grid [&_label]:gap-2 [&_label]:text-meta [&_label]:font-medium [&_label]:text-secondary-foreground [&_summary]:cursor-pointer">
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
              <input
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
