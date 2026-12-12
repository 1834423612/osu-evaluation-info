import type { ReactNode } from "react";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { PageHeader } from "@/components/ui/page-header";
import { FeedbackButton } from "@/components/feedback/feedback";

type Scene = "error" | "not-found";

function CampusMap({ scene }: { scene: Scene }) {
  return (
    <div
      aria-hidden
      className="relative mx-auto aspect-[360/252] w-full max-w-[260px] sm:max-w-[330px]"
    >
      <svg className="size-full" viewBox="0 0 360 252" fill="none">
        <g transform="rotate(-7 180 126)">
          <path
            d="M34 46 130 23l93 25 100-17v183l-100 17-93-25-96 23Z"
            fill="#322a34"
            opacity=".09"
          />
          <path
            d="M32 36 128 13l93 25 100-17v183l-100 17-93-25-96 23Z"
            fill="#fffefa"
            stroke="#c8b9ab"
            strokeWidth="1.4"
          />
          <path d="m128 13 93 25v183l-93-25Z" fill="#f1e9da" />
          <g stroke="#d3c6b8" strokeDasharray="3 4">
            <path d="M128 13v183M221 38v183" />
          </g>
          <g stroke="#c9d9cf" strokeWidth="5">
            <path d="m42 86 86-20 93 25 90-16M42 152l86-20 93 25 90-16M277 35v167" />
            <path d="M88 34v163M161 32v164" />
          </g>
          <path
            d="M48 40 78 33V66L48 73ZM98 29l22-5v30l-22 5ZM237 45l29-5v27l-29 5ZM289 91l21-4v42l-21 4ZM235 165l30-6v31l-30 6Z"
            fill="#a7c9bc"
          />
          <g fill="#dfaf5d">
            <path d="m48 99 29-7v24l-12 3v16l-17 4ZM177 47l28 8v19l-28-8ZM289 154l21-4v44l-21 4Z" />
          </g>
          <path
            d="M92 170c-6-33 21-55 51-53s64 30 88 11c16-14 2-37 17-57"
            stroke="#af153b"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="4 8"
          />
          <path
            d="M249 76c-5-7-22-22-22-36a22 22 0 0 1 44 0c0 14-17 29-22 36Z"
            fill="#b30f36"
            stroke="#fffefa"
            strokeWidth="3"
          />
          {scene === "not-found" ? (
            <path
              d="M242 36a7 7 0 1 1 11 6l-4 3v2m0 7v.2"
              stroke="#fffefa"
              strokeWidth="4"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M249 29v15m0 8v.2"
              stroke="#fffefa"
              strokeWidth="4"
              strokeLinecap="round"
            />
          )}
        </g>
      </svg>
      <span
        aria-hidden
        className="absolute bottom-0 left-2 h-[2px] w-[38%] rounded-full bg-[#d5c6b5]"
      />
      <SceneMascot
        scene={scene}
        size={146}
        className="absolute bottom-0 left-1 max-h-[58%] max-w-[41%] drop-shadow-[0_5px_3px_rgb(42_18_26/0.1)]"
      />
    </div>
  );
}

export function PageStatus({
  scene,
  title,
  description,
  children,
}: {
  scene: Scene;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="empty-results mx-auto grid w-full max-w-4xl items-center gap-7 py-6 sm:py-12 md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] md:gap-12">
      <CampusMap scene={scene} />
      <div className="mx-auto max-w-md min-w-0 text-center md:mx-0 md:text-left">
        {scene === "not-found" && (
          <p className="mb-2 font-mono text-card-title font-bold text-primary">
            404
          </p>
        )}
        <PageHeader
          title={title}
          description={description}
          className="justify-center md:justify-start [&_p]:mt-2 [&_p]:text-balance"
        />
        <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start [&_button]:min-h-11 [&_button[data-variant=outline]]:bg-transparent [&_button[data-variant=outline]]:text-foreground">
          {children}
          <FeedbackButton />
        </div>
      </div>
    </section>
  );
}
