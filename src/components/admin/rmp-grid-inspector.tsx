"use client";
import { useEffect, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetHeader,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import {
  ExternalLink,
  FileText,
  History,
  UserRound,
} from "@/components/ui/icons";
import type { RmpAdminDetail, RmpAdminRow } from "@/lib/rmp/admin-types";
import {
  candidateTeachingEvidence,
  courseMatchReason,
} from "@/lib/rmp/course-match-reason";
import {
  gridFields,
  gridError,
  gridStates,
  gridReviewStates,
  type GridDraft,
  type GridFields,
} from "@/lib/rmp/admin-draft";
import { RmpReasonTemplates } from "./rmp-reason-templates";
import { RmpConversionLookup } from "./rmp-conversion-lookup";
export default function RmpGridInspector({
  row,
  draft,
  issue,
  zh,
  disabled,
  onClose,
  edit,
  rebase,
}: {
  row: RmpAdminRow;
  draft?: GridDraft;
  issue?: string;
  zh: boolean;
  disabled: boolean;
  onClose: () => void;
  edit: (row: RmpAdminRow, patch: Partial<GridFields>) => void;
  rebase: (row: RmpAdminRow) => void;
}) {
  const t = (a: string, b: string) => (zh ? b : a);
  const [detail, setDetail] = useState<RmpAdminDetail | null>(null),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  const { professorId, campus, token } = row;
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(
      "/api/admin/rmp?" + new URLSearchParams({ professorId, campus, token }),
      { cache: "no-store", signal: ctrl.signal },
    )
      .then(async (res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then((value) => {
        if (!ctrl.signal.aborted) {
          setDetail(value);
          setError(false);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError(true);
      });
    return () => ctrl.abort();
  }, [professorId, campus, token, retry]);
  const fields = draft?.fields ?? gridFields(row);
  const conflict = issue === "version_conflict" || issue === "evidence_changed";
  const latest = detail?.row;
  // Pair a candidate with catalog facts from the same version of the match.
  const candidateMetadata =
    detail && latest?.recordFingerprint === row.recordFingerprint
      ? detail.candidateCourses
      : undefined;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="rr-block gap-0 overflow-y-auto wrap-anywhere sm:w-[36rem] sm:max-w-[90vw]"
        data-telemetry-private
      >
        <SheetHeader className="border-b border-[#d6cae7] bg-[#eee8f5] pr-12">
          <SheetTitle>
            {row.token || t("Empty label", "空标签")}{" "}
            <span className="ml-1 text-sm font-normal text-muted-foreground">
              {row.campus}
            </span>
          </SheetTitle>
          <SheetDescription>
            {row.name} · {row.department} · #{row.professorId}
          </SheetDescription>
        </SheetHeader>
        <div className="grid min-w-0 gap-5 p-4 text-control sm:p-5 [&_h3]:text-card-title [&_h3]:text-[#513e79] [&_input]:border-[#9481a4] [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control [&_label]:font-medium [&_textarea]:border-[#9481a4] [&_textarea]:font-normal">
          {issue && (
            <section
              className="rounded-md border border-destructive/40 bg-destructive/5 p-3"
              role="alert"
            >
              <strong>{gridError(issue, zh)}</strong>
              {conflict && latest && (
                <>
                  <p>
                    {t("Original", "编辑前")} V{row.version} ·{" "}
                    {row.courseKey ?? "—"}
                    <br />
                    {t("Latest", "当前")} V{latest.version} ·{" "}
                    {latest.courseKey ?? "—"} ·{" "}
                    {latest.manualReason || latest.reason}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled || latest.sourcePresent === false}
                    onClick={() => rebase(latest)}
                  >
                    {t(
                      "Keep edits against this version",
                      "保留修改并使用此版本",
                    )}
                  </Button>
                </>
              )}
            </section>
          )}
          <section className="grid gap-2">
            <h3 className="font-semibold">
              {t("Course decision", "课程绑定")}
            </h3>
            <p className="text-meta">
              {t("Binding status", "绑定状态")} ·{" "}
              {gridStates[row.state]?.[zh ? 1 : 0] ?? row.state}
              {" · "}
              {gridReviewStates[row.reviewState]?.[zh ? 1 : 0]}
            </p>
            <p>
              {row.mappingSource === "manual" && (
                <span>
                  {t("Underlying automatic match", "原自动匹配")} ·{" "}
                  {gridStates[row.automaticState]?.[zh ? 1 : 0] ??
                    row.automaticState}{" "}
                  {row.automaticCourseKey} ·{" "}
                </span>
              )}
              {courseMatchReason(row, zh)}
            </p>
            <label>
              {t("Official course code", "官方课号")}
              <Input
                value={fields.course}
                disabled={disabled}
                onChange={(e) => edit(row, { course: e.target.value })}
                placeholder="BIOLOGY1113"
              />
            </label>
            {row.candidates.length > 0 && (
              <div>
                <h4 className="text-control font-medium">
                  {t("Candidate courses", "候选课程")} · {row.candidates.length}
                </h4>
                <ul className="mt-1 divide-y divide-border border-l-[3px] border-[#7cb7a6] bg-[#edf6f1] px-3">
                  {row.candidates.map((key) => {
                    const course = candidateMetadata?.find(
                      (candidate) => candidate.key === key,
                    );
                    return (
                      <li key={key} className="grid gap-1 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="xs"
                            variant="link"
                            className="px-0 font-bold text-[#146554] underline"
                            disabled={disabled}
                            aria-label={
                              t("Fill course code", "填入课号") + " " + key
                            }
                            onClick={() => edit(row, { course: key })}
                          >
                            {key}
                          </Button>
                          {course?.title && <span>{course.title}</span>}
                        </div>
                        {course ? (
                          <p className="text-meta text-muted-foreground">
                            {course.source === "official_catalog"
                              ? t("Official catalog", "官方目录")
                              : course.source === "official_evaluation"
                                ? t(
                                    "Official evaluation history",
                                    "官方评教历史",
                                  )
                                : t(
                                    "Official catalog history",
                                    "官方目录历史",
                                  )}{" "}
                            · {course.campus}
                            {course.term && " · " + course.term}
                          </p>
                        ) : (
                          candidateMetadata && (
                            <p className="text-meta text-muted-foreground">
                              {t(
                                "No matching official course record on this campus.",
                                "本校区未找到此候选的官方课程记录。",
                              )}
                            </p>
                          )
                        )}
                        <p className="text-meta">
                          {candidateTeachingEvidence(key, row.evidence, zh)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <label>
              {t("Decision reason", "绑定理由")}
              <Textarea
                placeholder={t(
                  "Explain the evidence for this decision",
                  "说明本次核对的依据",
                )}
                value={fields.reason}
                disabled={disabled}
                maxLength={2000}
                rows={2}
                onChange={(e) => edit(row, { reason: e.target.value })}
              />
            </label>
            {!disabled && (
              <RmpReasonTemplates
                zh={zh}
                onSelect={(reason) => edit(row, { reason })}
              />
            )}
            <label>
              {t(
                "Evidence links · one HTTPS URL per line",
                "证据链接 · 每行一个 HTTPS 网址",
              )}
              <Textarea
                rows={2}
                disabled={disabled}
                placeholder="https://…"
                value={fields.links}
                onChange={(e) => edit(row, { links: e.target.value })}
              />
            </label>
          </section>
          <RmpConversionLookup token={token} zh={zh} />
          <section className="grid gap-1 border-t border-border pt-4">
            <h3 className="flex items-center gap-2 font-semibold">
              <UserRound size={16} />
              {t("Faculty and teaching evidence", "教师与授课证据")}
            </h3>
            <a
              className="inline-flex items-center gap-1 text-primary underline"
              href={"https://www.ratemyprofessors.com/professor/" + professorId}
              target="_blank"
              rel="noreferrer"
            >
              {row.name}
              <ExternalLink size={12} />
            </a>
            <p>
              {row.username
                ? t("Verified OSU identity", "已核实 OSU 身份") +
                  " · " +
                  row.username
                : t("No verified OSU username", "暂无已核实的 OSU 用户名")}
            </p>
            {Array.isArray(row.evidence.raw_values) && (
              <p className="text-xs text-muted-foreground">
                {t("Original spellings", "原始写法")} ·{" "}
                {row.evidence.raw_values
                  .filter((v) => typeof v === "string")
                  .join(", ")}
              </p>
            )}
            {!!detail?.identityCandidates?.length && (
              <details className="mt-1 border-l-2 border-[#a08cc3] py-1 pl-2">
                <summary className="cursor-pointer font-medium">
                  {t("OSU account candidates", "OSU 身份候选")} (
                  {detail.identityCandidates.length})
                </summary>
                {detail.identityCandidates.map((c) => (
                  <div key={c.username} className="border-t border-border py-2">
                    <p>
                      {c.name} · {c.username}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[c.state, c.method, ...c.campuses, ...c.departments]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {c.courseMatches.length > 0 && (
                      <p className="text-xs">{c.courseMatches.join(", ")}</p>
                    )}
                  </div>
                ))}
              </details>
            )}
            {detail?.teaching.map((f) => (
              <p
                key={f.source + f.source_record_key}
                className="border-b border-border/60 py-1"
              >
                {f.course_key} · {f.campus_code} · {f.latest_term}{" "}
                <span className="text-xs text-muted-foreground">
                  {f.source}
                </span>
              </p>
            ))}
            {detail && !detail.teaching.length && (
              <p className="text-muted-foreground">
                {t("No verified teaching record.", "暂无已核实的授课记录。")}
              </p>
            )}
          </section>
          {error ? (
            <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
              {t("Retry loading evidence", "重新读取证据")}
            </Button>
          ) : !detail ? (
            <p role="status">{t("Loading evidence…", "正在读取证据…")}</p>
          ) : (
            <>
              <section className="grid gap-2 border-t border-border pt-4">
                <h3 className="flex items-center gap-2 font-semibold">
                  <FileText size={16} />
                  {t("Source reviews", "原始评价")}{" "}
                  <span className="text-muted-foreground">
                    {row.reviewCount}
                  </span>
                </h3>
                {detail.reviews.map((v) => (
                  <article
                    className="border-l-2 border-[#d4b151] pl-3"
                    key={v.id}
                  >
                    <span className="text-xs text-muted-foreground">
                      {v.course} · {v.date?.slice(0, 10)}
                    </span>
                    <p className="whitespace-pre-wrap">{v.comment}</p>
                  </article>
                ))}
                {!detail.reviews.length && (
                  <span className="text-muted-foreground">
                    {t("No review excerpts.", "暂无评价摘录。")}
                  </span>
                )}
              </section>
              <section className="grid gap-2 border-t border-border pt-4">
                <h3 className="flex items-center gap-2 font-semibold">
                  <History size={16} />
                  {t("Decision history", "绑定历史")}
                </h3>
                {detail.history.map((v) => (
                  <article key={v.id}>
                    <strong>
                      {String(v.decision.action ?? "")}{" "}
                      {String(
                        v.decision.courseKey ?? v.decision.course_key ?? "",
                      )}
                    </strong>{" "}
                    · {v.recorded_at.slice(0, 10)}
                    <p>{String(v.decision.reason ?? "")}</p>
                  </article>
                ))}
                {!detail.history.length && (
                  <span className="text-muted-foreground">
                    {t("No recorded decisions.", "暂无绑定决定。")}
                  </span>
                )}
              </section>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
