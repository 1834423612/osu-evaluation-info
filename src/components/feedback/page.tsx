"use client";
import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { PageHeader } from "@/components/ui/page-header";
import { SquareDashed } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { FeedbackEditor } from "./editor";
import { FeedbackFlight } from "./flight";

export function FeedbackPage() {
  const zh = usePreferences().locale === "zh";
  const [version, setVersion] = useState(0);
  return (
    <>
      <AppHeader />
      <AppShell className="flex max-w-[1216px] flex-col justify-center max-md:px-0 max-md:pt-0 lg:py-12">
        <div className="grid min-w-0 bg-white text-[#132442] md:grid-cols-[38%_minmax(0,1fr)] md:shadow-[0_10px_32px_-12px_rgb(19_36_66/0.16),0_0_0_1px_rgb(19_36_66/0.08)]">
          <div className="relative isolate flex min-w-0 flex-col justify-between overflow-hidden bg-[#10274d] bg-[linear-gradient(132deg,#0a1b3e,#153d74_73%,#113364)] px-5 py-6 text-white md:px-7 md:py-10 lg:px-10 lg:py-12">
            <PageHeader
              className="m-0 max-md:w-[61%] sm:m-0 [&_p]:mt-2 [&_p]:text-[#c4daf6]"
              title={zh ? "网站反馈" : "Site feedback"}
              description={
                zh
                  ? "无需登录，欢迎来信。"
                  : "Share ideas and issues without signing in."
              }
            />
            <FeedbackFlight className="pointer-events-none absolute top-1/2 -right-3 -z-10 w-[44%] -translate-y-1/2 md:relative md:top-auto md:right-auto md:-mx-7 md:w-[calc(100%+3.5rem)] md:max-w-none md:translate-y-0 lg:-mx-10 lg:w-[calc(100%+5rem)]" />
            <div className="hidden border-t border-blue-200/25 pt-6 md:block">
              <h2 className="mb-2 flex items-center gap-2 text-card-title font-semibold">
                <SquareDashed size={18} className="text-[#69f4e4]" />
                {zh ? "直接标注问题位置" : "Point to the problem"}
              </h2>
              <p className="text-control text-pretty text-[#c4daf6]">
                {zh
                  ? "在原页面打开蓝色反馈浮球，选择“标注元素”，再点选需要反馈的位置。按住浮球可以拖动。"
                  : "Open the blue feedback bubble on the affected page. Choose “Mark an element” and tap the area. Drag the bubble to move it."}
              </p>
            </div>
          </div>
          <section
            className="rr-block min-w-0 px-5 py-6 sm:px-8 sm:py-8 lg:px-12 lg:py-11"
            data-telemetry-private
          >
            <FeedbackEditor
              key={version}
              initial={{ route: "/feedback" }}
              inline
              close={() => setVersion((v) => v + 1)}
            />
            <p className="mt-5 flex items-start gap-2 border-t border-slate-200 pt-4 text-meta text-slate-600 md:hidden">
              <SquareDashed className="shrink-0 text-blue-600" size={17} />
              {zh
                ? "在原页面点开蓝色反馈浮球，选择“标注元素”即可标注多处。长按可拖动浮球。"
                : "Use the blue feedback bubble on the affected page to mark one or more elements. Drag it to reposition."}
            </p>
          </section>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}
