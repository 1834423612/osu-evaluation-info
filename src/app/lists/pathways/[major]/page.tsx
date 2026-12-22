import { notFound } from "next/navigation";
import { readPathway } from "@/lib/lists/pathways";
import { PathwayReader } from "@/components/lists/pathway-reader";

export const dynamic = "force-dynamic";

export default async function PathwayPage({
  params,
}: {
  params: Promise<{ major: string }>;
}) {
  const { major } = await params;
  const data = await readPathway(major);
  if (!data) notFound();
  return <PathwayReader data={data} />;
}
