"use client";
import { SearchField } from "@/components/ui/search-field";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useEffect, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type {
  DirectoryResponse,
  PublicDocument,
} from "@/lib/planning/directory";
import { text, type Locale } from "@/lib/i18n";
type Code = {
  subject: string;
  number: string;
};
type Candidate = {
  id: string;
  program: string;
  semesters: Array<{
    label: string;
    entries: Array<{
      evidence: string;
    }>;
  }>;
};
export function CurriculumDirectory({
  locale,
  addCourse,
}: {
  locale: Locale;
  addCourse: (code: Code) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [query, setQuery] = useState("");
  const [college, setCollege] = useState("");
  const [program, setProgram] = useState("");
  const [year, setYear] = useState("");
  const [ge, setGe] = useState("");
  const [version, setVersion] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<{
    document: PublicDocument;
    curricula: Candidate[];
  } | null>(null);
  const [detailError, setDetailError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setBusy(true);
      setError(false);
      const params = new URLSearchParams({
        q: query,
        college,
        program,
        year,
        ge,
        version,
        kind,
        page: String(page),
      });
      fetch("/api/planning/curricula?" + params, { signal: controller.signal })
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then((value) => {
          if (!controller.signal.aborted) setData(value);
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, college, program, year, ge, version, kind, page, retry]);
  useEffect(() => {
    if (!selected) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const controller = new AbortController();
    fetch("/api/planning/curricula?" + new URLSearchParams({ id: selected }), {
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDetailError(true);
      });
    return () => {
      controller.abort();
      document.body.style.overflow = previousOverflow;
    };
  }, [selected, retry]);
  const activeProgram = data?.programs.find((p) => p.id === program);
  function openDocument(id: string) {
    setDetail(null);
    setDetailError(false);
    setSelected(id);
  }
  return (
    <section className="min-w-0">
      <div className="m-[8px_0_28px] flex items-center justify-between gap-6 max-[640px]:items-start [&_>_svg]:shrink-0 [&_>_svg]:text-accent-foreground [&_h2]:m-[8px_0] [&_h2]:text-section-title [&_h2]:font-bold [&_h2]:tracking-[-0.04em] [&_p]:text-control [&_p]:leading-[1.7] [&_p]:text-muted-foreground">
        <div>
          <span className="text-meta font-bold tracking-[0.12em] text-accent-foreground">
            {t("THE OFFICIAL STARTING POINT", "从官方资料出发")}
          </span>
          <h2>{t("Find your curriculum.", "找到你的培养方案。")}</h2>
          <p>
            {t(
              "Browse programs, source documents and dated versions. Check applicable requirements before planning.",
              "查找专业、来源文档及历史版本，核对适用要求后安排课程。",
            )}
          </p>
        </div>
        <Iconify iconify="lucide:book-open" size={42} strokeWidth={1.25} />
      </div>
      {data && (
        <div className="mb-6 grid grid-cols-[repeat(4,_minmax(0,_1fr))] rounded-[14px] bg-card [border:1px_solid_var(--line)] max-[640px]:grid-cols-[repeat(2,_minmax(0,_1fr))] [&_>_div]:grid [&_>_div]:gap-[5px] [&_>_div]:p-5.5 [&_>_div]:[border-right:1px_solid_var(--line)] max-[640px]:[&_>_div]:p-4 [&_>_div:last-child]:[border-right:0] max-[640px]:[&_>_div:nth-child(-n_+_2)]:[border-bottom:1px_solid_var(--line)] max-[640px]:[&_>_div:nth-child(2)]:[border-right:0] [&_span]:text-meta [&_span]:text-muted-foreground [&_strong]:text-metric [&_strong]:font-semibold [&_strong]:tracking-[-0.04em]">
          {[
            [data.programs.length, t("program index entries", "专业索引条目")],
            [
              new Set(data.programs.map((p) => p.college)).size,
              t("index groups", "索引分组"),
            ],
            [
              data.counts.downloadedVersions,
              t("archived source versions", "来源版本档案"),
            ],
            [
              data.counts.withCourseReferences,
              t("with course references", "含课程参考的来源"),
            ],
          ].map(([value, label]) => (
            <div key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-4 rounded-[14px] bg-card p-5.5 [border:1px_solid_var(--line)] max-[640px]:grid-cols-[1fr] max-[640px]:p-4 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_label]:text-meta [&_label]:text-muted-foreground">
        <label className="[&_>_span]:inline-flex [&_>_span]:items-center [&_>_span]:gap-1.5">
          <span>
            <Iconify iconify="lucide:search" size={14} />
            {t("Search documents or versions", "搜索文档或版本")}
          </span>
          <SearchField
            value={query}
            maxLength={100}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={t(
              "Program name or catalog year",
              "项目名称或目录年份",
            )}
          />
        </label>
        <label>
          {t("College or school", "学院或学部")}
          <ChoiceSelect
            value={college}
            onValueChange={(value) => {
              setCollege(value);
              setProgram("");
              setPage(1);
            }}
          >
            <option value="">{t("All colleges", "全部学院")}</option>
            {[...new Set(data?.programs.map((p) => p.college))].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </ChoiceSelect>
        </label>
        <label>
          {t("Program index", "专业索引")}
          <ChoiceSelect
            value={program}
            onValueChange={(value) => {
              setProgram(value);
              setPage(1);
            }}
          >
            <option value="">{t("Choose a program", "选择专业")}</option>
            {data?.programs
              .filter((p) => !college || p.college === college)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ·{" "}
                  {p.documentIds.length
                    ? t("references found", "已有课程参考")
                    : t("coverage pending", "待补充资料")}
                </option>
              ))}
          </ChoiceSelect>
        </label>
        <label>
          {t("Document academic year", "文档学年")}
          <ChoiceSelect
            value={year}
            onValueChange={(value) => {
              setYear(value);
              setPage(1);
            }}
          >
            <option value="">{t("All / unknown", "全部 / 未知")}</option>
            {data?.years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </ChoiceSelect>
        </label>
        <label>
          {t("Published requirement term", "已公布的要求学期")}
          <ChoiceSelect
            value={version}
            onValueChange={(value) => {
              setVersion(value);
              setPage(1);
            }}
          >
            <option value="">{t("All / unknown", "全部 / 未知")}</option>
            {data?.versions.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </ChoiceSelect>
        </label>
        <label>
          {t("GE system", "通识体系")}
          <ChoiceSelect
            value={ge}
            onValueChange={(value) => {
              setGe(value);
              setPage(1);
            }}
          >
            <option value="">{t("All / unknown", "全部 / 未知")}</option>
            <option>GEN</option>
            <option>GEL</option>
          </ChoiceSelect>
        </label>
        <label>
          {t("Document type", "文档类型")}
          <ChoiceSelect
            value={kind}
            onValueChange={(value) => {
              setKind(value);
              setPage(1);
            }}
          >
            <option value="">{t("All documents", "全部文档")}</option>
            <option value="sample-plan">
              {t("Sample plans", "学期规划样表")}
            </option>
            <option value="requirements">
              {t("Requirement references", "要求参考")}
            </option>
            <option value="source">{t("Source pages", "来源页面")}</option>
          </ChoiceSelect>
        </label>
      </div>
      {activeProgram && (
        <div className="mt-6 flex items-center justify-between gap-4 rounded-[0_10px_10px_0] bg-accent p-[20px_22px] [border-left:3px_solid_var(--primary)] max-[640px]:flex-col max-[640px]:items-start [&_a]:inline-flex [&_a]:shrink-0 [&_a]:items-center [&_a]:gap-1.5 [&_a]:text-meta [&_h3]:m-[5px_0] [&_h3]:font-semibold [&_span:last-child]:text-meta [&_span:last-child]:text-muted-foreground">
          <div>
            <span className="text-meta font-bold tracking-[0.12em] text-accent-foreground">
              {activeProgram.college}
            </span>
            <h3>{activeProgram.name}</h3>
            <span>
              {activeProgram.documentIds.length}{" "}
              {t(
                "sources with course references · pending review",
                "个含课程参考的来源 · 待复核",
              )}
            </span>
          </div>
          <a href={activeProgram.indexUrl} target="_blank" rel="noreferrer">
            {t("University index", "全校索引")}
            <Iconify iconify="lucide:arrow-up-right" size={15} />
          </a>
        </div>
      )}
      <div className="course-credits preview-summary-label helper-text m-[26px_0_16px] flex flex-wrap items-center justify-between gap-3 text-meta text-muted-foreground">
        <span aria-live="polite">
          {busy
            ? t("Loading sources…", "正在载入来源…")
            : (data?.total ?? 0) + " " + t("sources", "个来源")}
        </span>
        <span>
          {t("Snapshot", "快照日期")} {data?.generatedAt.slice(0, 10) ?? "—"} ·{" "}
          {t("Partial coverage", "部分覆盖")}
        </span>
      </div>
      {error ? (
        <div className="col-[1_/_-1] grid [justify-items:center] gap-3 rounded-[14px] p-9 text-center text-control text-muted-foreground [border:1px_dashed_var(--line)] [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1.5 [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1.5 [&_h3]:text-card-title [&_h3]:font-semibold [&_h3]:text-foreground">
          <p>
            {t(
              "The source directory could not be loaded.",
              "暂时无法载入来源目录。",
            )}
          </p>
          <button onClick={() => setRetry((r) => r + 1)}>
            <Iconify iconify="lucide:refresh-cw" size={16} />
            {t("Retry", "重试")}
          </button>
        </div>
      ) : (
        <div
          className="grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-4 max-[1000px]:grid-cols-[repeat(2,_minmax(0,_1fr))] max-[640px]:grid-cols-[1fr] [&[aria-busy='true']]:opacity-[0.6]"
          aria-busy={busy}
        >
          {data?.documents.map((d) => (
            <article
              className="flex min-w-0 flex-col rounded-[14px] bg-card p-5.5 [border:1px_solid_var(--line)] [&_h3]:m-[14px_0_18px] [&_h3]:text-card-title [&_h3]:leading-[1.5] [&_h3]:font-semibold [&_h3]:wrap-anywhere"
              key={d.id}
            >
              <div className="flex flex-wrap gap-1.5 text-meta text-accent-foreground [&_span]:rounded-[5px] [&_span]:bg-accent [&_span]:p-[4px_8px] [&_span]:[border:1px_solid_var(--accent-border)]">
                <span>
                  {d.mediaType === "application/pdf" ? "PDF" : "HTML"}
                </span>
                <span>
                  {d.documentKind === "sample-plan"
                    ? t("Sample plan", "规划样表")
                    : d.documentKind === "requirements"
                      ? t("Requirements", "要求参考")
                      : t("Source", "来源")}
                </span>
                {d.publicationStatus === "draft" && (
                  <span>{t("Draft", "草案")}</span>
                )}
              </div>
              <h3>{d.title}</h3>
              <div className="mt-auto grid gap-2 text-meta [&_>_span]:flex [&_>_span]:justify-between [&_>_span]:gap-2.5 [&_>_span]:text-muted-foreground [&_b]:text-right [&_b]:font-medium [&_b]:wrap-anywhere [&_b]:text-foreground">
                <span>
                  {t("Document year", "文档学年")}{" "}
                  <b>{d.academicYears.join(", ") || t("Unknown", "未知")}</b>
                </span>
                <span>
                  {t("Effective term", "生效学期")}{" "}
                  <b>{d.effectiveTerms.join(", ") || "—"}</b>
                </span>
                <span>
                  Applied Version <b>{d.appliedVersions.join(", ") || "—"}</b>
                </span>
                <span>
                  {t("GE system", "通识体系")}{" "}
                  <b>{d.geSystems.join(" / ") || "—"}</b>
                </span>
              </div>
              <div className="mt-4.5 flex items-center justify-between gap-2.5 pt-4.5 [border-top:1px_solid_var(--line)] [&_>_span]:text-meta [&_>_span]:text-muted-foreground [&_button]:inline-flex [&_button]:shrink-0 [&_button]:items-center [&_button]:gap-1">
                <span>
                  {d.courseCount} {t("course references", "个课程参考")} ·{" "}
                  {t("Pending review", "待复核")}
                  {d.extractionStatus === "unsupported" &&
                    " · " + t("Text unavailable", "文本未提取")}
                </span>
                <button onClick={() => openDocument(d.id)}>
                  {t("View", "查看")}
                  <Iconify iconify="lucide:arrow-up-right" size={14} />
                </button>
              </div>
            </article>
          ))}
          {!busy && !data?.documents.length && (
            <div className="col-[1_/_-1] grid [justify-items:center] gap-3 rounded-[14px] p-9 text-center text-control text-muted-foreground [border:1px_dashed_var(--line)] [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1.5 [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1.5 [&_h3]:text-card-title [&_h3]:font-semibold [&_h3]:text-foreground">
              <Iconify iconify="lucide:book-open" size={32} />
              <h3>{t("No matching archived sources", "暂无匹配的来源档案")}</h3>
              <p>
                {t(
                  "Try fewer filters or consult the university index.",
                  "可减少筛选条件，或查询全校专业索引。",
                )}
              </p>
              <a
                href="https://undergrad.osu.edu/majors-and-academics/majors-by-college"
                target="_blank"
                rel="noreferrer"
              >
                {t("Open university index", "打开全校索引")}
                <Iconify iconify="lucide:arrow-up-right" size={14} />
              </a>
            </div>
          )}
        </div>
      )}
      {data && data.total > 24 && (
        <div className="m-[28px_0] flex items-center justify-center gap-5 text-meta [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1.5">
          <button
            disabled={page === 1 || busy}
            onClick={() => setPage((p) => p - 1)}
          >
            <Iconify iconify="lucide:chevron-left" size={16} />
            {t("Previous", "上一页")}
          </button>
          <span>
            {page} / {Math.ceil(data.total / 24)}
          </span>
          <button
            disabled={page * 24 >= data.total || busy}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("Next", "下一页")}
            <Iconify iconify="lucide:chevron-right" size={16} />
          </button>
        </div>
      )}
      {selected && (
        <dialog
          className="m-auto max-h-[calc(100dvh_-_48px)] w-[min(900px,_calc(100vw_-_32px))] overflow-auto rounded-[18px] bg-card p-7 text-foreground [box-shadow:0_20px_80px_rgb(0_0_0_/_20%)] [border:1px_solid_var(--line)] max-[640px]:max-h-[calc(100dvh_-_16px)] max-[640px]:w-[calc(100vw_-_16px)] max-[640px]:rounded-[12px] max-[640px]:p-5 [&_h2]:text-section-title [&_h2]:leading-[1.5] [&_h2]:font-semibold [&_h2]:tracking-[-0.025em] [&_h3]:m-[22px_0_12px] [&_h3]:text-card-title [&_h3]:font-semibold [&::backdrop]:[backdrop-filter:blur(4px)] [&::backdrop]:[background:rgb(12_15_20_/_50%)]"
          ref={(element) => {
            if (element && !element.open) element.showModal();
          }}
          onCancel={() => setSelected("")}
          aria-label={t("Curriculum source details", "培养方案来源详情")}
        >
          <div className="mb-6 flex items-center justify-between gap-4 text-meta tracking-[0.12em] text-muted-foreground">
            <span>{t("SOURCE SNAPSHOT", "来源快照")}</span>
            <button
              onClick={() => setSelected("")}
              aria-label={t("Close source details", "关闭来源详情")}
            >
              <Iconify iconify="lucide:x" size={18} />
            </button>
          </div>
          {detailError ? (
            <p>{t("Details could not be loaded.", "详情载入失败。")}</p>
          ) : !detail ? (
            <p role="status">{t("Loading…", "正在载入…")}</p>
          ) : (
            <>
              <h2>{detail.document.title}</h2>
              <a
                href={detail.document.url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 text-control"
              >
                {t("Open official source", "打开官方来源")}
                <Iconify iconify="lucide:arrow-up-right" size={16} />
              </a>
              <dl className="mt-5 grid grid-cols-[auto_minmax(0,_1fr)] gap-[10px_20px] rounded-[9px] p-4.5 text-meta [background:var(--subtle-surface)] [&_dd]:wrap-anywhere [&_dd]:tabular-nums [&_dt]:text-muted-foreground">
                <dt>{t("Fetched", "抓取日期")}</dt>
                <dd>{detail.document.fetchedAt.slice(0, 10)}</dd>
                <dt>SHA-256</dt>
                <dd>{detail.document.sha256}</dd>
              </dl>
              {detail.document.extractionStatus === "unsupported" && (
                <p className="course-reference-empty rounded-[10px] p-3.5 text-meta leading-[1.7] text-muted-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)]">
                  {detail.document.extractionIssue === "page-limit"
                    ? t(
                        "This document exceeds the text extraction page limit. Consult the official original.",
                        "此文件超出文本解析页数上限，请查阅官方原文。",
                      )
                    : t(
                        "Text extraction is unavailable for this document. Consult the official original.",
                        "此文件暂未提取文本，请查阅官方原文。",
                      )}
                </p>
              )}
              {detail.curricula.map((c) => (
                <section
                  className="[&_>_div]:grid [&_>_div]:grid-cols-[repeat(2,_minmax(0,_1fr))] [&_>_div]:gap-3 max-[640px]:[&_>_div]:grid-cols-[1fr] [&_article]:rounded-[9px] [&_article]:p-4 [&_article]:[border:1px_solid_var(--line)] [&_h4]:text-card-title [&_h4]:font-semibold [&_ul]:mt-3 [&_ul]:pl-4 [&_ul]:text-meta [&_ul]:leading-[1.8] [&_ul]:text-muted-foreground [&_ul]:[list-style:disc]"
                  key={c.id}
                >
                  <h3>
                    {c.program} ·{" "}
                    {t("Sample · pending review", "样表 · 待复核")}
                  </h3>
                  <div>
                    {c.semesters.map((s) => (
                      <article key={s.label}>
                        <h4>{s.label}</h4>
                        <ul>
                          {s.entries.map((e, i) => (
                            <li key={i}>{e.evidence}</li>
                          ))}
                        </ul>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
              <h3>{t("Course references", "课程参考")}</h3>
              <div className="flex flex-wrap gap-2 [&_>_div]:flex [&_>_div]:items-center [&_>_div]:overflow-hidden [&_>_div]:rounded-[7px] [&_>_div]:text-meta [&_>_div]:[border:1px_solid_var(--line)] [&_a]:p-[8px_10px] [&_b]:text-meta [&_b]:text-accent-foreground [&_button]:rounded-[0] [&_button]:[border-left:1px_solid_var(--line)] [&_button]:[border:0]">
                {detail.document.courseReferences.map((c) => (
                  <div key={c.subject + c.number}>
                    <a
                      href={
                        "/?" +
                        new URLSearchParams({ q: c.subject + " " + c.number })
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      <b>{c.subject}</b> {c.number}
                    </a>
                    <button
                      onClick={() => {
                        addCourse(c);
                        setSelected("");
                      }}
                      aria-label={
                        t("Add to plan", "添加到规划") +
                        " " +
                        c.subject +
                        " " +
                        c.number
                      }
                    >
                      <Iconify iconify="lucide:plus" size={15} />
                    </button>
                  </div>
                ))}
              </div>
              {!detail.document.courseReferences.length && (
                <p>
                  {t(
                    "This source has no supported course references yet.",
                    "此来源暂无可识别的课程参考。",
                  )}
                </p>
              )}
            </>
          )}
        </dialog>
      )}
    </section>
  );
}
