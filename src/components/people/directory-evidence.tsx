"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { localizedCampus, localizedTerm, type Locale } from "@/lib/i18n";

type Entry = {
  name: string;
  kind: keyof typeof labels;
  title: string | null;
  organization: string | null;
  campus: string | null;
  course: string | null;
  term: string | null;
  observed: string | null;
  url: string | null;
  archive: string | null;
  verified: string;
};

const labels = {
  department_directory: ["Department directory", "院系名册"],
  archived_directory: ["Archived directory", "历史名册"],
  academic_document: ["Academic document", "教学资料"],
  official_teaching: ["Teaching record", "授课记录"],
};

export function DirectoryEvidence({
  account,
  locale,
}: {
  account: string;
  locale: Locale;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [offset, setOffset] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const zh = locale === "zh";
  useEffect(() => {
    const controller = new AbortController();
    fetch(
      `/api/people/evidence?account=${encodeURIComponent(account)}&offset=${offset}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (
          !data ||
          !Array.isArray(data.entries) ||
          !data.entries.every(
            (entry: Entry) =>
              entry &&
              Object.hasOwn(labels, entry.kind) &&
              typeof entry.name === "string",
          ) ||
          !(
            data.nextOffset === null ||
            (Number.isSafeInteger(data.nextOffset) && data.nextOffset > offset)
          )
        ) {
          throw new Error("Invalid directory records.");
        }
        if (!controller.signal.aborted) {
          setEntries((previous) =>
            offset === 0 ? data.entries : [...previous, ...data.entries],
          );
          setNext(data.nextOffset);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [account, offset, attempt]);
  if (!entries.length && !failed && !busy) return null;
  return (
    <section
      className="mt-3 border-t border-border pt-2 text-meta"
      aria-busy={busy}
    >
      <h4 className="font-semibold">
        {zh ? "有据可查的人员资料" : "Documented appointments and teaching"}
      </h4>
      <ul className="mt-2 space-y-2">
        {entries.map((entry, index) => (
          <li key={index} className="grid min-w-0 gap-0.5">
            <span className="font-medium">
              {[
                entry.name,
                entry.title,
                entry.course,
                entry.term && localizedTerm(entry.term, locale),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span>
              {[
                entry.organization,
                entry.campus &&
                  localizedCampus(entry.campus.toLowerCase(), locale),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className="text-muted-foreground">
              {entry.archive || entry.url ? (
                <a
                  href={entry.archive ?? entry.url ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline"
                >
                  {labels[entry.kind][zh ? 1 : 0]}
                </a>
              ) : (
                labels[entry.kind][zh ? 1 : 0]
              )}
              {entry.observed ? ` · ${entry.observed}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {busy && (
        <span role="status">{zh ? "正在读取资料…" : "Loading records…"}</span>
      )}
      {failed && (
        <p role="status">
          {zh
            ? "暂时无法读取人员资料。"
            : "Personnel records are temporarily unavailable."}
        </p>
      )}
      {!busy && (failed || next !== null) && (
        <Button
          variant="link"
          size="sm"
          type="button"
          onClick={() => {
            setBusy(true);
            setFailed(false);
            if (failed) setAttempt((value) => value + 1);
            else if (next !== null) setOffset(next);
          }}
        >
          {failed
            ? zh
              ? "重试"
              : "Retry"
            : zh
              ? "查看更多资料"
              : "More records"}
        </Button>
      )}
    </section>
  );
}
