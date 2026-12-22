import { areas } from "@/components/planning/degree-checklist";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import {
  selectionKey,
  surveyPair,
  type Pathway,
  type Variant,
} from "@/lib/lists/pathway-schedule";
import { EvidenceLink, PathwayPanel } from "./pathway-panel";

type Props = {
  data: Pathway;
  variant: Variant;
  locale: Locale;
  choices: Record<string, string>;
};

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

export function Requirements(props: Props) {
  const { data, variant, locale, choices } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { gaps, counts } = variant;
  const panel = {
    title: t("Degree requirements", "学位要求"),
    description: [
      t(data.title, data.titleZh),
      "BDP " + data.versionLabel,
      t(variant.title, variant.titleZh),
    ].join(" · "),
    panels: [
      {
        id: "degree",
        label: t("GE", "通识"),
        body: <DegreeMatches {...props} />,
      },
      {
        id: "program",
        label: t("Major", "专业"),
        body: <ProgramChecks {...props} />,
      },
      {
        id: "baseline",
        label: t("Baseline", "假设"),
        body: <Baseline data={data} locale={locale} />,
      },
      {
        id: "sources",
        label: t("Sources", "来源"),
        body: <Sources data={data} locale={locale} />,
      },
    ],
  };

  return (
    <section
      aria-label={panel.title}
      className="grid min-w-0 grid-cols-2 items-center gap-1 rounded-xl border border-slate-200 bg-white p-2 text-control text-foreground lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:gap-3 lg:px-4"
    >
      <div className="col-span-2 flex min-w-0 items-center gap-3 px-2 py-1.5 lg:col-span-1 lg:px-0">
        <Iconify
          iconify="lucide:list-tree"
          size={23}
          className="shrink-0 text-blue-700"
        />
        <div>
          <h2 className="text-card-title font-semibold">
            BDP {data.versionLabel}
          </h2>
          <p className="text-meta text-slate-600">
            {data.authorPlan
              ? t("Author notes · verify in BDP", "作者标注 · 请到 BDP 核对")
              : data.college === "Business"
                ? t(
                    "Fisher · Earlier core shown",
                    "Fisher · 展示调整前的核心课",
                  )
                : data.state !== "tree_observed"
                  ? t(
                      "Conditional tree · confirm your track",
                      "条件专业树 · 请核对适用方向",
                    )
                  : t(
                      "Example only · advisor review required",
                      "样例匹配 · 须由顾问确认",
                    )}
            {Object.keys(choices).length > 0 &&
              t(" · Recheck swaps", " · 换课后须复核")}
          </p>
        </div>
      </div>
      <PathwayPanel {...panel} initial="degree">
        <Button
          type="button"
          variant="ghost"
          className="h-auto min-h-12 min-w-0 justify-between bg-emerald-50 px-3 py-2 text-left whitespace-normal text-emerald-900 hover:bg-emerald-100 hover:text-emerald-950 max-sm:h-auto"
        >
          <span>
            {t("GE & degree", "通识与学位")}
            <span className="block text-meta font-normal">
              {variant.degree.length} {t("areas", "项要求")}
            </span>
          </span>
          <Iconify iconify="lucide:chevron-right" />
        </Button>
      </PathwayPanel>
      <PathwayPanel {...panel} initial="program">
        <Button
          type="button"
          variant="ghost"
          className="h-auto min-h-12 min-w-0 justify-between bg-orange-50 px-3 py-2 text-left whitespace-normal text-orange-900 hover:bg-orange-100 hover:text-orange-950 max-sm:h-auto"
        >
          <span>
            {t("Major checks", "专业核对")}
            <span className="block text-meta font-normal">
              {gaps.length
                ? gaps.length + " " + t("unresolved", "项未匹配")
                : counts.review
                  ? counts.review + " " + t("flagged", "项待复查")
                  : counts.manual + " " + t("manual", "项人工判断")}
            </span>
          </span>
          <Iconify iconify="lucide:chevron-right" />
        </Button>
      </PathwayPanel>
      <PathwayPanel {...panel} initial="sources">
        <Button
          type="button"
          variant="ghost"
          className="col-span-2 h-auto min-h-11 min-w-0 whitespace-normal text-blue-800 hover:bg-blue-50 hover:text-blue-900 max-sm:h-auto lg:col-span-1"
        >
          <Iconify iconify="lucide:book-open" />
          {data.authorPlan
            ? t("Notes & sources", "说明与来源")
            : t("Baseline & sources", "排课假设与官方来源")}
          <Iconify iconify="lucide:chevron-right" />
        </Button>
      </PathwayPanel>
    </section>
  );
}

