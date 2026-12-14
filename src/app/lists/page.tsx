import type { Metadata } from "next";
import { ListsWorkspace } from "@/components/lists/workspace";

export const metadata: Metadata = { title: "Course lists" };

export default async function ListsPage({
  searchParams,
}: {
  searchParams: Promise<{ create?: string; scope?: string }>;
}) {
  const { create, scope } = await searchParams;
  return (
    <ListsWorkspace
      create={create === "1"}
      initialScope={
        scope === "trash" || scope === "mine" || scope === "following"
          ? scope
          : "public"
      }
    />
  );
}
