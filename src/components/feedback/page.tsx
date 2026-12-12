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
      <AppShell className="flex max-w-[1216px] flex-col justify-center max-md:p-0 lg:py-10">
        <div className="grid min-w-0 bg-card text-[#132442] md:grid-cols-[38%_minmax(0,1fr)] md:shadow-[0_8px_30px_-10px_rgb(19_36_66/0.16)]">
          <div className="relative isolate flex min-w-0 flex-col justify-between overflow-hidden bg-[#10274d] bg-[linear-gradient(132deg,#0a1b3e,#153d74_73%,#113364)] px-5 py-6 text-white sm:px-8 sm:py-8 lg:px-10 lg:py-10">
            <PageHeader
              className="m-0 max-md:w-[61%] sm:m-0 [&_p]:mt-1.5 [&_p]:text-pretty [&_p]:text-[#c4daf6]"
              title={zh ? "网站反馈" : "Site feedback"}
              description={
                zh
                  ? "无需登录，欢迎来信。"
                  : "Share ideas and issues without signing in."
              }
            />
            <FeedbackFlight className="pointer-events-none absolute top-1/2 right-1 -z-10 w-[43%] max-w-52 -translate-y-1/2 max-md:max-h-[calc(100%-8px)] sm:right-5 md:relative md:top-auto md:right-auto md:-mx-8 md:w-[calc(100%+4rem)] md:max-w-none md:translate-y-0 lg:-mx-10 lg:w-[calc(100%+5rem)]" />
            <div className="hidden border-t border-blue-200/25 pt-5 md:block">
              <h2 className="mb-2 flex items-center gap-2 text-card-title font-semibold">
                <SquareDashed size={18} className="text-[#69f4e4]" />
                {zh ? "直接标注问题位置" : "Point to the problem"}
              </h2>
              <p className="text-control text-pretty text-[#c4daf6]">
                {zh ? (
                  "在原页面打开蓝色反馈浮球，选择“标注元素”，再点选需要反馈的位置。按住浮球可以拖动。"
                ) : (
                  <>
                    Open the blue feedback bubble on the affected page. Choose{" "}
                    <strong className="font-medium text-white">
                      Mark an element
                    </strong>{" "}
                    and tap the area. Drag the bubble to move it.
                  </>
                )}
              </p>
            </div>
          </div>
          <section
            className="rr-block min-w-0 px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10"
            data-telemetry-private
          >
            <FeedbackEditor
              key={version}
              initial={{ route: "/feedback" }}
              inline
              close={() => setVersion((v) => v + 1)}
            />
            <p className="mt-5 flex items-start gap-2 border-t border-slate-200 pt-4 text-meta text-pretty text-slate-600 md:hidden">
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
