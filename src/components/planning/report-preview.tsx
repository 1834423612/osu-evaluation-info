"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { ReportPointer, type PlaybackFrame } from "./report-pointer";
import { cueAt } from "@/lib/planning/export-timeline";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import {
  type Frame,
  type ExportFormat,
  type ReportKind,
  reportNames,
} from "@/lib/planning/export-steps";

type Scene = {
  kind: ReportKind;
  frame: Frame;
  format?: ExportFormat;
  count: number;
};

// Everything in this illustration is inert. The real controls and equivalent
// spoken instructions live outside it. Never render account data here.
function GuideTarget({
  active,
  children,
  className,
}: {
  active?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-bdp-target={active || undefined}
      className={cn(
        "relative",
        className,
        active &&
          "z-10 rounded-sm ring-4 ring-sky-100 outline-2 outline-offset-2 outline-[#0372cf]",
      )}
    >
      {children}
    </span>
  );
}
function CheckOption({
  checked,
  label,
  active,
}: {
  checked: boolean;
  label: string;
  active?: boolean;
}) {
  return (
    <GuideTarget
      active={active}
      className="flex min-h-5 w-fit items-center gap-2 pr-2"
    >
      <span
        data-check
        className={cn(
          "grid size-4 shrink-0 place-items-center rounded-[3px] border",
          checked
            ? "border-[#1774b4] bg-[#ebf6ff] text-[#0969b1]"
            : "border-slate-400",
        )}
      >
        {checked && (
          <Iconify iconify="lucide:check" size={13} strokeWidth={2.6} />
        )}
      </span>
      {label}
    </GuideTarget>
  );
}
function Versions({
  kind,
  active,
  value = kind,
}: {
  kind: ReportKind;
  active: boolean;
  value?: ReportKind;
}) {
  return (
    <span className="inline-flex max-w-full text-center">
      {(["official", "planned"] as const).map((id) => (
        <GuideTarget
          key={id}
          active={active && kind === id}
          className={cn(
            "inline-block min-w-0 border px-3 py-1.5 first:rounded-l-sm last:rounded-r-sm @min-[25rem]:px-5",
            id === value
              ? "border-[#1183cd] bg-[#eaf5ff] font-semibold text-[#0367aa]"
              : "border-slate-300 text-slate-600",
          )}
        >
          {reportNames[id]}
        </GuideTarget>
      ))}
    </span>
  );
}
function PrinterGlyph() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 20 20"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.6"
      strokeLinejoin="round"
    >
      <path d="M5 7V2h10v5M5 14H2V7h16v7h-3M5 11h10v7H5Z" />
      <path d="M14 9h2" />
    </svg>
  );
}
function Toolbar({ kind, frame }: Scene) {
  const plan = kind === "student";
  return (
    <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
      <span className="font-semibold">
        {plan ? "Plan your Path" : "Track Progress"}
      </span>
      {kind !== "transfer" && (
        <span className="flex gap-2">
          {plan && (
            <GuideTarget
              active={frame === "download"}
              className="grid size-8 place-items-center rounded border border-slate-300 bg-white"
            >
              <Iconify iconify="lucide:download" size={16} />
            </GuideTarget>
          )}
          <GuideTarget
            active={frame === "print"}
            className="grid size-8 place-items-center rounded border border-slate-300 bg-white"
          >
            <PrinterGlyph />
          </GuideTarget>
        </span>
      )}
    </div>
  );
}

