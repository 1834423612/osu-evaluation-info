"use client";
import { useEffect, useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { studySchema, type Study } from "@/lib/lists/model";
import { authorPathway, studyCodes } from "@/lib/lists/study";
import type { Pathway } from "@/lib/lists/pathway-schedule";
import { Button } from "@/components/ui/button";
import { PathwayBody } from "./pathway-reader";
type Records = Pick<Pathway, "meta" | "transfers" | "catalog"> & {
  release: string;
};
async function lookup(query: string, signal: AbortSignal) {
  const r = await fetch("/api/pathways?" + query, { signal });
  if (!r.ok) throw Error("evidence_unavailable");
  return r.json();
}
async function load(study: Study, title: string, signal: AbortSignal) {
  const ref: { program: Pathway; release: string } | null = study.program
    ? await lookup("major=" + encodeURIComponent(study.program), signal)
    : null;
  const codes = studyCodes(study).filter(
    (c) =>
      !ref?.program.catalog[c] && /^[A-Z0-9]{1,16} [A-Z0-9.]{1,16}$/.test(c),
  );
  const batches: Records[] = [];
  // Fixed, bounded batches and one consistent publication across all responses.
  if (!codes.length && !ref) batches.push(await lookup("meta=1", signal));
  for (let i = 0; i < codes.length; i += 75)
    batches.push(
      await lookup(
        new URLSearchParams({
          courses: codes.slice(i, i + 75).join(","),
        }).toString(),
        signal,
      ),
    );
  const first = ref?.program ?? batches[0];
  const release = ref?.release ?? batches[0].release;
  const catalog = { ...first.catalog },
    guides = { ...first.transfers.guides },
    sections = { ...first.transfers.sections };
  for (const b of batches) {
    if (b.release !== release) throw Error("publication_changed");
    Object.assign(catalog, b.catalog);
    Object.assign(guides, b.transfers.guides);
    Object.assign(sections, b.transfers.sections);
  }
  return {
    release,
    ...authorPathway(
      title,
      study,
      {
        meta: first.meta,
        transfers: { sources: first.transfers.sources, guides, sections },
        catalog,
      },
      ref?.program,
    ),
  };
}
export function StudyReader({
  study,
  title,
  locale,
  initialVariant,
  preview = false,
  onVariant,
}: {
  study: Study;
  title: string;
  locale: Locale;
  initialVariant?: string;
  preview?: boolean;
  onVariant?: (index: number) => void;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const [result, show] = useState<Pathway | "error" | "invalid">();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const parsed = studySchema.safeParse(study);
    const response = parsed.success
      ? load(parsed.data, title, controller.signal)
      : Promise.resolve("invalid" as const);
    response.then(
      (v) => {
        if (!controller.signal.aborted) show(v);
      },
      () => {
        if (!controller.signal.aborted) show("error");
      },
    );
    return () => controller.abort();
  }, [study, title, attempt]);
  if (result === "invalid")
    return (
      <p role="alert">
        {t("Finish the plan fields to preview.", "请先补全方案字段再预览。")}
      </p>
    );
  if (result === "error")
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => retry((n) => n + 1)}
      >
        {t("Reload plan", "重新加载课单")}
      </Button>
    );
  if (!result)
    return <p role="status">{t("Loading plan…", "正在载入课单…")}</p>;
  return (
    <div className="mb-6 min-w-0" data-study-tools>
      <PathwayBody
        data={result}
        embedded
        initialVariant={initialVariant}
        preview={preview}
        onVariant={onVariant}
        authorStudy={study}
      />
    </div>
  );
}
