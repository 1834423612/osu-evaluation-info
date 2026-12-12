import { ModerationPanel } from "@/components/community/moderation";

export const metadata = {
  title: "Comment moderation",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  return <ModerationPanel key={id} initial={id ?? ""} />;
}
