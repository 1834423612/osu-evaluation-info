import type { Metadata } from "next";
import { ListsWorkspace } from "@/components/lists/workspace";

export const metadata: Metadata = {
  title: "Course list",
  robots: { index: false, follow: false },
};

export default async function ListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ListsWorkspace id={(await params).id} />;
}
