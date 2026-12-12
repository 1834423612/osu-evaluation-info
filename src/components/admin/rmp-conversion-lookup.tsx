"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AdminSearch } from "./admin-tools";
import { ExternalLink, History } from "@/components/ui/icons";

type Course = { subject: string; number: string; title: string };
type GuideEntry = {
  group: string;
  page: number;
  semester: Course | null;
  quarter?: Course | null;
  raw: string;
  note?: string | null;
};
type Search = {
  ambiguity?: "subject" | "entries" | "title";
  match:
    "exact" | "approximate" | "ambiguous" | "subject" | "none" | "insufficient";
  total: number;
  items: {
    quarter: Course | null;
    semester?: Course | null;
    matchedSide?: "quarter" | "semester" | "note";
    match?: "exact" | "approximate" | "subject" | "note";
    noteReference?: Course | null;
    rows: GuideEntry[];
  }[];
};
const source = "https://registrar.osu.edu/media/1526/q2s_guide.pdf";

export function RmpConversionLookup({
  token,
  zh,
}: {
  token: string;
  zh: boolean;
}) {
  const t = (en: string, cn: string) => (zh ? cn : en);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(token);
  const [request, setRequest] = useState({ q: token, page: 1 });
  const [result, setResult] = useState<Search | null>(null);
  const [failed, setFailed] = useState(false);
  const pageSize = 4;

  useEffect(() => {
    if (!open || !request.q) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: request.q,
      page: String(request.page),
      pageSize: String(pageSize),
    });
    fetch("/api/course-conversions?" + params, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data: Search = await response.json();
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [open, request]);

  function search(q: string, page = 1) {
    setResult(null);
    setFailed(false);
    setRequest({ q: q.trim(), page });
  }
  return (
    <details
      className="border-y border-border"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer py-3 font-semibold text-[#573e80] marker:text-muted-foreground">
        <History size={15} className="mx-1 inline align-text-bottom" />
        {t("Quarter course lookup", "旧学季课号查询")}
      </summary>
      {open && (
        <div className="grid gap-3 pb-3">
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              search(input);
            }}
          >
            <AdminSearch
              className="w-full pr-1"
              locale={zh ? "zh" : "en"}
              label={t("Quarter course or subject", "旧课号或学科")}
              value={input}
              maxLength={120}
              onChange={setInput}
              placeholder="Biology 113"
            >
              <Button
                type="submit"
                size="sm"
                variant="default"
                disabled={!input.trim()}
              >
                {t("Look up", "查询")}
              </Button>
            </AdminSearch>
          </form>
          {failed ? (
            <p role="alert">
              {t(
                "The guide could not be loaded. Try the search again.",
                "转换指南暂时无法载入，请重新查询。",
              )}
            </p>
          ) : !result ? (
            request.q && (
              <p role="status" className="text-muted-foreground">
                {t("Searching the guide…", "正在检索转换指南…")}
              </p>
            )
          ) : (
            <>
              <p role="status" className="text-xs text-muted-foreground">
                {result.match === "insufficient"
                  ? t(
                      "Add a subject or more of the original course label.",
                      "请补充学科或更完整的旧课程标签。",
                    )
                  : !result.total
                    ? t(
                        "No matching quarter entry in this guide.",
                        "这份指南没有相符的旧课条目。",
                      )
                    : result.match === "approximate"
                      ? t(
                          "Candidate matches. Check the original entries.",
                          "以下为候选结果，请核对原文。",
                        )
                      : result.match === "ambiguous"
                        ? result.ambiguity === "subject"
                          ? t(
                              "The subject text matches multiple subject codes. Check the printed subject in each entry.",
                              "所填学科名称可对应多个学科代码，请对照各条原文中的学科。",
                            )
                          : result.ambiguity === "title"
                            ? t(
                                "Several course titles match equally well. Compare their numbers and conversion notes.",
                                "多门课程名称的匹配程度相同，请对照各自的课号和转换说明。",
                              )
                            : t(
                                "Several guide entries match this identifier. Compare the quarter course, semester course and references in the notes.",
                                "多条指南记录匹配此课号，请对照学季课号、学期课号及备注引用的课程。",
                              )
                        : t("Historical course references", "历史课程依据")}
                {result.total > 0 &&
                  ` · ${result.total} ${t("results", "项结果")}`}
              </p>
              {result.items.map(
                ({
                  quarter,
                  semester,
                  matchedSide = "quarter",
                  match,
                  noteReference,
                  rows,
                }) => {
                  const heading =
                    matchedSide === "note"
                      ? noteReference
                      : matchedSide === "semester"
                        ? semester
                        : quarter;
                  return (
                    <div
                      key={[
                        matchedSide,
                        heading?.subject,
                        heading?.number,
                        rows[0]?.group,
                      ].join(":")}
                      className="grid gap-1.5 border-t border-border pt-2"
                    >
                      <p className="font-semibold">
                        {heading ? (
                          <>
                            {heading.subject} {heading.number}{" "}
                            <span className="font-normal">{heading.title}</span>
                          </>
                        ) : (
                          t("Quarter course unspecified", "原文未明确旧课号")
                        )}
                      </p>
                      {match === "approximate" &&
                        result.match !== "approximate" && (
                          <p className="text-xs text-muted-foreground">
                            {t("Approximate match", "近似匹配")}
                          </p>
                        )}
                      {matchedSide === "note" && (
                        <p className="text-xs font-medium">
                          {t("Mentioned in a conversion note", "命中转换注释")}
                        </p>
                      )}
                      {Array.from(
                        new Map(rows.map((row) => [row.group, row])).values(),
                      ).map((row) => (
                        <div
                          key={row.group}
                          className="border-l-2 border-border pl-2"
                        >
                          <p>
                            {matchedSide === "semester"
                              ? rows
                                  .filter(
                                    (r) => r.group === row.group && r.quarter,
                                  )
                                  .map(
                                    (r) =>
                                      r.quarter!.subject +
                                      " " +
                                      r.quarter!.number,
                                  )
                                  .join(" · ") ||
                                t("See the original entry", "见指南原文")
                              : row.semester
                                ? `${row.semester.subject} ${row.semester.number} · ${row.semester.title}`
                                : t(
                                    "No semester course listed",
                                    "未列出学期制课程",
                                  )}{" "}
                            <a
                              href={source + "#page=" + row.page}
                              className="inline-flex items-center gap-1 text-xs text-primary underline"
                              target="_blank"
                              rel="noreferrer"
                            >
                              {t("PDF p.", "PDF 第 ")}
                              {row.page}
                              {zh && " 页"}
                              <ExternalLink size={12} />
                            </a>
                          </p>
                          <details
                            open={matchedSide === "note" || undefined}
                            className="text-xs text-muted-foreground"
                          >
                            <summary className="cursor-pointer py-1">
                              {row.note
                                ? t(
                                    "Original entry and conversion conditions",
                                    "查看原文及转换条件",
                                  )
                                : t(
                                    "Original conversion entry",
                                    "查看转换原文",
                                  )}
                            </summary>
                            <p className="break-words whitespace-pre-line">
                              {row.note && row.raw.endsWith(row.note)
                                ? row.raw.slice(0, -row.note.length).trim()
                                : row.raw}
                            </p>
                            {row.note && (
                              <p className="mt-1 break-words whitespace-pre-line">
                                {row.note}
                              </p>
                            )}
                          </details>
                        </div>
                      ))}
                    </div>
                  );
                },
              )}
              {result.total > pageSize && (
                <div className="flex items-center justify-between">
                  <Button
                    size="xs"
                    type="button"
                    variant="outline"
                    disabled={request.page <= 1}
                    onClick={() => search(request.q, request.page - 1)}
                  >
                    {t("Previous", "上一页")}
                  </Button>
                  <span className="text-xs">
                    {request.page} / {Math.ceil(result.total / pageSize)}
                  </span>
                  <Button
                    size="xs"
                    type="button"
                    variant="outline"
                    disabled={request.page * pageSize >= result.total}
                    onClick={() => search(request.q, request.page + 1)}
                  >
                    {t("Next", "下一页")}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </details>
  );
}
