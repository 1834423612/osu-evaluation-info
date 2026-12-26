"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import { explainStudy } from "@/lib/planning/study-explanation";

type Props = { input: StudyInput; preview: StudyPlan; locale: Locale };

function AdvisorCopy({
  questions,
  locale,
}: {
  questions: string;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    state: "copying" | "copied" | "failed";
  }>();
  const state = feedback?.text === questions ? feedback.state : "idle";
  async function copy() {
    if (state === "copying") return;
    setFeedback({ text: questions, state: "copying" });
    try {
      await navigator.clipboard.writeText(questions);
      if (box.current?.value === questions)
        setFeedback({ text: questions, state: "copied" });
    } catch {
      if (box.current?.value !== questions) return;
      box.current.focus();
      box.current.select();
      setFeedback({ text: questions, state: "failed" });
    }
  }
  return (
    <div className="grid min-w-0 content-start gap-2">
      <label htmlFor={id} className="text-meta text-muted-foreground">
        {t(
          "Only the questions below are copied. Nothing is sent automatically.",
          "只复制下列问题，不会自动发送。",
        )}
      </label>
      <textarea
        id={id}
        data-advisor-questions=""
        readOnly
        spellCheck={false}
        ref={box}
        rows={5}
        value={questions}
        className="w-full min-w-0 resize-y rounded-lg border border-border bg-background p-3 text-control leading-relaxed focus-visible:outline-2 focus-visible:outline-ring @min-[740px]/advisor:min-h-64"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11"
          data-advisor-copy=""
          aria-disabled={state === "copying"}
          onClick={copy}
        >
          <Iconify
            iconify={state === "copied" ? "lucide:check" : "lucide:copy"}
            size={16}
            className={state === "copied" ? "text-success" : "text-[#155e55]"}
          />
          {t("Copy questions", "复制问题")}
        </Button>
        <span
          role="status"
          data-advisor-status=""
          data-copy-state={state}
          className={
            state === "failed"
              ? "text-meta text-warning"
              : "text-meta text-success"
          }
        >
          {state === "failed"
            ? t(
                "Copy failed. Copy the selected text manually.",
                "复制失败，请手动复制已选中的文字。",
              )
            : state === "copied"
              ? t("Questions copied.", "问题已复制。")
              : null}
        </span>
      </div>
    </div>
  );
}

function Guide({ input, preview, locale }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const rows = useMemo(() => {
    try {
      return explainStudy(input, preview, locale);
    } catch {
      return null;
    }
  }, [input, preview, locale]);
  if (!rows?.length)
    return (
      <p className="pb-3 text-control text-muted-foreground">
        {rows
          ? t(
              "No questions were generated for this preview.",
              "本次预览没有生成顾问问题。",
            )
          : t(
              "Could not verify the sources. Review the plan before trying again.",
              "暂时无法核对依据，请检查方案后重试。",
            )}
      </p>
    );
  const questions = [...new Set(rows.map((r) => r.question))]
    .map((q, i) => i + 1 + ". " + q)
    .join("\n");
  return (
    <div className="grid min-w-0 gap-4 border-t border-border py-4 @min-[740px]/advisor:grid-cols-2 @min-[740px]/advisor:gap-6">
      <AdvisorCopy questions={questions} locale={locale} />
      <div className="min-w-0">
        <h4 className="m-0 pb-2 text-card-title font-semibold">
          {t("Why these questions matter", "提问依据和下一步")}
        </h4>
        {rows.map((row, index) => (
          <details
            key={JSON.stringify([
              row.code,
              row.event,
              row.destinationTerm,
              row.pairs,
            ])}
            data-advisor-item=""
            data-advisor-code={row.code}
            className="group/question border-t border-border text-control wrap-anywhere"
            open={index === 0}
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-sm py-2 font-medium hover:text-[#155e55] focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              <span>
                {row.title}
                {row.event ? " · " + row.basis : ""}
              </span>
              <Iconify
                iconify="lucide:chevron-down"
                size={16}
                className="shrink-0 text-muted-foreground group-open/question:rotate-180"
              />
            </summary>
            <div className="grid min-w-0 gap-2 pb-3 leading-relaxed">
              {!row.event && (
                <p className="text-muted-foreground">{row.basis}</p>
              )}
              {!!row.pairs.length && (
                <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0 text-meta text-muted-foreground">
                  {row.pairs.map((p) => (
                    <li
                      key={p.term + p.course}
                      data-advisor-pair={p.term + "|" + p.course}
                      className="rounded-sm bg-muted px-2 py-1 tabular-nums"
                    >
                      {p.course} · {localizedTermCode(p.term, locale)}
                    </li>
                  ))}
                </ul>
              )}
              <p className="m-0">{row.impact}</p>
              <p className="m-0 flex items-start gap-2 font-medium">
                <Iconify
                  iconify="lucide:arrow-right"
                  size={16}
                  className="mt-1 shrink-0 text-[#155e55]"
                />
                {row.next}
              </p>
              {row.sources.map((url) => (
                <a
                  key={url}
                  href={url}
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  target="_blank"
                  className="inline-flex min-h-11 w-fit max-w-full items-center gap-1 rounded-sm text-control text-[#155e55] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {url === "https://classes.osu.edu/"
                    ? t("OSU course search", "OSU 官方课程查询")
                    : t("College guidance", "学院指引") +
                      " · " +
                      new URL(url).hostname}
                  <Iconify
                    iconify="lucide:arrow-up-right"
                    size={15}
                    className="shrink-0"
                  />
                </a>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

export function StudyExplanation(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details
      data-study-explanation=""
      className="group/advisor @container/advisor min-w-0 scroll-mt-[calc(var(--app-header-height)+8rem)] rounded-xl border border-border bg-card px-3 @min-[600px]/ref:px-4"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-md py-3 text-card-title font-semibold hover:text-[#155e55] focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Iconify
          iconify="lucide:message-circle"
          size={18}
          className="shrink-0 text-[#155e55]"
        />
        {text(props.locale, "Questions for your advisor", "顾问问题")}
        <Iconify
          iconify="lucide:chevron-down"
          size={16}
          className="ms-auto shrink-0 text-muted-foreground group-open/advisor:rotate-180"
        />
      </summary>
      {open && <Guide {...props} />}
    </details>
  );
}
