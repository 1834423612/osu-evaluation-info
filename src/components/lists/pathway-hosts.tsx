import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { periodLabel } from "@/lib/planning/degree-policy";
import { semesterLabel } from "@/lib/planning/workspace";
import {
  transferGuide,
  transferOptions,
  type TransferEvidence,
} from "@/lib/lists/pathway-transfer";
import type { Pathway, Variant } from "@/lib/lists/pathway-schedule";
import { EvidenceLink, PathwayPanel } from "./pathway-panel";

type Props = { data: Pathway; variant: Variant; locale: Locale };
type HostSection = ReturnType<typeof transferOptions>[number];

export function HostGuide({
  code,
  locale,
  transfers,
}: {
  code: string;
  locale: Locale;
  transfers: TransferEvidence;
}) {
  const guide = transferGuide(transfers, code);
  if (!guide.length) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <div className="min-w-0 text-control wrap-anywhere">
      <h3 className="text-card-title font-semibold">
        {t("Find host courses", "查询外校对应课")} · {guide[0].target}
      </h3>
      <p className="mt-1 text-slate-600">
        {t(
          "Use these numbers to search. Ask your college to verify the exact OSU number, delivery, proctoring and transfer approval.",
          "以下课号仅供查询。请本学院确认 OSU 精确课号、授课方式、监考要求和抵免批复。",
        )}
      </p>
      {guide.some((h) => h.course.includes("+")) && (
        <p className="mt-2 font-medium text-orange-800">
          {t(
            "A plus sign means both courses are required.",
            "加号表示两门都要修。",
          )}
        </p>
      )}
      <ul className="my-3 divide-y divide-slate-200 border-y border-slate-200">
        {guide.map((h) => (
          <li key={h.school}>
            <a
              href={h.url}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-12 flex-wrap items-center gap-x-2 py-2 font-medium text-blue-800 underline-offset-4 hover:underline focus-visible:underline"
            >
              <span className="mr-auto font-semibold text-foreground">
                {h.school}
              </span>
              <span className="inline-flex items-center gap-2">
                {h.course}
                <Iconify
                  iconify="lucide:arrow-up-right"
                  size={16}
                  className="shrink-0"
                />
              </span>
            </a>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-x-5">
        <EvidenceLink href={transfers.sources.equivalencies}>
          {t("Fisher guide", "Fisher 对照表")}
        </EvidenceLink>
        {code.startsWith("MATH ") && (
          <EvidenceLink href={transfers.sources.math}>
            {t("Request a math pre-evaluation", "数学系预评估流程")}
          </EvidenceLink>
        )}
        {code === "ENGLISH 1110.01" && (
          <EvidenceLink href={transfers.sources.writing}>
            {t(
              "Check placement and first-year writing support",
              "核对写作分级和大一写作辅导",
            )}
          </EvidenceLink>
        )}
      </div>
    </div>
  );
}

export function TransferChoices({
  data,
  variant,
  locale,
  onlineOnly,
}: Props & { onlineOnly: boolean }) {
  const [online, setOnline] = useState(onlineOnly);
  if (!variant.transfer) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { target, fallback, successors } = variant.transfer;
  const term = variant.transfer.term;
  const choices = transferOptions(data.transfers, target, term);
  const filtered = online
    ? choices.filter((c) => c.sameTerm && c.mode === "online")
    : choices;
  const label = (key: string) => semesterLabel(periodLabel(key), locale);
  return (
    <section
      id="transfer"
      className="min-w-0 scroll-mt-[calc(var(--app-header-height)+var(--comparison-height)-5rem)] rounded-xl border border-slate-200 bg-white px-4 py-4 text-control wrap-anywhere text-foreground sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex flex-wrap items-baseline gap-x-2 text-card-title font-semibold sm:text-section-title">
            {t("Study elsewhere", "校外修读")}{" "}
            <span className="text-emerald-800">{target}</span>
          </h2>
          <p className="mt-1 text-meta text-slate-600">
            {label(term)} ·{" "}
            {t("Online first · verify seats", "纯线上优先 · 余位请查校方课表")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          aria-pressed={online}
          aria-controls="transfer-sections"
          onClick={() => setOnline((value) => !value)}
          className="h-auto min-h-11 max-w-full border-emerald-200 bg-white whitespace-normal text-emerald-900 hover:bg-emerald-50 aria-pressed:border-emerald-800 aria-pressed:bg-emerald-800 aria-pressed:text-white max-sm:h-auto"
        >
          <Iconify iconify={online ? "lucide:check" : "lucide:monitor"} />
          {t("This term, fully online only", "仅看当期纯线上")}
        </Button>
      </div>
      <div id="transfer-sections" className="mt-3 border-t border-slate-200">
        <p role="status" className="sr-only">
          {filtered.length} {t("sections shown", "条班次记录")}
        </p>
        {filtered.length ? (
          <ul className="divide-y divide-slate-200">
            {filtered.map((c) => (
              <SectionRow
                key={c.school + c.course}
                section={c}
                locale={locale}
              />
            ))}
          </ul>
        ) : (
          <p role="status" className="py-5 text-slate-600">
            {t(
              "No fully online section verified for this term. Turn off the filter to see other records.",
              "尚无当期纯线上班次证据。取消筛选可看其他记录。",
            )}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-lg bg-orange-50 px-3 py-2.5 text-orange-950">
        <div className="min-w-0 flex-1 basis-72">
          <p className="flex items-start gap-2 font-semibold max-sm:text-meta">
            <Iconify
              iconify="lucide:circle-alert"
              size={17}
              className="mt-0.5 shrink-0 text-orange-800"
            />
            <span>
              {t("Keep the OSU fallback until approval", "批复前保留原校备选")}
              <span className="block sm:inline">
                <span className="hidden sm:inline"> · </span>
                {label(fallback)} · {target}
              </span>
            </span>
          </p>
          {successors.length > 0 && (
            <p className="mt-1 pl-[25px] text-meta">
              {t("Recheck follow-on courses", "需复核的后续课程")} ·{" "}
              {successors.join(" · ")}
            </p>
          )}
        </div>
        <PathwayPanel
          title={t("Transfer credit", "转学分")}
          description={target + " · " + label(term)}
          initial="steps"
          panels={[
            {
              id: "steps",
              label: t("Approval steps", "审批流程"),
              body: <TransferSteps data={data} locale={locale} />,
            },
            {
              id: "schools",
              label: t("Find courses", "外校查询"),
              body: (
                <HostGuide
                  transfers={data.transfers}
                  code={target}
                  locale={locale}
                />
              ),
            },
          ]}
        >
          <Button
            type="button"
            variant="ghost"
            className="h-auto min-h-11 max-w-full whitespace-normal text-orange-900 hover:bg-orange-100 hover:text-orange-950 max-sm:h-auto"
          >
            {t("Approval & schools", "审批流程与外校查询")}
            <Iconify iconify="lucide:chevron-right" />
          </Button>
        </PathwayPanel>
      </div>
    </section>
  );
}

function SectionRow({
  section: c,
  locale,
}: {
  section: HostSection;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const delivery =
    c.mode === "online"
      ? t("Fully online", "纯线上")
      : c.mode === "campus"
        ? t("Campus visit required", "需要到校")
        : c.mode === "draft"
          ? t("Draft · asynchronous", "草案 · 异步网课")
          : t("Asynchronous", "异步网课");
  const caution =
    c.school === "Tri-C"
      ? t("May require in-person proctoring", "可能需线下监考")
      : c.school === "CSU"
        ? t("Check online proctoring and fees", "核对线上监考与附加费")
        : c.school === "Lakeland"
          ? t("Preview schedule · no campus exams", "课表预览 · 无需到校考试")
          : t("Check the exact section", "请核对具体班次");
  return (
    <li className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-start gap-x-2 gap-y-1 pt-1 pb-3 text-meta text-slate-600 md:grid-cols-[1.2fr_1fr_1fr] md:gap-x-5 md:gap-y-0 md:py-3">
      <a
        href={c.url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 w-fit items-center gap-1.5 font-semibold text-blue-800 underline-offset-4 hover:underline focus-visible:underline min-[400px]:text-control"
      >
        {c.school} · {c.course}
        <Iconify
          iconify="lucide:arrow-up-right"
          size={16}
          className="hidden shrink-0 min-[400px]:block"
        />
      </a>
      <p className="col-span-2 row-start-2 md:col-span-1 md:col-start-1">
        {c.name}
      </p>
      <div className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums md:col-span-1 md:col-start-2 md:row-span-2 md:row-start-1 md:block">
        <p className="font-medium text-foreground md:flex md:min-h-11 md:items-center">
          <span className={c.sameTerm ? "sr-only md:not-sr-only" : undefined}>
            {semesterLabel(periodLabel(c.observed), locale)}
            {c.section && " · "}
          </span>
          {c.section && "#" + c.section}
        </p>
        {(c.dates || !c.sameTerm) && (
          <p className="flex flex-wrap gap-x-2 md:mr-2 md:inline-flex">
            {c.dates}
            {!c.sameTerm && (
              <span className="font-medium text-orange-800">
                {t("Other term only", "仅供跨学期参考")}
              </span>
            )}
          </p>
        )}
        {c.hostHours && (
          <span className="md:mt-0.5 md:inline-block">
            {c.hostHours} {t("host credits", "外校学分")}
          </span>
        )}
        {c.note && (
          <p className="basis-full md:mt-0.5">
            {t("Check", "需核实")} · {t(c.note, c.noteZh ?? c.note)}
          </p>
        )}
      </div>
      <a
        href={c.policy}
        target="_blank"
        rel="noreferrer"
        className={cn(
          "col-start-2 row-start-1 inline-flex min-h-11 w-fit items-center gap-1.5 font-semibold underline-offset-4 hover:underline focus-visible:underline max-md:justify-self-end max-md:text-right md:col-start-3",
          c.mode === "online" ? "text-emerald-800" : "text-orange-800",
        )}
      >
        <Iconify
          iconify={
            c.mode === "online"
              ? "lucide:monitor"
              : c.mode === "campus"
                ? "lucide:map-pin"
                : "lucide:clock3"
          }
          size={16}
          className="hidden shrink-0 min-[480px]:block"
        />
        {delivery}
        <Iconify
          iconify="lucide:arrow-up-right"
          size={14}
          className="hidden shrink-0 min-[380px]:block"
        />
      </a>
      <p className="col-span-2 md:col-span-1 md:col-start-3 md:row-start-2">
        {caution}
      </p>
    </li>
  );
}

function TransferSteps({ data, locale }: Pick<Props, "data" | "locale">) {
  const transferSources = data.transfers.sources;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const fisher = data.college === "Business";
  const steps = [
    [
      t("Check the match", "核对课程"),
      t(
        "Use Transferology to check the exact campus and course. Verify guest eligibility, exams and dates with the host.",
        "先用 Transferology 核对校区和课程。再向外校确认访学生资格、考试方式和日期。",
      ),
    ],
    [
      t("Get college approval", "申请学院审批"),
      t(
        "Confirm prerequisites, minimum grades and residency with your advisor.",
        "请顾问确认先修、最低成绩和驻校学分要求。",
      ),
    ],
    [
      t("Before the next course", "注册后续课程前"),
      fisher
        ? t(
            "Finish the external prerequisite and submit proof of the final grade before enrolling or joining a waitlist.",
            "校外先修课必须修完并提交最终成绩证明，才能注册或候补后续课程。",
          )
        : t(
            "Ask your college whether the Fisher mappings apply.",
            "对照关系来自 Fisher，请由本学院确认适用性。",
          ),
    ],
    [
      t("Check your degree plan", "核对学位进度"),
      t(
        "Send a final transcript to OSU and verify the BDP result. All matches and later placements assume transfer approval.",
        "向 OSU 提交正式成绩单，再核对 BDP。所有匹配和后续课程安排均以转学分获批为前提。",
      ),
    ],
  ];
  return (
    <>
      <ol className="grid gap-5">
        {steps.map(([label, body], i) => (
          <li key={label} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-50 text-meta font-semibold text-blue-800"
            >
              {i + 1}
            </span>
            <div>
              <h3 className="font-semibold">{label}</h3>
              <p className="mt-1 text-slate-600">{body}</p>
              {i === 0 && (
                <EvidenceLink href={transferSources.search}>
                  Transferology
                </EvidenceLink>
              )}
              {i === 1 && fisher && (
                <p className="mt-2 rounded-lg bg-orange-50 p-3 text-orange-950">
                  {t(
                    "Fisher requires 30 OSU credits across business, accounting and economics. At most 3 approved transfer credits count toward specialization.",
                    "Fisher 要求商科、会计和经济合计至少 30 学分在 OSU 修读。方向课最多抵 3 个获批学分。",
                  )}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-x-5 border-t border-slate-200">
        <EvidenceLink href={transferSources.equivalencies}>
          {t("Fisher transfer guide", "Fisher 课程对照表")}
        </EvidenceLink>
        <EvidenceLink href={transferSources.process}>
          {t("Registrar’s transfer process", "注册处转学分流程")}
        </EvidenceLink>
      </div>
    </>
  );
}
