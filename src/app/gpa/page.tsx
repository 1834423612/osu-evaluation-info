import type { Metadata } from "next";
import { GpaCalculator } from "@/components/gpa/calculator";

export const metadata: Metadata = {
  title: "GPA calculator",
  robots: { index: false, follow: false },
};

export default function GpaPage() {
  return <GpaCalculator />;
}
