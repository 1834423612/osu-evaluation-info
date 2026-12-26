import { HistoryReviewPage } from "@/components/admin/history-review-page";
export const metadata = {
  title: "Course history review",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { campus, q, filter } = await searchParams;
  return (
    <HistoryReviewPage
      initial={{
        campus: typeof campus === "string" ? campus : "",
        q: typeof q === "string" ? q.slice(0, 80) : "",
        filter: typeof filter === "string" ? filter : "",
      }}
    />
  );
}
