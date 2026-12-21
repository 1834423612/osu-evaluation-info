import { useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { areas } from "@/components/planning/degree-checklist";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";
import {
  transferSources,
  transferOptions,
  transferGuide,
} from "@/lib/lists/pathway-transfer";
import type { Pathway, Variant } from "@/lib/lists/pathway-schedule";

type Props = { data: Pathway; variant: Variant; locale: Locale };
export function HostGuide({ code, locale }: { code: string; locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const guide = transferGuide(code);
  if (!guide.length) return null;
  return (
    <details className="text-meta">
      <summary className="cursor-pointer py-2 font-medium text-primary hover:underline">
        {t("Find host courses", "查询外校对应课")} · {guide[0].target}
      </summary>
      <p>
        <a
          href={transferSources.equivalencies}
          target="_blank"
          rel="noreferrer"
          className="font-semibold underline"
        >
          {t("Fisher guide", "Fisher 对照表")}
        </a>
        {" · "}
        {t(
          "Look up these course numbers. Confirm the exact OSU number, delivery, proctoring and approval with your college. A plus sign means both classes are required.",
          "以下仅为查课线索。请与本学院核对 OSU 精确课号、授课与监考方式及抵免批复。加号表示两门都要修。",
        )}
      </p>
      {code.startsWith("MATH ") && (
        <a
          href="https://math.osu.edu/undergrad/transfer-credit/pre-eval"
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-block underline"
        >
          {t("Request a math pre-evaluation", "数学系预评估流程")}
        </a>
      )}
      {code === "ENGLISH 1110.01" && (
        <a
          href="https://english.osu.edu/writing-programs/wil-e-curriculum"
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-block underline"
        >
          {t(
            "Check placement and first-year writing support",
            "核对写作分级和大一写作辅导",
          )}
        </a>
      )}
      <ul className="mt-1 grid gap-x-2 sm:grid-cols-2">
        {guide.map((h) => (
          <li key={h.school}>
            <a
              href={h.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-1 font-medium underline underline-offset-4"
            >
              {h.school} · {h.course}
              <Iconify iconify="lucide:arrow-up-right" size={14} />
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function TransferChoices({
  data,
  variant,
  locale,
  onlineOnly,
}: Props & { onlineOnly: boolean }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [online, setOnline] = useState(onlineOnly);
  if (!variant.transfer) return null;
  const { target, fallback } = variant.transfer;
  const term = variant.changes[target];
  const choices = transferOptions(target, term);
  const filtered = online
    ? choices.filter((c) => c.sameTerm && c.mode === "online")
    : choices;
  return (
    <section
      id="transfer"
      className="scroll-mt-28 border-t-2 border-[#336b60] bg-[#eff6f0] px-4 py-4 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section-title font-semibold">
          {t("Study elsewhere", "校外修读")} · {target}
        </h2>
        <Button
          variant="outline"
          aria-pressed={online}
          onClick={() => setOnline(!online)}
          className="min-h-11 aria-pressed:border-[#226253] aria-pressed:bg-[#226253] aria-pressed:text-white"
        >
          <Iconify iconify={online ? "lucide:check" : "lucide:monitor"} />
          {t("This term, fully online only", "仅看当期纯线上")}
        </Button>
      </div>
      <p className="mt-1 text-control">
        {semesterLabel(periodLabel(term), locale)} ·{" "}
        {t(
          "Online sections first. Check guest eligibility, exams and dates. Seats are not live.",
          "纯线上班优先。请复核访学生资格、考试方式和日期，余位以学校实时课表为准。",
        )}
      </p>
      <ul className="my-3 divide-y divide-[#cdded3]">
        {filtered.map((c) => (
          <li
            key={c.school + c.course}
            className="grid gap-1 py-3 text-control sm:grid-cols-[1.25fr_1fr_1fr] sm:gap-4"
          >
            <div>
              <a
                className="inline-flex min-h-8 items-center gap-1 font-semibold text-[#174f46] underline underline-offset-4"
                href={c.url}
                target="_blank"
                rel="noreferrer"
              >
                {c.school} · {c.course}
                <Iconify iconify="lucide:external-link" size={14} />
              </a>
              <p className="text-meta text-muted-foreground">{c.name}</p>
              {c.hostHours && (
                <p className="text-meta">
                  {c.hostHours} {t("host credits", "外校学分")}
                </p>
              )}
            </div>
            <div>
              <div className="font-medium">
                {semesterLabel(periodLabel(c.observed), locale)}{" "}
                {c.section && " · #" + c.section}
              </div>
              <p className="text-meta">
                {c.dates}{" "}
                {!c.sameTerm && t("Other term only", "仅供跨学期参考")}
              </p>
              {c.note && (
                <p className="mt-1 text-meta">
                  {t("Check", "需核实")} · {t(c.note, c.noteZh ?? c.note)}
                </p>
              )}
            </div>
            <div>
              <a
                className="underline underline-offset-4"
                href={c.policy}
                target="_blank"
                rel="noreferrer"
              >
                {c.mode === "online"
                  ? t("Fully online", "纯线上")
                  : c.mode === "campus"
                    ? t("Campus visit required", "需要到校")
                    : c.mode === "draft"
                      ? t("Draft · asynchronous", "草案 · 异步网课")
                      : t("Asynchronous", "异步网课")}
              </a>
              <p className="text-meta text-muted-foreground">
                {c.school === "Tri-C"
                  ? t("May require in-person proctoring", "可能需线下监考")
                  : c.school === "CSU"
                    ? t(
                        "Check online proctoring and fees",
                        "核对线上监考与附加费",
                      )
                    : c.school === "Lakeland"
                      ? t(
                          "Preview schedule · no campus exams",
                          "课表预览 · 无需到校考试",
                        )
                      : t("Check the exact section", "请核对具体班次")}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {!filtered.length && (
        <p role="status" className="pb-3 text-control">
          {t(
            "No fully online section verified for that term. Show other terms for reference.",
            "尚无当期纯线上班次证据。取消筛选可看其他学期的记录。",
          )}
        </p>
      )}
      <div className="grid gap-1 text-control">
        {!online && <HostGuide code={target} locale={locale} />}
        <p>
          {t("Check", "先用")}{" "}
          <a
            className="font-semibold underline"
            href={transferSources.search}
            target="_blank"
            rel="noreferrer"
          >
            Transferology
          </a>{" "}
          {t(
            "for the exact campus and course. Confirm prerequisites, minimum grades and residency with your advisor. Send a final transcript to OSU and verify the BDP result.",
            "核对校区和课程。请顾问确认先修、最低成绩和驻校学分，再送正式成绩单给 OSU，最后核对 BDP。",
          )}
        </p>
        <p>
          {data.college === "Business"
            ? t(
                "Fisher requires 30 OSU hours in business, accounting and economics combined. At most 3 approved transfer hours can count toward specialization. Finish any external prerequisite and submit proof of the final grade before enrolling in or waitlisting for the next course.",
                "Fisher 要求商科、会计和经济合计至少 30 学分在 OSU 修读。方向课最多抵 3 个获批学分。校外先修课必须修完并提交最终成绩证明，才能注册或候补后续课程。",
              )
            : t(
                "These mappings come from Fisher. Ask your own college whether they apply.",
                "对照关系来自 Fisher，请由本学院确认适用性。",
              )}
        </p>
        <p>
          {t(
            "All BDP matches and later placements assume transfer approval.",
            "本课单的 BDP 匹配和后续课程安排均以转学分获批为前提。",
          )}
          {variant.transfer.successors.length > 0 && (
            <>
              {" "}
              {t("Check these follow-on courses", "需复核的后续课程")} ·{" "}
              {variant.transfer.successors.join(" · ")}
            </>
          )}
        </p>
        <p className="font-semibold">
          {t("Keep the OSU fallback until approval", "批复前保留原校备选")} ·{" "}
          {semesterLabel(periodLabel(fallback), locale)} · {target}
        </p>
        <p className="mt-1 flex flex-wrap gap-4 text-meta">
          <a
            href={transferSources.equivalencies}
            className="underline"
            target="_blank"
            rel="noreferrer"
          >
            {t("Fisher transfer guide", "Fisher 课程对照表")}
          </a>
          <a
            href={transferSources.process}
            className="underline"
            target="_blank"
            rel="noreferrer"
          >
            {t("Registrar’s transfer process", "注册处转学分流程")}
          </a>
        </p>
      </div>
    </section>
  );
}

const checksByProgram: Record<string, [string, string]> = {
  "PSYCH-BS": [
    "Obtain the advanced-course review and confirm that PSYCH 4510 covers both lab and writing.",
    "进阶课前请顾问审核，并确认 PSYCH 4510 能否同时覆盖实验和写作。",
  ],
  "BIOLOGY-BS": [
    "Get department sign-off on BIOLOGY 3501.05 with 4901 and the lab selection.",
    "请生物系核准 BIOLOGY 3501.05 与 4901 的组合及实验课选择。",
  ],
  "HSPROG-BS": [
    "Declare the sociology minor after SOCIOL 1101. Check its 15 separate hours and exclude the survey from degree hours.",
    "完成 SOCIOL 1101 后申报社会学辅修，核实 15 个独立辅修学分，并从毕业学分中扣除入学课。",
  ],
  "POLSCI-BA": [
    "Compare the Autumn 2025 tree with the Autumn 2026 department sheet for the American politics focus and skills.",
    "公开树为 2025 秋，按 2026 秋院系表复核美国政治侧重与技能课。",
  ],
  "ECENG-BS": [
    "Check the electrical track and allocation of the 27 elective hours. The tree still flags a six-hour communications and DSP block.",
    "核对电气方向与 27 个选修学分的分配。公开树仍提示通信与数字信号处理的 6 学分要求。",
  ],
  "SOCWORK-BS": [
    "Confirm placement before counting the two five-hour SOCWORK 4189 reservations. Pair each with its field seminar.",
    "落实实习后才能确认两次各 5 学分的 SOCWORK 4189 预留项，每学期须配套实习研讨课。",
  ],
  "MATH-BS": [
    "Confirm the specialization prerequisites and the STAT 4201 and 4202 sequence.",
    "核实所选方向的先修要求及 STAT 4201、4202 序列。",
  ],
  "INTSTD-BA": [
    "Obtain approval for both concentrations. Verify the spring prerequisite for INTSTDS 4852 before changing its term.",
    "请院系批准两个方向，调整 INTSTDS 4852 前重新核对不同学期的先修条件。",
  ],
  "HISTORY-BA": [
    "Ask whether North America concentration and breadth courses can overlap under categories B and C.",
    "确认北美方向课程和广度课在 B、C 类的重复计入上限。",
  ],
};
export function Requirements({
  data,
  variant,
  locale,
  choices,
}: Props & { choices: Record<string, string> }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { gaps, checks, counts } = variant;
  const sources = data.sources.filter((url) => url !== data.sample?.url);
  const base = t(data.assumptions, data.assumptionsZh);
  return (
    <div className="divide-y border-y text-control">
      <details>
        <summary className="cursor-pointer py-3 font-semibold">
          {t("BDP and GE matches", "BDP 与通识要求对照")} · {data.versionLabel}{" "}
          {gaps.length > 0 && (
            <span className="text-warning">
              {" "}
              · {gaps.length} {t("unresolved", "项未匹配")}
            </span>
          )}
        </summary>
        <div className="grid gap-3 pb-4">
          <p>
            {t("Public program tree", "公开专业树")} {data.id} ·{" "}
            {t("Version", "版本")} {data.version} · {data.nodes}{" "}
            {t("nodes", "节点")} · {data.meta.edition}
          </p>
          <p>
            {t(
              "Candidate matches for this example. Advisor decisions, grades and overlaps are unresolved. Any swaps still need a fresh audit.",
              "以下是样例的候选匹配，审批、成绩和重复计入规则待确认。更换课程后须重新审核。",
            )}
          </p>
          {data.state !== "tree_observed" && (
            <p className="text-warning">
              {t(
                "Conditional program tree. Confirm your track and requirements in BDP.",
                "该专业树有条件分支或投影规则。请到 BDP 核对方向和适用要求。",
              )}
            </p>
          )}
          {gaps.length > 0 && (
            <div role="note">
              <b>{t("Unresolved by the planner", "规划器未能判定")}</b>
              {checksByProgram[data.code] && (
                <p className="my-1">{t(...checksByProgram[data.code])}</p>
              )}
              <ul className="list-disc pl-5">
                {gaps.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          <dl className="grid gap-2">
            {variant.degree.map((d, i) => (
              <div key={i} className="grid gap-1 sm:grid-cols-2">
                <dt className="font-medium">
                  {areas[d.key] ? t(...areas[d.key]) : d.key}
                  {d.tag !== d.key &&
                    d.key !== "embedded" &&
                    areas[d.tag] &&
                    " · " + t(...areas[d.tag])}
                </dt>
                <dd>
                  {d.codes.map((c) => choices[c] ?? c).join(" + ")}{" "}
                  {d.state === "review" &&
                    t("Confirm with advisor", "请顾问确认")}
                </dd>
              </div>
            ))}
          </dl>
          <p>
            {t("Review flags", "需复查的规则")} {counts.review} ·{" "}
            {t("Manual conditions", "需人工判断的条件")} {counts.manual}
          </p>
          {variant.review.length > 0 && <p>{variant.review.join(" · ")}</p>}
          <details>
            <summary className="cursor-pointer font-medium">
              {t("Program checks", "专业核对清单")} ({checks.length})
            </summary>
            <ul className="mt-2 list-disc pl-5">
              {checks.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </details>
          {(variant.limited || data.omitted > 0) && (
            <p className="text-meta text-muted-foreground">
              {t(
                "The audit covers a subset of the public rules and possible allocations.",
                "本次仅核对部分公开规则和可行的学分分配。",
              )}
            </p>
          )}
        </div>
      </details>
      <details>
        <summary className="cursor-pointer py-3 font-semibold">
          {t("Assumptions and official sources", "基准假设与官方依据")}
        </summary>
        <div className="grid gap-3 pb-4">
          <p>
            {t(
              "Baseline only. The selected changes above take precedence.",
              "以下为基准课单假设，调整以当前所选版本为准。",
            )}
          </p>
          <p>{base}</p>
          {data.college === "Business" && (
            <p className="font-semibold">
              {t(
                "Fisher changes its core in Autumn 2027. This example is for Autumn 2026 entrants.",
                "Fisher 自 2027 秋季起更改核心要求。此例适用 2026 秋季入学。",
              )}
            </p>
          )}
          <p>
            {t("Catalog published", "目录发布于")}{" "}
            {data.meta.publishedAt.slice(0, 10)} ·{" "}
            {t("Course evidence checked", "课程数据核对日")}{" "}
            {data.meta.asOf.slice(0, 10)}
          </p>
          <p>
            {t(
              "Program selection uses IPEDS 2023–24 bachelor’s completions, a proxy for popularity. One CIP can cover several majors.",
              "选取专业时参考 IPEDS 2023–24 学年学士学位授予数。一个 CIP 可能涵盖多个专业，不能视为专业排名。",
            )}{" "}
            <a
              className="underline"
              href="https://nces.ed.gov/ipeds/datacenter/data/C2024_A.zip"
            >
              CIP {data.cip} · {data.awards}
            </a>
          </p>
          {data.sample && (
            <a
              href={data.sample.url}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-primary underline"
            >
              {t("Department example", "院系样例")} · {data.sample.title}
            </a>
          )}
          {sources.map((url) => {
            const u = new URL(url);
            return (
              <a
                key={url}
                href={url}
                className="[overflow-wrap:anywhere] break-words text-primary underline"
                target="_blank"
                rel="noreferrer"
              >
                {u.hostname} ·{" "}
                {decodeURIComponent(
                  u.pathname.split("/").filter(Boolean).at(-1) ?? "",
                ).replaceAll("-", " ")}
              </a>
            );
          })}
          <a
            href="https://registrar.osu.edu/buckeye-degree-planner/advisor-guide/requirement-terms-in-bdp/"
            target="_blank"
            rel="noreferrer"
            className="text-primary underline"
          >
            {t("How BDP selects versions", "BDP 如何确定适用版本")}
          </a>
        </div>
      </details>
    </div>
  );
}
