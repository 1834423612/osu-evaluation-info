import { FeedbackPage } from "@/components/feedback/page";
export const metadata = {
  title: "Site feedback",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <FeedbackPage />;
}
