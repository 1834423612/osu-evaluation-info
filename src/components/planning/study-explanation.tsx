"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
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
    <div className="grid min-w-0 gap-2 pb-4">
      <label htmlFor={id} className="text-sm text-muted-foreground">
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
        className="w-full min-w-0 resize-y rounded-md border border-border bg-background p-3 text-sm leading-relaxed"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-advisor-copy=""
          aria-disabled={state === "copying"}
          onClick={copy}
        >
          {t("Copy questions", "复制问题")}
        </Button>
        <span
          role="status"
          data-advisor-status=""
          data-copy-state={state}
          className="text-sm text-muted-foreground"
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
      <p className="pb-3 text-sm text-muted-foreground">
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
    <>
      <AdvisorCopy questions={questions} locale={locale} />
      <h4 className="pb-2 text-sm font-medium">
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
          className="border-t border-border text-sm [overflow-wrap:anywhere]"
          open={index === 0}
        >
          <summary className="cursor-pointer py-3 pr-12 font-medium">
            {row.title}
            {row.event ? " · " + row.basis : ""}
          </summary>
          <div className="space-y-2 pb-3 leading-relaxed">
            {!row.event && <p className="text-muted-foreground">{row.basis}</p>}
            {!!row.pairs.length && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {row.pairs.map((p) => (
                  <li
                    key={p.term + p.course}
                    data-advisor-pair={p.term + "|" + p.course}
                  >
                    {p.course} · {localizedTermCode(p.term, locale)}
                  </li>
                ))}
              </ul>
            )}
            <p>
              {row.impact} {row.next}
            </p>
            {row.sources.map((url) => (
              <a
                key={url}
                href={url}
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                target="_blank"
                className="block w-fit text-primary underline underline-offset-4"
              >
                {url === "https://classes.osu.edu/"
                  ? t("OSU course search", "OSU 官方课程查询")
                  : t("College guidance", "学院指引") +
                    " · " +
                    new URL(url).hostname}
              </a>
            ))}
          </div>
        </details>
      ))}
    </>
  );
}

export function StudyExplanation(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details
      data-study-explanation=""
      className="min-w-0 scroll-mt-[calc(var(--app-header-height)+8rem)] border-t border-border"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer py-3 font-medium">
        {text(props.locale, "Questions for your advisor", "顾问问题")}
      </summary>
      {open && <Guide {...props} />}
    </details>
  );
}
