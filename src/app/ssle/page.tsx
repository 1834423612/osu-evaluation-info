import { SsleWorkspace } from "@/components/ssle/workspace";
export const metadata = { title: "SSLE dates & participating classes" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ term?: string }>;
}) {
  return <SsleWorkspace requestedTerm={(await searchParams).term} />;
}
