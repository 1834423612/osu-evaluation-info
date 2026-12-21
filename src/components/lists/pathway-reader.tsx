"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppShell } from "@/components/layout/app-shell";
import { AppFooter } from "@/components/layout/app-footer";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { text, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";
import {
  materialize,
  type Pathway,
  type PathwayItem,
  type Variant,
} from "@/lib/lists/pathway-schedule";
import { PathwayCover } from "./pathway-shelf";
import { PathwayActions } from "./pathway-actions";
import { Requirements, TransferChoices, HostGuide } from "./pathway-evidence";

export function PathwayReader({ data }: { data: Pathway }) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const search = useSearchParams();
  const selected = data.variants.find(
    (v) => v.id === (search.get("variant") ?? "standard"),
  );
  const variant = selected ?? data.variants[0];
  const back = new URLSearchParams();
  for (const k of ["pathways", "major", "q", "theme", "host"])
    if (search.get(k)) back.set(k, search.get(k)!);
  const assigned = { ...data.base, ...variant.changes };
  const choices: Record<string, string> = {};
  for (const [code, key] of Object.entries(assigned)) {
    const options = data.options[key.slice(-1) + "|" + code] ?? [];
    const choice = options.find((c) => search.getAll("swap").includes(c));
    if (choice) choices[code] = choice;
  }
  function change(id: string, next: Record<string, string> = {}) {
    const params = new URLSearchParams(back);
    params.set("variant", id);
    for (const c of Object.values(next)) params.append("swap", c);
    window.history.replaceState(null, "", "?" + params);
  }
  const terms = materialize(data, variant.id, choices);
  const props = { variant, locale, data };
  const label = (key: string) => semesterLabel(periodLabel(key), locale);
  const {
    pendingHours: pending,
    publishedHours: observed,
    estimatedHours: estimated,
  } = variant;
  const changed = Object.entries(variant.changes);
  return (
    <>
      <AppHeader active="lists" />
      <AppShell
        className="rr-block max-w-none bg-[#fffdf8] pt-0 sm:pt-0"
        data-telemetry-private
      >
        <div className="-mx-4 bg-[#282233] px-4 pb-6 text-[#fffbef] sm:-mx-6 sm:px-6 xl:-mx-8 xl:px-8 2xl:-mx-10 2xl:px-10">
          <div className="mx-auto max-w-[1168px]">
            <Link
              prefetch={false}
              className="my-2 inline-flex min-h-11 items-center gap-2 text-control hover:underline"
              href={{
                pathname: "/lists",
                query: Object.fromEntries(back),
                hash: "pathways",
              }}
            >
              <Iconify iconify="lucide:arrow-left" />
              {t("All pathways", "全部专业课单")}
            </Link>
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="shrink-0">
                <PathwayCover code={data.code} />
              </div>
              <div className="min-w-0">
                <PageHeader
                  title={t(data.title, data.titleZh)}
                  className="mb-1! [&_h1]:text-inherit"
                />
                <p className="text-control text-[#f1e7da]">
                  {data.code} · Columbus ·{" "}
                  {t("Autumn 2026 entry", "2026 秋季入学")}
                </p>
                <p className="mt-1 text-control text-[#e3dbe9]">
                  {t(data.track, data.trackZh)}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="mx-auto grid max-w-[1168px] items-start gap-6 py-6 lg:grid-cols-[21rem_minmax(0,1fr)] lg:gap-10">
          <aside className="grid min-w-0 gap-4">
            <div>
              <label
                id="version-label"
                className="mb-2 block text-card-title font-semibold"
              >
                {t("Choose a pathway", "选择课单版本")}
              </label>
              <ChoiceSelect
                aria-labelledby="version-label"
                className="min-h-11! w-full justify-between"
                value={variant.id}
                onValueChange={(v) => {
                  if (v !== variant.id) change(v);
                }}
              >
                {data.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {t(v.title, v.titleZh)}
                  </option>
                ))}
              </ChoiceSelect>
              {!selected && (
                <p role="alert" className="mt-2 text-control text-warning">
                  {t(
                    "Unknown version. Showing the four-year plan.",
                    "未找到该版本，当前展示四年基准课单。",
                  )}
                </p>
              )}
            </div>
            <div className="grid gap-2 text-control" aria-live="polite">
              <p>
                {variant.id === "standard"
                  ? t(
                      "Eight semesters without summer classes. Assumes admission, placement and required grades.",
                      "八个常规学期，不排暑课。假设满足录取、分级和成绩要求。",
                    )
                  : t(variant.note, variant.noteZh)}
              </p>
              {changed.length > 0 && (
                <ul className="divide-y border-y">
                  {changed.map(([code, key]) => (
                    <li
                      key={code}
                      className="flex flex-wrap items-baseline justify-between gap-x-2 py-2"
                    >
                      <a
                        href={"#term-" + key}
                        className="font-semibold text-primary hover:underline"
                      >
                        {code}
                      </a>
                      <span className="text-meta text-muted-foreground">
                        {data.base[code]
                          ? label(data.base[code])
                          : t("Added", "新增")}{" "}
                        → {label(key)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {Object.keys(choices).length > 0 && (
                <div>
                  <p>
                    {Object.entries(choices)
                      .map(([a, b]) => a + " → " + b)
                      .join(" · ")}
                  </p>
                  <Button
                    variant="link"
                    className="px-0"
                    onClick={() => change(variant.id)}
                  >
                    {t("Restore this version", "还原这个版本")}
                  </Button>
                </div>
              )}
            </div>
            <PathwayActions {...props} terms={terms} />
            <p className="text-meta text-muted-foreground">
              {t(
                "AI-designed example. OSU has not approved this plan. Check your own BDP and advisor before registering.",
                "AI 编排示例，未经 OSU 审定。选课前请核对个人 BDP 并咨询顾问。",
              )}
            </p>
            <Requirements {...props} choices={choices} />
          </aside>
          <article className="grid min-w-0 gap-6">
            <section>
              <h2 className="text-section-title font-semibold">
                {t("Semester load", "学期负荷")}
              </h2>
              <p className="mt-1 text-control tabular-nums">
                {t("Published terms", "已发布学期")} {observed} ·{" "}
                {t("Projected", "同季推算")} {estimated}
                {pending > 0 &&
                  " · " + t("Transfer pending", "外修待审") + " " + pending}
                {variant.reservedHours > 0 &&
                  " · " +
                    t("Fieldwork reserved", "实习预留") +
                    " " +
                    variant.reservedHours}
                {" · "}
                {t("Total load", "计划总负荷")}{" "}
                {terms.reduce((n, t) => n + t.load, 0)} ·{" "}
                {t("Degree minimum", "最低毕业要求")} {data.minimum}{" "}
                {t("credits", "学分")}
              </p>
              <div className="my-3 flex flex-wrap gap-1 sm:gap-2">
                {terms.map((term) => {
                  const delta =
                    term.load -
                    Object.entries(data.base)
                      .filter(([, k]) => k === term.key)
                      .reduce(
                        (n, [c]) =>
                          n +
                          (c.startsWith("@")
                            ? Number(c.split("|")[1])
                            : data.catalog[c].seasons[term.key[3]].credits),
                        0,
                      );
                  const season = term.key.endsWith("8")
                    ? t("AU", "秋")
                    : term.key.endsWith("2")
                      ? t("SP", "春")
                      : t("SU", "夏");
                  return (
                    <a
                      key={term.key}
                      href={"#term-" + term.key}
                      aria-label={
                        semesterLabel(term.term, locale) + " · " + term.load
                      }
                      className="group flex min-w-12 flex-1 flex-col items-center gap-1 rounded-md px-0.5 py-1 text-meta tabular-nums hover:bg-muted"
                    >
                      <strong className="text-control">{term.load}</strong>
                      <span className="flex h-12 w-full items-end overflow-hidden rounded-sm bg-[#efece6]">
                        <span
                          className={
                            "w-full group-hover:bg-primary " +
                            (term.key.endsWith("4")
                              ? "bg-[#337366]"
                              : "bg-[#746383]")
                          }
                          style={{ height: (100 * term.load) / 18 + "%" }}
                        />
                      </span>
                      <span>
                        {season}
                        {term.key.slice(1, 3)}
                      </span>
                      {changed.length > 0 && (
                        <span className="text-muted-foreground">
                          {delta === 0 ? "–" : delta > 0 ? "+" + delta : delta}
                        </span>
                      )}
                    </a>
                  );
                })}
              </div>
              <p className="text-meta text-muted-foreground">
                {changed.length > 0 &&
                  t(
                    "Changes compare this version with the four-year plan. ",
                    "增减值与四年基准课单比较。",
                  )}
                {t(
                  "After Spring 2027, offerings are same-season estimates. Hours use OSU targets. The host school may assign different credits.",
                  "2027 春季之后按同季记录推算开课情况。图中按 OSU 目标课学分统计，外校课程实际学分可能不同。",
                )}
              </p>
            </section>
            <TransferChoices
              {...props}
              key={variant.id}
              onlineOnly={back.get("host") === "online"}
            />
            {terms.map((term) => (
              <section
                key={variant.id + term.key}
                id={"term-" + term.key}
                className="scroll-mt-24"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#54495e] pb-2">
                  <h2 className="text-section-title font-semibold">
                    {semesterLabel(term.term, locale)}
                  </h2>
                  <span className="text-control font-medium tabular-nums">
                    {term.items.some((x) => x.transfer)
                      ? t("Transfer pending", "外修待审")
                      : term.key > "1272"
                        ? t("Projected", "推算")
                        : t("Published term", "已发布学期")}{" "}
                    · {term.load} {t("credits", "学分")}
                  </span>
                </div>
                <ul className="divide-y divide-[#e3ddd6]">
                  {term.items.map((item) => (
                    <Course
                      key={item.original}
                      {...props}
                      item={item}
                      choose={(code) => {
                        const next = { ...choices };
                        if (code === item.original) delete next[code];
                        else next[item.original] = code;
                        change(variant.id, next);
                      }}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </article>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}

function Course({
  data,
  variant,
  locale,
  item,
  choose,
}: {
  data: Pathway;
  variant: Variant;
  locale: Locale;
  item: PathwayItem;
  choose: (code: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [expanded, setExpanded] = useState(false);
  const { code, original, title, credits, options, observed } = item;
  if (item.reserved)
    return (
      <li className="py-3 text-control">
        {title} · {t("Reserved hours, subject to approval", "预留负荷，待审批")}{" "}
        {credits}
      </li>
    );
  const { metrics, peer } = data.catalog[code];
  const [subject, catalogNumber] = [
    code.slice(0, code.lastIndexOf(" ")),
    code.slice(code.lastIndexOf(" ") + 1),
  ];
  const after = data.edges.filter(([a]) => a === original).map(([, b]) => b);
  return (
    <li className="py-3 text-control">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
            prefetch={false}
            href={{
              pathname: "/",
              query: {
                q: code,
                campus: "col",
                term: observed,
                course: [observed, subject, catalogNumber, "COL"].join("-"),
                detailTab: "sections",
              },
            }}
          >
            {code}
            <Iconify iconify="lucide:arrow-up-right" size={14} />
          </Link>
          <p>{title}</p>
        </div>
        <span className="shrink-0 text-meta font-medium tabular-nums">
          {credits} {t("cr", "学分")}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 text-meta">
        {item.transfer && (
          <a href="#transfer" className="text-warning underline">
            {t("External study pending", "校外修读待确认")}
          </a>
        )}
        {original !== code && (
          <span className="text-success">
            {t("Instead of", "替代")} {original}
          </span>
        )}
        {!item.classes && !item.transfer && (
          <span className="text-warning">
            {t(
              "Catalog only · verify undergraduate sections",
              "仅有目录记录，需复核本科班次",
            )}
          </span>
        )}
        {variant.review.includes(code) && (
          <span className="text-warning">
            {t("Check requirements", "需复核条件")}
          </span>
        )}
        {variant.changes[original] && (
          <span>{t("Rescheduled or added", "调整或新增")}</span>
        )}
        {peer && (
          <span className="text-muted-foreground">
            {t("RMP difficulty", "RMP 难度")} {peer.difficulty}/5 (
            {peer.reports})
          </span>
        )}
      </div>
      {options.length > 0 && (
        <div>
          <Button
            variant="link"
            size="sm"
            className="min-h-10 px-0!"
            aria-expanded={expanded}
            aria-label={t(
              "Alternatives for " + original,
              original + " 的备选课",
            )}
            onClick={() => setExpanded(!expanded)}
          >
            <Iconify iconify="lucide:arrow-left-right" />
            {t("Alternatives", "备选课")} ({options.length})
          </Button>
          {expanded && (
            <div className="mb-2 grid gap-1 rounded-lg bg-[#f2eee7] p-3">
              <p className="mb-1 text-meta">
                {t(
                  "Same credits and GE area in this season. Verify exclusions and seats before switching.",
                  "同季、同学分、相同通识类别。切换前请核对互斥规则与余位。",
                )}
              </p>
              {[original, ...options].map((c, i) => (
                <Button
                  key={c}
                  variant="ghost"
                  className="h-auto! min-h-11 justify-start gap-2 px-2! py-2 text-left whitespace-normal aria-pressed:bg-card aria-pressed:text-primary"
                  aria-pressed={c === code}
                  onClick={() => choose(c)}
                >
                  <span className="font-semibold">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span>
                    {c} · {data.catalog[c].seasons[observed[3]].title}
                  </span>
                  {code === c && (
                    <Iconify iconify="lucide:check" className="ml-auto" />
                  )}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      <details>
        <summary className="w-fit cursor-pointer py-1.5 text-meta font-medium text-muted-foreground hover:text-primary">
          {t("Requirements and course evidence", "课程要求与开课依据")}
        </summary>
        <div className="grid gap-2 border-l-2 pl-3 text-meta">
          {!item.transfer && <HostGuide code={code} locale={locale} />}
          {variant.requirements[code] && (
            <p>BDP · {variant.requirements[code]}</p>
          )}
          {after.length > 0 && (
            <p>
              {t("Next in this plan", "本课单的后续课")} · {after.join(", ")}
            </p>
          )}
          {item.tags.length > 0 && (
            <p>
              {t("Catalog attributes", "目录属性")} · {item.tags.join(" / ")}
            </p>
          )}
          {item.rules.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          <p>
            Columbus · {semesterLabel(periodLabel(observed), locale)}
            {item.classes !== undefined &&
              " · " +
                item.classes +
                t(" class numbers", " 个班号") +
                " · " +
                item.distance +
                t(" distance learning", " 个远程班号") +
                " · " +
                item.syllabi +
                t(" syllabus matches", " 个大纲匹配")}
          </p>
          {metrics.map((m) => (
            <p key={m.instrument}>
              {m.instrument} · {m.score}/5 · {m.responseCount}{" "}
              {t("responses through", "份反馈，截至")} {m.lastTerm}
            </p>
          ))}
          {peer && (
            <p>
              {t(
                "RMP is a two-year sample of matched student reports. It measures perceived difficulty, separately from OSU evaluations.",
                "RMP 为近两年匹配的学生自报难度，和 OSU 官方评教分开统计。",
              )}
            </p>
          )}
        </div>
      </details>
    </li>
  );
}
