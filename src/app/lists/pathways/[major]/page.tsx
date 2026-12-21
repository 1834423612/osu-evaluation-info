import { notFound } from "next/navigation";
import { pathwayIndex } from "@/lib/lists/pathway-index";
import { readPathway } from "@/lib/lists/pathways";
import { PathwayReader } from "@/components/lists/pathway-reader";

export default async function PathwayPage({
  params,
}: {
  params: Promise<{ major: string }>;
}) {
  const { major } = await params;
  if (!pathwayIndex.some((p) => p.code === major)) notFound();
  return <PathwayReader data={readPathway(major)} />;
}
