import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { StudyCompletion } from "./study-completion";
import type { Pathway } from "@/lib/lists/pathway-schedule";
import { Input, Textarea } from "@/components/ui/input";
import { text, type Locale } from "@/lib/i18n";
import type { Study } from "@/lib/lists/model";
type Version = Study["versions"][number];
const inputStyle = "mt-1 w-full min-w-0 bg-white";
const lines = (value: string) => (value ? value.split("\n") : []);
function LongField({
  locale,
  label,
  value,
  onChange,
  rows = 4,
  maxLength,
  perLine = false,
}: {
  locale: Locale;
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  maxLength?: number;
  perLine?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const items = lines(value).filter((s) => s.trim());
  const t = (a: string, b: string) => text(locale, a, b);
  return (
    <div className="grid min-w-0 gap-1 border-t border-slate-200 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {label}
          {perLine && " · " + items.length}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={editing}
          aria-label={t(
            (editing ? "Done editing " : "Edit ") + label,
            (editing ? "完成编辑" : "编辑") + label,
          )}
          onClick={() => setEditing(!editing)}
        >
          {editing ? t("Done", "完成") : t("Edit", "编辑")}
        </Button>
      </div>
      {editing ? (
        <>
          {perLine && (
            <p className="text-meta text-muted-foreground">
              {t("One per line", "每行一条")}
            </p>
          )}
          <Textarea
            aria-label={label}
            rows={rows}
            value={value}
            maxLength={maxLength}
            className={inputStyle}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => {
              if (perLine && items.join("\n") !== value)
                onChange(items.join("\n"));
            }}
          />
        </>
      ) : (
        <p className="line-clamp-2 text-meta leading-relaxed [overflow-wrap:anywhere] text-slate-600">
          {items.join(" · ") || t("Optional", "选填")}
        </p>
      )}
    </div>
  );
}
export function StudySettings({
  locale,
  view,
  version,
  data,
  change,
  edit,
  programChoice,
  reference,
}: {
  locale: Locale;
  view: "rules" | "settings";
  version: Version;
  data: Study;
  change: (patch: Partial<Version>) => void;
  edit: (patch: Partial<Study>) => void;
  programChoice: ReactNode;
  reference?: Pathway;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [minimum, setMinimum] = useState<string>();
  const versionIndex = data.versions.indexOf(version);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 text-control">
      {view === "rules" && (
        <>
          <label>
            {t("Version name", "版本名称")}
            <Input
              className={inputStyle}
              maxLength={100}
              value={version.name}
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          {!reference && (
            <p className="text-meta text-muted-foreground">
              {t(
                "Choose a program in Shared settings to fill this version’s details.",
                "在共用信息里选择专业，即可自动补齐版本说明与核对项。",
              )}
            </p>
          )}
          <LongField
            key={"note-" + versionIndex}
            locale={locale}
            label={t("Who this helps and why", "适合谁，如何安排")}
            maxLength={1600}
            value={version.note}
            onChange={(note) => change({ note })}
          />
          {(["checks", "gaps"] as const).map((k) => (
            <LongField
              key={k + "-" + versionIndex}
              locale={locale}
              label={
                k === "checks"
                  ? t("Program checks", "专业核对")
                  : t("Open questions", "待确认要求")
              }
              perLine
              value={version[k].join("\n")}
              onChange={(value) => change({ [k]: lines(value) })}
            />
          ))}
        </>
      )}
      {view === "settings" && (
        <>
          <div className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border border-teal-100 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-teal-900">
                {t("BDP reference", "BDP 培养计划")}
              </span>
              {data.program && (
                <span className="text-meta text-muted-foreground">
                  {data.program} · {data.versionLabel}
                </span>
              )}
            </div>
            <p className="text-meta text-slate-600">
              {t(
                "Fill requirements and sources from a major. Matched courses get GE areas, alternatives and follow-ups. Your edits stay in place.",
                "选专业补齐要求和来源。课号、学期匹配时带入通识用途、备选和后续课，保留你的修改。",
              )}
            </p>
            {programChoice}
            {reference && (
              <StudyCompletion
                key={reference.code + "-" + versionIndex}
                data={data}
                locale={locale}
                versionIndex={versionIndex}
                program={reference}
                edit={edit}
              />
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              {t("Degree minimum", "学分目标")}
              <Input
                className={inputStyle}
                inputMode="decimal"
                type="text"
                value={
                  minimum !== undefined &&
                  Object.is(Number(minimum.replace(",", ".")), data.minimum)
                    ? minimum
                    : data.minimum || ""
                }
                onBlur={() => setMinimum(undefined)}
                placeholder={t("Optional", "选填")}
                onChange={(e) => {
                  setMinimum(e.target.value);
                  edit({ minimum: Number(e.target.value.replace(",", ".")) });
                }}
              />
            </label>
          </div>
          <label>
            {t("Track", "专业方向")}
            <Input
              className={inputStyle}
              maxLength={280}
              value={data.track}
              onChange={(e) => edit({ track: e.target.value })}
            />
          </label>
          <label>
            {t("BDP edition", "BDP 版本")}
            <Input
              className={inputStyle}
              maxLength={60}
              placeholder="AU2024"
              value={data.versionLabel}
              onChange={(e) => edit({ versionLabel: e.target.value })}
            />
          </label>
          <LongField
            locale={locale}
            label={t("Assumptions", "编排前提")}
            maxLength={4000}
            value={data.assumptions}
            onChange={(assumptions) => edit({ assumptions })}
          />
          <LongField
            locale={locale}
            label={t("Source links (HTTPS)", "依据链接（HTTPS）")}
            perLine
            value={data.sources.join("\n")}
            onChange={(value) => edit({ sources: lines(value) })}
          />
        </>
      )}
    </div>
  );
}
