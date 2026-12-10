import { SSLEWorkspace } from "@/components/ssle/workspace";
export const metadata = { title: "SSLE dates & participating classes" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ term?: string; status?: string }>;
}) {
  const { term, status } = await searchParams;
  return <SSLEWorkspace requestedTerm={term} status={status} />;
}
