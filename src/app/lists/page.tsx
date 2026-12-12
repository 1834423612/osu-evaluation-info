import type { Metadata } from "next";
import { ListsWorkspace } from "@/components/lists/workspace";

export const metadata: Metadata = { title: "Course lists" };

export default async function ListsPage({
  searchParams,
}: {
  searchParams: Promise<{ create?: string }>;
}) {
  return <ListsWorkspace create={(await searchParams).create === "1"} />;
}
