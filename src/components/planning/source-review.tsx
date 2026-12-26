"use client";
import { archiveFilename } from "@/lib/timetable/export-name";
import { Checkbox } from "@/components/ui/checkbox";
import { requestConfirmation } from "@/components/ui/confirmation";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useState } from "react";
import type { Plan } from "@/lib/planning/model";
import {
  removeRequirement,
  removeSnapshot,
  requirementProgress,
} from "@/lib/planning/snapshots";
import { text, type Locale } from "@/lib/i18n";
import { browserUuid } from "@/lib/uuid";
import { programTemplate } from "@/lib/planning/template";
type Props = {
  plan: Plan;
  locale: Locale;
  update: (fn: (p: Plan) => Plan) => void;
};
export function SourceReview({ plan, locale, update }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [templateOptIn, setTemplateOptIn] = useState("");
  const [templateMessage, setTemplateMessage] = useState("");
  function exportTemplate(programId: string) {
    try {
      const template = programTemplate(plan, programId);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(template, null, 2)], {
          type: "application/json",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = archiveFilename("program-requirements.json");
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setTemplateMessage(
        t(
          "Requirement template exported for review.",
          "已导出要求模板，供单独复核。",
        ),
      );
    } catch {
      setTemplateMessage(
        t(
          "Review this program’s code, Applied Version, every rule and the workspace before exporting.",
          "请先核对项目代码、Applied Version、每项规则，并确认工作区审核。",
        ),
      );
    }
  }
  const courses = plan.semesters.flatMap((s) => s.courses).filter((c) => c.id);
  function addProgram(documentId: string) {
    update((p) => ({
      ...p,
      programs: [
        ...p.programs,
        {
          id: browserUuid(),
          documentId,
          code: null,
          declaration: "unknown",
          appliedVersion: null,
          catalogTerm: null,
          remainingCredits: null,
        },
      ],
    }));
  }
  function addRequirement(
    program: Plan["programs"][number],
    parentId: string | null,
  ) {
    update((p) => ({
      ...p,
      requirements: [
        ...p.requirements,
        {
          id: browserUuid(),
          documentId: program.documentId,
          programId: program.id,
          parentId,
          kind: "unknown",
          minimumCredits: null,
          minimumCourses: null,
          alternatives: [],
          page: null,
        },
      ],
    }));
  }
  function editProgram(id: string, patch: Partial<Plan["programs"][number]>) {
    update((p) => ({
      ...p,
      programs: p.programs.map((x) => (x.id === id ? { ...x, ...patch } : x)),
    }));
  }
  function editRequirement(
    id: string,
    patch: Partial<Plan["requirements"][number]>,
  ) {
    update((p) => ({
      ...p,
      requirements: p.requirements.map((x) =>
        x.id === id
          ? {
              ...x,
              ...patch,
              hierarchyReviewed: patch.hierarchyReviewed ?? false,
            }
          : x,
      ),
    }));
  }
  function requirementRows(
    program: Plan["programs"][number],
    parentId: string | null,
    depth = 0,
  ): React.ReactNode {
    return plan.requirements
      .filter((r) => r.programId === program.id && r.parentId === parentId)
      .map((r, index) => {
        const progress = requirementProgress(plan, r.id);
        return (
          <div
            className="my-6"
            key={r.id}
            style={{ marginInlineStart: Math.min(depth, 3) * 12 }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 [&_h2]:m-0 [&_h2]:text-section-title [&_h3]:m-0">
              <strong>
                {t("Requirement", "要求")} {index + 1}
                {r.page ? ` · ${t("page", "页")} ${r.page}` : ""}
              </strong>
              <span>
                {t("Reviewed allocations only", "仅按已核对分配计算")}:{" "}
                {t(
                  progress.state,
                  progress.state === "satisfied"
                    ? "满足数值条件"
                    : progress.state === "planned"
                      ? "计划覆盖"
                      : progress.state === "insufficient"
                        ? "数值不足"
                        : "待核对",
                )}
              </span>
            </div>
            <div className="surface-panel grid gap-4 rounded-xl border border-border bg-card p-5 max-sm:p-4">
              <label className="grid gap-3 border-b border-border pb-4 last:border-0 last:pb-0">
                <Checkbox
                  checked={r.hierarchyReviewed === true}
                  onCheckedChange={(nextChecked) =>
                    editRequirement(r.id, {
                      hierarchyReviewed: nextChecked,
                    })
                  }
                />
                {t(
                  "I verified this rule and its parent against the source",
                  "我已对照来源核对本规则及其上级",
                )}
              </label>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-control text-muted-foreground">
                <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                  {t("Rule", "规则")}
                  <ChoiceSelect
                    value={r.kind}
                    onValueChange={(value) =>
                      editRequirement(r.id, {
                        kind: value as typeof r.kind,
                      })
                    }
                  >
                    {(
                      ["unknown", "all", "any", "credits", "courses"] as const
                    ).map((kind, i) => (
                      <option key={kind} value={kind}>
                        {locale === "zh"
                          ? [
                              "待核对",
                              "全部子条件",
                              "任一子条件",
                              "最低学分",
                              "最低课程数",
                            ][i]
                          : kind}
                      </option>
                    ))}
                  </ChoiceSelect>
                </label>
                <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                  {t("Minimum credits", "最低学分")}
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={r.minimumCredits ?? ""}
                    onChange={(e) =>
                      editRequirement(r.id, {
                        minimumCredits:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                  {t("Minimum courses", "最低课程数")}
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={r.minimumCourses ?? ""}
                    onChange={(e) =>
                      editRequirement(r.id, {
                        minimumCourses:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
              {r.alternatives.length > 0 && (
                <p>
                  {t("Source course candidates", "来源课程候选")}:{" "}
                  {r.alternatives
                    .map((c) => `${c.subject} ${c.number}`)
                    .join(" / ")}
                </p>
              )}
              <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                {t("Allocate a reviewed course", "分配已核对课程")}
                <ChoiceSelect
                  value=""
                  onValueChange={(value) => {
                    const courseId = value;
                    if (courseId)
                      update((p) => ({
                        ...p,
                        allocations: p.allocations.some(
                          (a) =>
                            a.courseId === courseId && a.requirementId === r.id,
                        )
                          ? p.allocations
                          : [
                              ...p.allocations,
                              {
                                courseId,
                                requirementId: r.id,
                                confirmed: false,
                              },
                            ],
                      }));
                  }}
                >
                  <option value="">
                    {t("Select a course observation", "选择课程记录")}
                  </option>
                  {courses.map((c, i) => (
                    <option key={c.id} value={c.id}>
                      {c.subject ?? "—"} {c.number ?? "—"} ·{" "}
                      {t("record", "记录")} {i + 1} · {c.credits ?? "?"}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
              {plan.allocations
                .filter((a) => a.requirementId === r.id)
                .map((a) => {
                  const c = courses.find((c) => c.id === a.courseId);
                  return (
                    <label
                      className="grid gap-3 border-b border-border pb-4 last:border-0 last:pb-0"
                      key={a.courseId}
                    >
                      <Checkbox
                        checked={a.confirmed}
                        onCheckedChange={(nextChecked) =>
                          update((p) => ({
                            ...p,
                            allocations: p.allocations.map((x) =>
                              x.courseId === a.courseId &&
                              x.requirementId === r.id
                                ? { ...x, confirmed: nextChecked }
                                : x,
                            ),
                          }))
                        }
                      />
                      {c?.subject ?? "—"} {c?.number ?? "—"} ·{" "}
                      {t("I verified this allocation", "我已核对这项分配")}
                      <button
                        onClick={() =>
                          update((p) => ({
                            ...p,
                            allocations: p.allocations.filter((x) => x !== a),
                          }))
                        }
                      >
                        {t("Remove", "移除")}
                      </button>
                    </label>
                  );
                })}
              <div className="mt-4 flex flex-wrap items-center gap-2 [&_button]:min-h-10 [&_button]:rounded-md [&_button]:border [&_button]:border-border [&_button]:bg-card [&_button]:px-3 [&_button]:py-2 [&_button]:text-control hover:[&_button]:bg-muted">
                <button onClick={() => addRequirement(program, r.id)}>
                  {t("Add child rule", "添加子条件")}
                </button>
                <button
                  onClick={() => update((p) => removeRequirement(p, r.id))}
                >
                  {t("Remove rule and children", "删除条件及子条件")}
                </button>
              </div>
            </div>
            {requirementRows(program, r.id, depth + 1)}
          </div>
        );
      });
  }
  return (
    <section className="mt-4 max-h-96 overflow-auto rounded-lg border border-border bg-muted/40 p-4 text-control leading-relaxed wrap-anywhere whitespace-pre-wrap">
      <h2>{t("Sources, programs & requirements", "来源、项目与要求")}</h2>
      <p>
        {t(
          "Keep each document and program version separate. Numeric checks use only confirmed allocations and do not establish graduation eligibility. Unrecognized rules need manual review; remaining credits are never added across programs.",
          "分别保留每份文档和项目版本。数值检查仅使用已确认分配，不代表毕业资格。未识别规则需手动核对，不会跨项目累加剩余学分。",
        )}
      </p>
      {!plan.documents.length && (
        <button
          onClick={() =>
            update((p) => {
              const id = browserUuid();
              return {
                ...p,
                documents: [
                  {
                    id,
                    source: "manual",
                    pdfOrigin: "export",
                    auditMode: "unknown",
                    catalogTerm: null,
                  },
                ],
                semesters: p.semesters.map((s) => ({
                  ...s,
                  documentId: id,
                  courses: s.courses.map((c) => ({
                    ...c,
                    id: c.id ?? browserUuid(),
                    documentId: id,
                  })),
                })),
              };
            })
          }
        >
          {t("Add manual source", "添加手动来源")}
        </button>
      )}
      {plan.documents.map((d, index) => (
        <details className="my-6" key={d.id} open>
          <summary className="mb-3 flex flex-wrap items-center justify-between gap-3 [&_h2]:m-0 [&_h2]:text-section-title [&_h3]:m-0">
            {t("Source", "来源")} {index + 1} · {d.source} · {d.auditMode}
          </summary>
          <div className="surface-panel grid gap-4 rounded-xl border border-border bg-card p-5 max-sm:p-4">
            <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
              {t("Source audit mode", "来源审核模式")}
              <ChoiceSelect
                value={d.auditMode}
                onValueChange={(value) =>
                  update((p) => ({
                    ...p,
                    documents: p.documents.map((x) =>
                      x.id === d.id
                        ? {
                            ...x,
                            auditMode: value as typeof d.auditMode,
                          }
                        : x,
                    ),
                  }))
                }
              >
                <option value="unknown">{t("Unknown", "未知")}</option>
                <option value="official">Official</option>
                <option value="planned">Planned</option>
              </ChoiceSelect>
            </label>
            <div className="mt-4 flex flex-wrap items-center gap-2 [&_button]:min-h-10 [&_button]:rounded-md [&_button]:border [&_button]:border-border [&_button]:bg-card [&_button]:px-3 [&_button]:py-2 [&_button]:text-control hover:[&_button]:bg-muted">
              <button onClick={() => addProgram(d.id)}>
                {t("Add program", "添加项目")}
              </button>
              <button
                onClick={async () => {
                  if (
                    await requestConfirmation(
                      t(
                        "Remove this source and its requirements?",
                        "删除此来源及其要求？",
                      ),
                    )
                  )
                    update((p) => removeSnapshot(p, d.id));
                }}
              >
                {t("Remove source", "删除来源")}
              </button>
            </div>
            {plan.programs
              .filter((p) => p.documentId === d.id)
              .map((p, i) => (
                <div
                  className="mt-4 max-h-96 overflow-auto rounded-lg border border-border bg-muted/40 p-4 text-control leading-relaxed wrap-anywhere whitespace-pre-wrap"
                  key={p.id}
                >
                  <h3>
                    {t("Program", "项目")} {i + 1}
                  </h3>
                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-control text-muted-foreground">
                    <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                      {t(
                        "Program code (no personal names)",
                        "项目代码（请勿输入姓名）",
                      )}
                      <input
                        placeholder={t("Program code", "项目代码")}
                        value={p.code ?? ""}
                        onChange={(e) =>
                          editProgram(p.id, {
                            code: e.target.value.toUpperCase() || null,
                          })
                        }
                      />
                    </label>
                    <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                      {t("Declaration", "申报状态")}
                      <ChoiceSelect
                        value={p.declaration}
                        onValueChange={(value) =>
                          editProgram(p.id, {
                            declaration: value as typeof p.declaration,
                          })
                        }
                      >
                        <option value="unknown">{t("Unknown", "未知")}</option>
                        <option value="declared">
                          {t("Declared", "已申报")}
                        </option>
                        <option value="undeclared">
                          {t("Undeclared", "未申报")}
                        </option>
                      </ChoiceSelect>
                    </label>
                    <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                      {t("Applied Version", "适用要求版本")}
                      <input
                        value={p.appliedVersion ?? ""}
                        placeholder="AU2022"
                        onChange={(e) =>
                          editProgram(p.id, {
                            appliedVersion: e.target.value || null,
                          })
                        }
                      />
                    </label>
                    <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                      {t("Catalog Term", "目录学期")}
                      <input
                        value={p.catalogTerm ?? ""}
                        placeholder="Autumn2028"
                        onChange={(e) =>
                          editProgram(p.id, {
                            catalogTerm: e.target.value || null,
                          })
                        }
                      />
                    </label>
                    <label className="[&_input]:control-input [&_textarea]:control-input [&_select]:control-input grid min-w-0 gap-1.5 text-control [&_label]:font-medium">
                      {t(
                        "Remaining credits for this program",
                        "此项目剩余学分",
                      )}
                      <input
                        type="number"
                        min="0"
                        max="999"
                        value={p.remainingCredits ?? ""}
                        onChange={(e) =>
                          editProgram(p.id, {
                            remainingCredits:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                  </div>
                  {requirementRows(p, null)}
                  <button onClick={() => addRequirement(p, null)}>
                    {t("Add requirement", "添加要求")}
                  </button>
                  <div className="surface-panel mt-6 grid gap-4 rounded-xl border border-border bg-card p-5">
                    <label className="grid gap-3 border-b border-border pb-4 last:border-0 last:pb-0">
                      <Checkbox
                        checked={templateOptIn === p.id}
                        onCheckedChange={(nextChecked) =>
                          setTemplateOptIn(nextChecked ? p.id : "")
                        }
                      />
                      {t(
                        "Export only this program’s requirement rules for a seed-library review",
                        "仅导出此项目的要求规则，供种子样本库单独复核",
                      )}
                    </label>
                    <p>
                      {t(
                        "Personal course records, semesters and allocations are excluded. This downloads a file; nothing is submitted.",
                        "不含个人课程记录、学期或课程分配。此操作仅下载文件，不提交数据。",
                      )}
                    </p>
                    <button
                      disabled={templateOptIn !== p.id}
                      onClick={() => exportTemplate(p.id)}
                    >
                      {t("Export requirement template", "导出要求模板")}
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </details>
      ))}
      <p role="status" aria-live="polite">
        {templateMessage}
      </p>
    </section>
  );
}
