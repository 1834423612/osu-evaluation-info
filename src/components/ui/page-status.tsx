import type { ReactNode } from "react";
import { SceneMascot } from "@/components/brand/scene-mascot";

export function PageStatus({
  scene,
  title,
  children,
}: {
  scene: "error" | "not-found";
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="empty-results flex flex-col items-start gap-3 rounded-lg border border-border bg-card p-5 sm:p-8">
      <SceneMascot scene={scene} size={54} />
      <h1 className="status-heading text-page-title">{title}</h1>
      {children}
    </section>
  );
}
