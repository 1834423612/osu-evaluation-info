"use client";
import { PageHeader } from "@/components/ui/page-header";
import { PlannerArtwork } from "./planner-paper";
import { SemesterHeading, SemesterLine } from "./semester-lines";
import { SeasonMark } from "./semester-visuals";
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
            ) : snapshot && !isPending && !session?.user ? (
              <Button asChild size="sm">
                <a href={"/account?planShare=" + encodeURIComponent(id)}>
                  <Iconify iconify="lucide:bookmark" size={16} />
                  {t("Sign in", "登录")}
                  <Iconify iconify="lucide:arrow-right" size={14} />
                </a>
              </Button>
            ) : null
          }
        />
        {snapshot && !copied && (
          <p className="mb-4 flex items-start gap-2 text-meta leading-snug text-slate-600">
            <Iconify
              iconify="lucide:info"
              className="mt-0.5 shrink-0"
              size={16}
            />
            {session?.user
              ? t(
                  "Read-only snapshot. Save a copy to change courses without affecting the original.",
                  "这是只读快照。转存后可以调整自己的课程，原方案不受影响。",
                )
              : t(
                  "Read-only snapshot. Sign in to save a copy of this plan.",
                  "这是只读快照。登录后可将规划转存至自己的账号。",
                )}
          </p>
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
          <>
            {snapshot.semesters.length > 1 && (
              <nav
                className="mb-4 flex snap-x snap-proximity [scrollbar-width:thin] gap-2 overflow-x-auto overscroll-x-contain pb-1"
                aria-label={t("Jump to semester", "跳转至学期")}
              >
                {snapshot.semesters.map(({ term }) => (
                  <Button
                    type="button"
                    variant="outline"
                    key={term}
                    className="h-11 shrink-0 snap-start gap-2 rounded-xl border-slate-200 bg-white px-2.5 text-meta font-medium shadow-none hover:bg-slate-50"
                    onClick={() => {
                      const panel = document.getElementById(
                        "shared-term-" + term,
                      );
                      panel?.focus({ preventScroll: true });
                      panel?.scrollIntoView({
                        block: "start",
                        behavior: "instant",
                      });
                    }}
                  >
                    <SeasonMark term={term} size={26} />
                    {semesterLabel(term, locale)}
                  </Button>
                ))}
              </nav>
            )}
            <div
              className={
                snapshot.semesters.length === 1
                  ? "mx-auto grid max-w-2xl"
                  : "grid grid-cols-[repeat(auto-fit,minmax(min(19rem,100%),1fr))] items-start gap-4"
              }
            >
              {snapshot.semesters.map((semester) => {
                const { term, courses, placeholders } = semester;
                const known = courses.reduce(
                  (sum, c) => sum + (c.credits ?? 0),
                  0,
                );
                const unknown = courses.filter(
                  (c) => c.credits === null,
                ).length;
                const pending = unknown > 0 && unknown === courses.length;
                return (
                  <section
                    key={term}
                    id={"shared-term-" + term}
                    tabIndex={-1}
                    aria-label={semesterLabel(term, locale)}
                    className="min-w-0 scroll-mt-28 rounded-2xl border border-slate-200 bg-white px-4 shadow-xs outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <SemesterHeading
                      term={term}
                      locale={locale}
                      heading="h2"
                      summary={
                        <>
                          <CampusLabel
                            value={semester.campus}
                            locale={locale}
                          />
                          <span>
                            {countLabel(
                              locale,
                              courses.length,
                              "course",
                              "courses",
                              "门课程",
                            )}
                          </span>
                        </>
                      }
                      credits={pending || !courses.length ? "—" : known}
                      unit={
                        pending
                          ? t("Credits pending", "学分待核验")
                          : unknown
                            ? t(
                                known === 1 ? "known credit" : "known credits",
                                "已知学分",
                              )
                            : t(known === 1 ? "credit" : "credits", "学分")
                      }
                    />
                    <ul className="divide-y divide-slate-200/90 border-t border-slate-200">
                      {courses.map((course) => (
                        <li
                          key={course.subject + course.number}
                          className="py-3.5"
                        >
                          <SemesterLine
                            subject={course.subject}
                            code={
                              <span>
                                {course.subject} {course.number}
                              </span>
                            }
                            title={course.title}
                            credits={
                              course.credits === null
                                ? t("Pending", "待确认")
                                : course.credits + " " + t("cr", "学分")
                            }
                            meta={
                              Boolean(
                                course.campus ||
                                course.section ||
                                course.sections?.length,
                              ) && (
                                <>
                                  {course.campus && (
                                    <CampusLabel
                                      value={course.campus}
                                      locale={locale}
                                    />
                                  )}
                                  {course.section && (
                                    <span>
                                      {t("Section", "班次")} {course.section}
                                    </span>
                                  )}
                                  {course.sections?.length ? (
                                    <span>
                                      {t("Class numbers", "教学班号")} ·{" "}
                                      {course.sections.join(" · ")}
                                    </span>
                                  ) : null}
                                </>
                              )
                            }
                          />
                        </li>
                      ))}
                      {placeholders?.map((slot, index) => (
                        <li key={"slot-" + index} className="py-3.5">
                          <SemesterLine
                            code={t("Elective slot", "待定课程")}
                            title={slot.title}
                            credits={
                              slot.credits === null
                                ? t("Pending", "待确认")
                                : slot.credits + " " + t("cr", "学分")
                            }
                          />
                        </li>
                      ))}
                    </ul>
                    {!courses.length && !placeholders?.length ? (
                      <p className="py-6 text-center text-control text-muted-foreground">
                        {t("No courses planned yet", "尚未安排课程")}
                      </p>
                    ) : null}
                    {unknown || placeholders?.length ? (
                      <div className="border-t border-slate-200 py-3 text-meta leading-relaxed text-slate-600">
                        {unknown > 0 && (
                          <p>
                            {countLabel(
                              locale,
                              unknown,
                              "course with unconfirmed credits",
                              "courses with unconfirmed credits",
                              "门课程学分待确认",
                            )}
                          </p>
                        )}
                        {!!placeholders?.length && (
                          <p>
                            {t(
                              "Elective slots are excluded from the total.",
                              "合计未计入待定课程。",
                            )}
                          </p>
                        )}
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          </>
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
