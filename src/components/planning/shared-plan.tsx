"use client";
import { PageHeader } from "@/components/ui/page-header";
import { PlannerArtwork, TermRibbon } from "./planner-paper";
import { PlanningShell } from "./planning-surface";
import { useRef, useEffect, useState, useSyncExternalStore } from "react";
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
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  return (
    <SharedPlanContent
      key={JSON.stringify([id, account])}
      account={account}
      id={id}
    />
  );
}
function SharedPlanContent({
  id,
  account,
}: {
  id: string;
  account: string | null;
}) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const copyLock = useRef(false);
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
    if (
      !snapshot ||
      !account ||
      session?.user.id !== account ||
      copied ||
      copyLock.current
    )
      return;
    copyLock.current = true;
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
      copyLock.current = false;
    }
  }
  return (
    <>
      <AppHeader active="planning" />
      <PlanningShell
        id="main-content"
        tabIndex={-1}
        className="rr-block max-w-360 text-foreground"
        data-telemetry-private
      >
        <a
          className="mb-3 inline-flex min-h-9 items-center gap-1 text-control font-medium text-primary hover:underline"
          href="/planning"
        >
          <Iconify iconify="lucide:arrow-left" size={16} />
          {t("Semester planner", "学期规划")}
        </a>
        <PageHeader
          title={
            <span className="flex min-w-0 items-center gap-3 wrap-anywhere">
              <PlannerArtwork />
              {snapshot?.title ?? t("Shared semester plan", "分享的学期规划")}
            </span>
          }
          description={
            snapshot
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
                  snapshot.semesters.reduce((n, s) => n + s.courses.length, 0),
                  "course",
                  "courses",
                  "门课程",
                ) +
                " · " +
                sharingDate(expiry, locale)
              : null
          }
          actions={
            snapshot && account && session?.user.id === account ? (
              <div className="flex flex-wrap items-center gap-2">
                {copied ? (
                  <Button asChild size="sm" variant="outline">
                    <a href={"/planning?plan=" + copied}>
                      {t("Open my plan", "打开我的方案")}
                      <Iconify
                        iconify="lucide:arrow-right"
                        size={14}
                        aria-hidden="true"
                      />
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
            ) : null
          }
        />
        {snapshot && !copied && (
          <p className="mb-3 flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-meta text-muted-foreground">
            <Iconify iconify="lucide:info" className="shrink-0" size={16} />
            {t(
              "Read-only snapshot. Save a copy to change courses without affecting the original.",
              "这是只读快照。转存后可以调整自己的课程，原方案不受影响。",
            )}
          </p>
        )}
        {snapshot && !isPending && !session?.user && (
          <aside className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-primary/20 bg-accent/50 px-4 py-3">
            <p className="flex items-center gap-2 text-control font-semibold">
              <Iconify
                iconify="lucide:bookmark"
                size={16}
                className="shrink-0 text-primary"
              />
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
            className="mb-3 rounded-lg bg-muted p-3 text-control wrap-anywhere"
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
                  className="min-w-0 overflow-hidden rounded-xl border border-border bg-card wrap-anywhere"
                  key={semester.term}
                >
                  <header className="flex items-start gap-3 border-b border-border bg-success-soft px-4 pb-3">
                    <TermRibbon term={semester.term} />
                    <div className="min-w-0">
                      <h2 className="mb-1 pt-2 text-section-title font-semibold">
                        {semesterLabel(semester.term, locale)}
                      </h2>
                      <p className="text-meta text-muted-foreground">
                        <CampusLabel value={semester.campus} locale={locale} />{" "}
                        ·{" "}
                        {countLabel(
                          locale,
                          semester.courses.length,
                          "course",
                          "courses",
                          "门课程",
                        )}{" "}
                        ·{" "}
                        {countLabel(locale, known, "credit", "credits", "学分")}
                        {unknown
                          ? " + " + unknown + " " + t("unconfirmed", "门待确认")
                          : ""}
                      </p>
                    </div>
                  </header>
                  <ul className="m-0 p-0 [list-style:none] [&_li]:grid [&_li]:gap-[7px] [&_li]:p-[10px_14px] [&_li_+_li]:[border-top:1px_solid_var(--line)] [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.5] [&_small]:text-meta [&_small]:text-muted-foreground">
                    {semester.courses.map((course, index) => (
                      <li key={course.subject + course.number + index}>
                        <div className="flex justify-between gap-3 text-control">
                          <strong>
                            {course.subject} {course.number}
                            {course.campus && (
                              <>
                                {" "}
                                ·{" "}
                                <CampusLabel
                                  value={course.campus}
                                  locale={locale}
                                />
                              </>
                            )}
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
                          <strong className="min-w-0">{slot.title}</strong>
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
                    <p className="p-4 text-control text-muted-foreground">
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
