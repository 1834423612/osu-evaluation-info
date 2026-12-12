import { FeedbackInbox } from "@/components/feedback/inbox";
export const metadata = {
  title: "Feedback inbox",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <FeedbackInbox />;
}