function DegreeMatches({ data, variant, locale, choices }: Props) {
  const pair = surveyPair(data, variant);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const planningOnly = (code: string) =>
    data.substitutions?.results[code]?.options.some(
      (o) => o.planningOnly && selectionKey(o.codes) === choices[code],
    );
  return (
    <>
      <p className="text-slate-600">
        {t(
          "These are possible matches. Ask your advisor to confirm grades, approvals and double counting. Recheck after any swap.",
          "以下为候选匹配。请顾问核实成绩、审批和重复计入规则。换课后须重新审核。",
        )}
      </p>
      <dl className="mt-3 divide-y divide-slate-200">
        {variant.degree.map((d) => (
          <div
            key={d.key}
            className="grid items-baseline gap-1 py-3 min-[480px]:grid-cols-2 min-[480px]:gap-5"
          >
            <dt className="text-slate-600">
              {areas[d.key] ? t(...areas[d.key]) : d.key}
              {d.tag !== d.key &&
                d.key !== "embedded" &&
                areas[d.tag] &&
                " · " + t(...areas[d.tag])}
            </dt>
            <dd className="font-semibold">
              {d.codes
                .filter((c) => c !== pair[1] || !choices[pair[0]])
                .map((c) => (planningOnly(c) ? c : (choices[c] ?? c)))
                .join(" + ")}
              {d.codes.some(planningOnly) && (
                <span className="block text-meta font-medium text-orange-800">
                  {t(
                    "Original requirement shown. Your custom bundle is for planning only.",
                    "此处保留原要求，自选组合仅用于规划。",
                  )}
                </span>
              )}
              {d.state === "review" && (
                <span className="block text-meta font-medium text-orange-800">
                  {t("Confirm with advisor", "请顾问确认")}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function ProgramChecks({ data, variant, locale }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { gaps, review, counts, checks } = variant;
  return (
    <div className="grid gap-5">
      {(data.state !== "tree_observed" || gaps.length > 0) && (
        <div
          role="note"
          className="grid gap-2 rounded-lg bg-orange-50 p-3 text-orange-950"
        >
          {data.authorPlan ? (
            <p>
              {t(
                "Author suggestions. Check your official audit.",
                "作者提供的建议，请按个人学位审核确认。",
              )}
            </p>
          ) : (
            data.state !== "tree_observed" && (
              <p>
                {t(
                  "This tree has conditions or projections. Confirm your track and requirements in BDP.",
                  "该专业树有条件分支或推算规则。请到 BDP 核对方向和适用要求。",
                )}
              </p>
            )
          )}
          {gaps.length > 0 && (
            <>
              <h3 className="font-semibold">
                {t("Unresolved by the planner", "规划器未能判定")} ·{" "}
                {gaps.length}
              </h3>
              {checksByProgram[data.code] && (
                <p>{t(...checksByProgram[data.code])}</p>
              )}
              <ul className="grid list-disc gap-1 pl-5 text-meta">
                {gaps.map((g, index) => (
                  <li key={index}>{g}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <div>
        <h3 className="flex flex-wrap items-center gap-2 text-meta font-semibold tabular-nums">
          <span className="rounded-md bg-orange-50 px-2 py-1 text-orange-900">
            {t("Review flags", "需复查的规则")} {counts.review}
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-1 text-slate-800">
            {t("Manual checks", "人工判断条件")} {counts.manual}
          </span>
        </h3>
        {review.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-x-3">
            {review.map((code) => (
              <span key={code}>{code}</span>
            ))}
          </p>
        )}
        {(variant.limited || data.omitted > 0) && (
          <p className="mt-1 text-meta text-slate-600">
            {t(
              "Only some public rules and possible credit allocations were checked.",
              "仅核对了部分公开规则和可行的学分分配。",
            )}
          </p>
        )}
      </div>
      <div>
        <h3 className="font-semibold">
          {t("Program checks", "专业核对清单")} · {checks.length}
        </h3>
        <ul className="mt-1 divide-y divide-slate-200">
          {checks.map((c) => (
            <li key={c} className="py-2.5">
              {c}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Baseline({ data, locale }: Pick<Props, "data" | "locale">) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const facts = t(data.assumptions, data.assumptionsZh).split(
    /(?<=。)|(?<=\.)\s+/u,
  );
  return (
    <>
      <p className="text-slate-600">
        {t(
          "These assumptions apply to the baseline. Your chosen version and swaps take priority.",
          "以下假设适用于基准课单。实际安排以所选版本和换课结果为准。",
        )}
      </p>
      {data.college === "Business" && (
        <p className="mt-3 rounded-lg bg-orange-50 p-3 text-orange-950">
          {t(
            "This reference predates the Autumn 2027 curriculum. Check your BSBA start term.",
            "此处参考 2027 秋调整前的要求，请按进入 BSBA 的学期核对。",
          )}
        </p>
      )}
      <ul className="mt-3 divide-y divide-slate-200">
        {facts.map((fact) => (
          <li key={fact} className="py-3">
            {fact}
          </li>
        ))}
      </ul>
    </>
  );
}

function Sources({ data, locale }: Pick<Props, "data" | "locale">) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const details = [
    [
      t("Public program tree", "公开专业树"),
      data.id +
        " · " +
        t("Version", "版本") +
        " " +
        data.version +
        " · " +
        data.nodes +
        " " +
        t("nodes", "节点"),
    ],
    [t("Catalog edition", "课程目录版本"), data.meta.edition],
    [t("Published", "目录发布于"), data.meta.publishedAt.slice(0, 10)],
    [t("Course data checked", "课程数据核对日"), data.meta.asOf.slice(0, 10)],
  ];
  return (
    <>
      <dl className="grid gap-2 pb-4 text-meta tabular-nums">
        {(data.authorPlan && !data.id ? details.slice(1) : details).map(
          ([label, value]) => (
            <div className="flex flex-wrap justify-between gap-x-3" key={label}>
              <dt className="text-slate-600">{label}</dt>
              <dd>{value}</dd>
            </div>
          ),
        )}
      </dl>
      <ul className="divide-y divide-slate-200 border-y border-slate-200">
        {data.sample && (
          <li>
            <EvidenceLink href={data.sample.url}>
              {t("Department example", "院系样例")} · {data.sample.title}
            </EvidenceLink>
          </li>
        )}
        {data.sources
          .filter((url) => url !== data.sample?.url)
          .map((url) => {
            const u = new URL(url);
            const name = data.authorPlan
              ? t("Author link", "作者链接")
              : u.hostname === "degreeplanner.osu.edu"
                ? t("BDP program tree", "BDP 专业树")
                : decodeURIComponent(
                    u.pathname.split("/").filter(Boolean).at(-1) ?? "",
                  )
                    .replace(/[-_]/g, " ")
                    .replace(/^\w/, (letter) => letter.toUpperCase());
            return (
              <li key={url}>
                <EvidenceLink href={url}>
                  {name}
                  <span className="block text-meta font-normal text-slate-600">
                    {u.hostname}
                  </span>
                </EvidenceLink>
              </li>
            );
          })}
        <li>
          <EvidenceLink href="https://registrar.osu.edu/buckeye-degree-planner/advisor-guide/requirement-terms-in-bdp/">
            {t("How BDP selects versions", "BDP 如何确定适用版本")}
          </EvidenceLink>
        </li>
      </ul>
      {!data.authorPlan && (
        <>
          <h3 className="mt-5 font-semibold">
            {t("How majors were selected", "专业选取依据")}
          </h3>
          <p className="mt-1 text-slate-600">
            {t(
              "We used IPEDS 2023–24 bachelor’s degree counts to estimate popularity. One CIP can cover several majors.",
              "选取专业时参考 IPEDS 2023–24 学年学士学位授予数。一个 CIP 可能涵盖多个专业，不能视为专业排名。",
            )}
          </p>
          <EvidenceLink href="https://nces.ed.gov/ipeds/datacenter/data/C2024_A.zip">
            CIP {data.cip} · {data.awards} {t("degrees", "个学位")} (ZIP)
          </EvidenceLink>
        </>
      )}
    </>
  );
}
