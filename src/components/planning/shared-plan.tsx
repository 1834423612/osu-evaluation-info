"use client";
import { PlanningShell } from "./planning-surface";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import { authClient } from "@/lib/auth/client";
import { countLabel, text } from "@/lib/i18n";
import { browserUuid } from "@/lib/uuid";
import { emptyPlan } from "@/lib/planning/model";
import {
  planShareSchema,
  copyPlanShare,
  type PlanShare,
} from "@/lib/planning/share-snapshot";
import {
  planningScope,
  subscribePlanningScope,
  planningState,
  savePlanningLocal,
} from "@/lib/planning/client-sync";
import { CampusLabel } from "@/components/ui/campus-label";
import { semesterLabel } from "@/lib/planning/workspace";
import { linkCapability, sharingDate } from "@/lib/saved/share-links";
export function SharedPlan({ id }: { id: string }) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  const { data: session, isPending } = authClient.useSession();
  const [snapshot, setSnapshot] = useState<PlanShare | null>(null);
  const [expiry, setExpiry] = useState<string | null>(null);
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(""),
    [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/planning/shares/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, capability: linkCapability("planning", id) }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const body = await response.json();
        if (!controller.signal.aborted) {
          setSnapshot(planShareSchema.parse(body.snapshot));
          setExpiry(body.expiresAt);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [id]);
  async function copy() {
    if (!snapshot || !account || session?.user.id !== account || copied) return;
    setBusy(true);
    setNotice("");
    try {
      const current = planningState(account).plan,
        key = browserUuid();
      await savePlanningLocal(
        account,
        current,
        copyPlanShare(current ?? emptyPlan(), snapshot, key, browserUuid),
      );
      setCopied(key);
      setNotice(
        t(
          "Saved as an independent plan. Your personal academic plan is retained.",
          "已转存为独立方案，个人学业规划已保留。",
        ),
      );
    } catch {
      setNotice(
        t(
          "Could not save. Check local storage and your independent plan limit.",
          "转存失败，请检查本地存储与独立方案数量上限。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader active="planning" />
      <PlanningShell
        id="main-content"
        tabIndex={-1}
        className={
          "m-auto max-w-360 p-[32px_clamp(16px,_4vw,_48px)_64px] text-foreground" +
          " rr-block"
        }
        data-telemetry-private
      >
        <header className="flex flex-wrap items-start justify-between gap-5 pb-6 [&_h1]:m-[8px_0_12px] [&_h1]:text-page-title [&_h1]:tracking-[-0.025em] [&_p]:m-0 [&_p]:max-w-[65ch] [&_p]:text-control [&_p]:leading-[1.6] [&_p]:text-muted-foreground">
          <div>
            <a href="/planning">{t("Semester planner", "学期规划")}</a>
            <h1>
              {snapshot?.title ?? t("Shared semester plan", "分享的学期规划")}
            </h1>
            <p>
              {snapshot
                ? countLabel(
                    locale,
                    snapshot.semesters.length,
                    "semester",
                    "semesters",
                    "个学期",
                  ) +
                  " · " +
                  countLabel(
                    locale,
                    snapshot.semesters.reduce(
                      (n, s) => n + s.courses.length,
                      0,
                    ),
                    "course",
                    "courses",
                    "门课程",
                  ) +
                  " · " +
                  sharingDate(expiry, locale)
                : null}
            </p>
          </div>
          {snapshot && account && session?.user.id === account ? (
            <div className="flex flex-wrap items-center gap-2">
              {copied ? (
                <Button asChild size="sm" variant="outline">
                  <a href={"/planning?plan=" + copied}>
                    {t("Open my plan", "打开我的方案")}
                    <Iconify iconify="lucide:arrow-right" size={14} aria-hidden="true" />
                  </a>
                </Button>
              ) : (
                <Button disabled={busy} onClick={() => void copy()}>
                  <Iconify iconify="lucide:copy" size={15} />
                  {busy
                    ? t("Saving…", "正在转存…")
                    : t("Save to my account", "一键转存至我的账号")}
                </Button>
              )}
            </div>
          ) : null}
        </header>
        {snapshot && !isPending && !session?.user && (
          <aside className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-primary/20 bg-accent/50 px-4 py-3">
            <p className="flex items-center gap-2 text-control font-semibold">
              <Iconify iconify="lucide:bookmark" size={16} className="shrink-0 text-primary" />
              {t("Save a copy of this plan", "将这个规划保存到我的账号")}
            </p>
            <Button asChild size="sm">
              <a href={"/account?planShare=" + encodeURIComponent(id)}>
                {t("Sign in", "登录")}
                <Iconify iconify="lucide:arrow-right" size={14} />
              </a>
            </Button>
          </aside>
        )}
        {notice ? (
          <p
            className="rounded-[8px] p-3 wrap-anywhere [background:var(--subtle-surface)] [&_a]:text-primary [&_a]:[text-underline-offset:3px]"
            role="status"
          >
            {notice}
          </p>
        ) : null}
        {error ? (
          <section className="max-w-xl rounded-xl border border-border bg-card p-6">
            <p role="alert">
              {t(
                "This link expired, was revoked, or is missing its access key. Open the complete original link.",
                "链接已过期、已撤销，或缺少访问密钥，请使用原始完整链接。",
              )}
            </p>
            <a
              className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary underline"
              href="/planning"
            >
              {t("Go to my semester plan", "返回我的学期规划")}
            </a>
          </section>
        ) : snapshot ? (
          <div className="grid grid-cols-[repeat(auto-fit,_minmax(min(290px,_100%),_1fr))] items-start gap-4.5">
            {snapshot.semesters.map((semester) => {
              const known = semester.courses.reduce(
                  (n, c) => n + (c.credits ?? 0),
                  0,
                ),
                unknown = semester.courses.filter(
                  (c) => c.credits === null,
                ).length;
              return (
                <section
                  className="overflow-hidden rounded-[12px] bg-card [border:1px_solid_var(--line)] [&_>_header]:grid [&_>_header]:gap-2 [&_>_header]:p-4.5 [&_>_header]:[background:var(--subtle-surface)] [&_h2]:m-0 [&_h2]:text-section-title [&_header_p]:m-0 [&_header_p]:text-meta [&_header_p]:text-muted-foreground"
                  key={semester.term}
                >
                  <header>
                    <h2>{semesterLabel(semester.term, locale)}</h2>
                    <p>
                      <CampusLabel value={semester.campus} locale={locale} /> ·{" "}
                      {countLabel(
                        locale,
                        semester.courses.length,
                        "course",
                        "courses",
                        "门课程",
                      )}{" "}
                      · {countLabel(locale, known, "credit", "credits", "学分")}
                      {unknown
                        ? " + " + unknown + " " + t("unconfirmed", "门待确认")
                        : ""}
                    </p>
                  </header>
                  <ul className="m-0 p-0 [list-style:none] [&_li]:grid [&_li]:gap-[7px] [&_li]:p-[16px_18px] [&_li_+_li]:[border-top:1px_solid_var(--line)] [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.5] [&_small]:text-meta [&_small]:text-muted-foreground">
                    {semester.courses.map((course, index) => (
                      <li key={course.subject + course.number + index}>
                        <div className="flex justify-between gap-3 text-control">
                          <strong>
                            {course.subject} {course.number}
                          </strong>
                          <small>
                            {course.credits === null
                              ? t("Credits pending", "学分待确认")
                              : course.credits + " " + t("cr", "学分")}
                          </small>
                        </div>
                        {course.title ? <p>{course.title}</p> : null}
                        {course.section ? (
                          <small>
                            {t("Section", "班次")} {course.section}
                          </small>
                        ) : null}
                        {course.sections?.length ? (
                          <small>
                            {t("Class numbers", "教学班号")} ·{" "}
                            {course.sections.join(" · ")}
                          </small>
                        ) : null}
                      </li>
                    ))}
                    {semester.placeholders?.map((slot, index) => (
                      <li key={"slot-" + index}>
                        <div className="flex justify-between gap-3 text-control">
                          <strong>{slot.title}</strong>
                          <small>{t("Elective slot", "待定课程")}</small>
                        </div>
                        <small>
                          {slot.credits === null
                            ? t("Credits pending", "学分待确认")
                            : slot.credits + " " + t("cr", "学分")}
                        </small>
                      </li>
                    ))}
                  </ul>
                  {!semester.courses.length &&
                  !semester.placeholders?.length ? (
                    <p className="grid gap-4.5 p-5 max-[600px]:p-4 [&_:where(input,_button,_a):focus-visible]:[outline:2px_solid_var(--primary)] [&_:where(input,_button,_a):focus-visible]:outline-offset-[3px] [&_:where(input:not([type='checkbox']),_select)]:min-h-10 [&_:where(input:not([type='checkbox']),_select)]:w-full [&_:where(input:not([type='checkbox']),_select)]:min-w-0 [&_:where(input:not([type='checkbox']),_select)]:rounded-[8px] [&_:where(input:not([type='checkbox']),_select)]:bg-card [&_:where(input:not([type='checkbox']),_select)]:p-[10px_12px] [&_:where(input:not([type='checkbox']),_select)]:text-foreground [&_:where(input:not([type='checkbox']),_select)]:[border:1px_solid_var(--line)] [&_label]:grid [&_label]:gap-[7px] [&_label]:text-control [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.6] [&_p]:text-muted-foreground">
                      {t("No courses planned yet", "尚未安排课程")}
                    </p>
                  ) : null}
                </section>
              );
            })}
          </div>
        ) : (
          <p role="status">
            {t("Loading shared plan…", "正在读取分享的规划…")}
          </p>
        )}
      </PlanningShell>
      <AppFooter />
    </>
  );
}
