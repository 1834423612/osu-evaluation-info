import type { ReactNode } from "react";
import { Input, Textarea } from "@/components/ui/input";
import { text, type Locale } from "@/lib/i18n";
import type { Study } from "@/lib/lists/model";
type Version = Study["versions"][number];
const inputStyle = "mt-1 w-full min-w-0 bg-white";
const lines = (value: string) => (value ? value.split("\n") : []);
export function StudySettings({
  locale,
  view,
  version,
  data,
  change,
  edit,
  programChoice,
}: {
  locale: Locale;
  view: "rules" | "settings";
  version: Version;
  data: Study;
  change: (patch: Partial<Version>) => void;
  edit: (patch: Partial<Study>) => void;
  programChoice: ReactNode;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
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
          <label>
            {t("Who this helps and why", "适合谁，如何安排")}
            <Textarea
              className={inputStyle}
              value={version.note}
              maxLength={1600}
              onChange={(e) => change({ note: e.target.value })}
            />
          </label>
          {(["checks", "gaps"] as const).map((k) => (
            <label key={k}>
              {k === "checks"
                ? t("Program checks · one per line", "专业核对 · 每行一条")
                : t("Open questions · one per line", "待确认要求 · 每行一条")}
              <Textarea
                className={inputStyle}
                rows={4}
                value={version[k].join("\n")}
                onChange={(e) => change({ [k]: lines(e.target.value) })}
              />
            </label>
          ))}
        </>
      )}
      {view === "settings" && (
        <>
          <div className="grid gap-2 rounded-xl border border-teal-100 bg-white p-3">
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
                "Use a program to suggest requirements for new courses. Existing courses stay unchanged.",
                "选择专业后，新加课程会匹配培养要求。已安排的课程保持不变。",
              )}
            </p>
            {programChoice}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              {t("Degree minimum", "学分目标")}
              <Input
                className={inputStyle}
                inputMode="decimal"
                type="text"
                defaultValue={data.minimum || ""}
                placeholder={t("Optional", "选填")}
                onChange={(e) =>
                  edit({ minimum: Number(e.target.value.replace(",", ".")) })
                }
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
          <label>
            {t("Assumptions", "编排前提")}
            <Textarea
              className={inputStyle}
              value={data.assumptions}
              maxLength={4000}
              onChange={(e) => edit({ assumptions: e.target.value })}
            />
          </label>
          <label>
            {t(
              "Source links · one HTTPS address per line",
              "依据链接 · 每行一条 HTTPS 地址",
            )}
            <Textarea
              className={inputStyle}
              rows={4}
              value={data.sources.join("\n")}
              onChange={(e) =>
                edit({ sources: e.target.value ? lines(e.target.value) : [] })
              }
            />
          </label>
        </>
      )}
    </div>
  );
}
