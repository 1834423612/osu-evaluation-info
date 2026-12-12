"use client";
import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspacePanel } from "@/components/ui/workspace-panel";
import { MessageSquareText } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { FeedbackEditor } from "./editor";

export function FeedbackPage() {
  const zh = usePreferences().locale === "zh";
  const [version, setVersion] = useState(0);
  return (
    <>
      <AppHeader />
      <AppShell width="form">
        <PageHeader
          title={zh ? "网站反馈" : "Site feedback"}
          description={
            zh
              ? "无需登录即可提交。"
              : "You can send feedback without signing in."
          }
        />
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
          <WorkspacePanel className="rr-block" data-telemetry-private>
            <FeedbackEditor
              key={version}
              initial={{ route: "/feedback" }}
              inline
              close={() => setVersion((n) => n + 1)}
            />
          </WorkspacePanel>
          <aside className="grid gap-2 px-1 text-control text-muted-foreground md:pt-3">
            <h2 className="flex items-center gap-2 text-card-title font-semibold text-foreground">
              <MessageSquareText className="shrink-0 text-primary" />
              {zh ? "在原页面标注" : "Mark the affected area"}
            </h2>
            <p>
              {zh
                ? "在出现问题的页面打开反馈浮球，选择“标注元素”，再点选需要反馈的位置。可在同一条反馈中标注多处。"
                : "Open the feedback bubble on the affected page, choose “Mark an element”, then tap the area. You can mark several places in one report."}
            </p>
            <p>
              {zh
                ? "如果浮球遮挡了内容，按住即可拖动。"
                : "Drag the bubble to move it out of the way."}
            </p>
          </aside>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}
