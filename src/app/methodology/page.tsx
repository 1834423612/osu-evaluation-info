import type { Metadata } from "next";
import { Methodology } from "@/components/evaluations/methodology";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Data and methods",
  description: `Understand how ${brand.name} distinguishes current classes, historical enrollment, public grade distributions and teaching evaluations at Ohio State.`,
};

export default function MethodologyPage() {
  return <Methodology />;
}