function Progress({ kind, frame, count }: Scene) {
  if (kind === "transfer") {
    const active = frame !== "nav" && (frame !== "transfers" || count > 0);
    return (
      <div className="mt-4">
        <div className="flex gap-4 border-b border-slate-200 text-slate-500">
          <span
            className={cn(
              "pb-1.5",
              !active &&
                "border-b-2 border-[#117eca] font-semibold text-[#086daf]",
            )}
          >
            Progress
          </span>
          <GuideTarget
            active={frame === "transfers"}
            className={cn(
              "pb-1.5",
              active &&
                "border-b-2 border-[#117eca] font-semibold text-[#086daf]",
            )}
          >
            Transfers
          </GuideTarget>
        </div>
        {active &&
          ["School A", "School B"].map((school, i) => (
            <div
              key={school}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-3"
            >
              <span className="font-semibold">{school}</span>
              <GuideTarget
                className="flex items-center gap-1 py-1 text-[#086daf]"
                active={frame === "transcript" && i === 0}
              >
                <PrinterGlyph />
                Print Transcript
              </GuideTarget>
            </div>
          ))}
      </div>
    );
  }
  const plan = kind === "student";
  return (
    <div className="mt-4">
      {plan ? (
        <div className="grid gap-3 @min-[30rem]:grid-cols-2">
          {["Autumn", "Spring"].map((s, i) => (
            <div
              key={s}
              className={cn(
                "overflow-hidden rounded border border-slate-200",
                i > 0 && "hidden @min-[30rem]:block",
              )}
            >
              <div className="border-b border-slate-200 bg-[#f2f6fb] px-3 py-2 font-semibold">
                {s}
              </div>
              {(i
                ? ["CSE 2123", "ECON 2002", "PSYCH 1100"]
                : ["ENGLISH 1110", "CSE 1223", "ECON 2001"]
              ).map((c) => (
                <div
                  key={c}
                  className="flex items-center gap-2 border-t border-slate-100 px-3 py-2"
                >
                  <span className="size-2 rounded-full bg-teal-600" />
                  {c}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="mb-4 flex gap-4 border-b border-slate-200 text-slate-500">
            <span className="border-b-2 border-[#117eca] pb-1.5 font-semibold text-[#086daf]">
              Progress
            </span>
          </div>
          <Versions
            kind={kind}
            active={frame === "scope"}
            value={
              frame === "nav" || (frame === "scope" && !count)
                ? "official"
                : kind
            }
          />
          <div className="mt-4 flex items-center gap-2 font-semibold">
            <Iconify iconify="lucide:chevron-down" size={15} />
            {kind === "official" ||
            frame === "nav" ||
            (frame === "scope" && !count)
              ? "Declared program"
              : "Planned program"}
          </div>
          <div className="mt-2 ml-2 flex flex-col gap-2 border-l border-slate-300 pl-3">
            {["Core courses", "Electives"].map((v, i) => (
              <span
                className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1.5"
                key={v}
              >
                <Iconify
                  iconify={i ? "lucide:square" : "lucide:circle-check"}
                  size={14}
                  className={i ? "text-slate-400" : "text-teal-700"}
                />
                {v}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
function BdpPage(props: Scene) {
  const nav = props.frame === "nav",
    plan = props.kind === "student";
  const selected = plan ? "Plan your Path" : "Track Progress";
  return (
    <div className="flex h-full bg-white">
      <div
        className={cn(
          "hidden w-40 shrink-0 bg-[#171e29] pt-4 text-[#f6f9ff] @min-[30rem]:block",
          nav && "block w-[49%] max-w-40",
        )}
      >
        {["Home", "Track Progress", "Plan your Path", "Explore"].map((v, i) => (
          <GuideTarget
            key={v}
            active={nav && selected === v}
            className={cn(
              "mx-2 mb-1 flex min-h-10 items-center gap-1.5 px-2",
              selected === v && "bg-[#2e435a] font-semibold",
            )}
          >
            <Iconify
              iconify={
                [
                  "lucide:school",
                  "lucide:circle-check",
                  "lucide:route",
                  "lucide:search",
                ][i]
              }
              size={15}
              className="hidden shrink-0 @min-[25rem]:block"
            />
            {v}
          </GuideTarget>
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-hidden p-4 @min-[30rem]:p-5">
        {nav && (
          <div className="space-y-4 @min-[25rem]:hidden">
            <strong className="block border-b border-slate-200 pb-3">
              {selected}
            </strong>
            <div className="w-fit border-b-2 border-[#117eca] pb-1.5 text-[#086daf]">
              {plan ? "Autumn" : "Progress"}
            </div>
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 p-2.5"
              >
                <span className="size-2 rounded-full bg-teal-600" />
                <span className="h-1.5 w-2/3 rounded-sm bg-slate-300" />
              </div>
            ))}
          </div>
        )}
        <div className={nav ? "hidden @min-[25rem]:block" : undefined}>
          <Toolbar {...props} />
          <div
            style={
              nav && props.count
                ? {
                    opacity: "var(--reveal,1)",
                    transform: "translateY(calc(6px * (1 - var(--reveal,1))))",
                  }
                : undefined
            }
          >
            <Progress {...props} />
          </div>
        </div>
      </div>
    </div>
  );
}
function BdpDialog({ kind, frame, format, count }: Scene) {
  const plan = kind === "student";
  const opening = frame === "download" || frame === "print";
  const choosing = frame === "expanded" || frame === "compact";
  const showMenu = choosing && count === 1;
  const selected = opening || (choosing && count < 2) ? "Standard" : format;
  const detailed = selected === "Expanded";
  const details = frame === "details" || frame === "compactDetails";
  const programs =
    frame === "programs" || (!plan && !detailed && frame === "create");
  const options = plan
    ? [
        "Include Student Profile",
        "Include Activities",
        "Include Notes",
        "Include Grades",
      ]
    : programs
      ? [
          kind === "official"
            ? "Declared program"
            : "Declared & intended programs",
          "General Education (GE)",
          "World Language",
          "Civic Literacy",
        ]
      : [
          "Include Grades",
          "Include Exception Details",
          ...(selected === "Standard"
            ? ["Include Graduation Clearance Details"]
            : []),
          "Show Hidden Courses",
        ];
  const reveal = {
    opacity: "var(--reveal,1)",
    transform:
      "translateY(calc(9px * (1 - var(--reveal,1)))) scale(calc(.976 + .024 * var(--reveal,1)))",
  };
  return (
    <div
      style={opening ? { opacity: "var(--reveal,1)" } : undefined}
      className={cn(
        "absolute inset-0 z-10 grid items-start justify-items-center bg-[#121b2a]/40 px-2 pt-4 pb-1",
        !plan && "@max-[24rem]:pt-2",
      )}
    >
      <div
        style={opening ? reveal : undefined}
        className={cn(
          "w-full max-w-96 rounded-md border border-slate-200 bg-white px-3 py-3 shadow-md @min-[24rem]:px-5",
          !plan && "@max-[24rem]:py-2",
        )}
      >
        <div className="mb-3 flex items-start justify-between gap-2 font-semibold">
          {plan ? "EXPORT PLAN TO PDF" : "AUDIT REPORT PRINTING OPTIONS"}
          <Iconify
            iconify="lucide:x"
            size={15}
            className="shrink-0 text-slate-500"
          />
        </div>
        {!details && !programs && (
          <>
            <div className="mb-1 text-slate-600">FORMAT</div>
            <div data-format className="relative">
              <GuideTarget
                active={frame === "format" || (choosing && !showMenu)}
                className="flex h-8 items-center justify-between rounded border border-slate-400 px-2"
              >
                {detailed ? "Expanded (beta)" : selected}
                <Iconify iconify="lucide:chevron-down" size={14} />
              </GuideTarget>
              {choosing && (
                <div
                  data-format-options
                  style={
                    showMenu
                      ? {
                          opacity: "var(--reveal,1)",
                          clipPath:
                            "inset(0 0 calc(100% * (1 - var(--reveal,1))) 0 round 4px)",
                        }
                      : undefined
                  }
                  className={cn(
                    "absolute top-full right-0 left-0 z-20 mt-1 rounded border border-slate-300 bg-white py-1 shadow-md",
                    !showMenu && "invisible",
                  )}
                >
                  {["Standard", "Compact", "Expanded"].map((v) => (
                    <GuideTarget
                      key={v}
                      active={showMenu && v === format}
                      className={cn(
                        "mx-1 block rounded-sm px-2 py-1.5",
                        v === format && "bg-[#eaf5ff] text-[#0468ae]",
                      )}
                    >
                      <span data-format-choice={v === format || undefined}>
                        {v === "Expanded" ? "Expanded (beta)" : v}
                      </span>
                    </GuideTarget>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
        {plan || programs || details ? (
          <GuideTarget
            active={frame === "privacy" || frame === "programs" || details}
            className="mt-3 grid gap-1"
          >
            <span className="text-slate-600">
              {programs ? "INCLUDE PROGRAMS" : "OPTIONS"}
            </span>
            {options.map((label, i) => (
              <CheckOption
                key={label}
                checked={
                  frame === "create" ||
                  ((frame === "privacy" || frame === "programs" || details) &&
                    i < count)
                }
                label={label}
              />
            ))}
          </GuideTarget>
        ) : detailed ? (
          <div
            style={choosing ? reveal : undefined}
            className="my-3 min-h-24 space-y-3 @min-[24rem]:min-h-28"
          >
            <p className="text-pretty text-slate-600">
              Expanded PDF Audit Report
            </p>
            <CheckOption
              label="Include all constraints"
              active={frame === "constraints"}
              checked={
                frame === "create" || (frame === "constraints" && count > 0)
              }
            />
          </div>
        ) : (
          <div className="mt-3 space-y-1.5">
            <div className="text-slate-600">VERSION</div>
            <Versions
              kind={kind}
              active={frame === "version"}
              value={frame === "version" && count ? kind : "planned"}
            />
            <div className="pt-1">
              <CheckOption checked={false} label="Include Grades" />
              <CheckOption checked={false} label="Include Exception Details" />
            </div>
          </div>
        )}
        <GuideTarget
          active={frame === "create"}
          className="mt-3 flex h-8 items-center justify-center rounded border border-slate-500 font-medium"
        >
          {plan ? "Create plan report" : "Create audit report"}
        </GuideTarget>
      </div>
    </div>
  );
}
function PdfPreview({ kind, format, frame }: Scene) {
  return (
    <div className="grid h-full place-items-center bg-[#dce5ee] p-4">
      <div className="relative min-h-56 w-full max-w-60 border border-slate-300 bg-white p-5 shadow-md">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Iconify
            iconify="lucide:file-text"
            size={24}
            className="text-primary"
          />
          <span className="font-semibold text-primary">PDF</span>
        </div>
        <div className="mb-3 font-semibold text-slate-800">
          {reportNames[kind]}
          {format && " · " + format}
        </div>
        {["#364b5e", "#7c93a9", "#7c93a9", "#b1c3d2"].map((color, i) => (
          <div
            key={i}
            className="mb-2 h-1.5 rounded-sm"
            style={{ background: color, width: [65, 100, 86, 67][i] + "%" }}
          />
        ))}
        <GuideTarget
          active={frame === "save"}
          className="mt-4 flex items-center justify-center gap-1 rounded border border-slate-400 py-1.5 font-semibold"
        >
          <Iconify iconify="lucide:download" size={15} />
          Save as PDF
        </GuideTarget>
      </div>
    </div>
  );
}
export function ReportPreview({
  kind,
  format,
  chapter,
  position,
  still,
}: Pick<Scene, "kind" | "format"> & PlaybackFrame) {
  const reduced = useReducedMotion();
  const frame = chapter.frame;
  const manual = still || !!reduced;
  // Render controls only at actual clicks. Cursor movement and the scrubber
  // are frame-driven without re-rendering the planner on every tick.
  const snapshot = () =>
    manual
      ? ["privacy", "details", "compactDetails", "programs"].includes(frame)
        ? chapter.taps.length
        : [
              "scope",
              "version",
              "expanded",
              "compact",
              "constraints",
              "transfers",
            ].includes(frame)
          ? 1
          : 0
      : cueAt(chapter, position.get() - chapter.start).count;
  const count = useSyncExternalStore(
    (notify) => position.on("change", notify),
    snapshot,
    snapshot,
  );
  const props = { kind, frame, format, count };
  const dialog = ["print", "download"].includes(frame)
    ? count > 0
    : !["nav", "scope", "save", "transfers", "transcript"].includes(frame);
  const generating =
    (frame === "create" || frame === "transcript") && count > 0;
  return (
    <div
      aria-hidden="true"
      data-demo-scene={frame}
      data-contact-count={count}
      className={cn(
        "@container relative h-80 overflow-hidden rounded-md border border-slate-300 bg-white text-meta leading-[1.3] text-[#253141] select-none @min-[24rem]:h-76",
        (kind === "official" || kind === "planned") && "@max-[24rem]:h-74",
      )}
    >
      <BdpPage {...props} />
      {dialog && <BdpDialog {...props} />}
      {(generating || frame === "save") && (
        <div
          className="absolute inset-0 z-20"
          style={
            generating
              ? {
                  opacity: "var(--reveal,1)",
                  transform: "translateY(calc(10px * (1 - var(--reveal,1))))",
                }
              : undefined
          }
        >
          <PdfPreview {...props} />
        </div>
      )}
      {!reduced && <ReportPointer {...{ chapter, position, still, count }} />}
    </div>
  );
}
