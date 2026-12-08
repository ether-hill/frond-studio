import type { Metadata } from "next";
import { projectShareCard } from "@/lib/projects";
import RevealRoot from "@/components/RevealRoot";
import SmaConfig from "@/components/projects/sma-config/SmaConfig";
import MoreProjects from "@/components/MoreProjects";

export const metadata: Metadata = {
  ...projectShareCard("sma-config"),
  title: "SMA Config V2 — Frond Studio",
  description: "The SMA Config studio with fifteen presets and an offline MP4 render with its soundtrack.",
  alternates: { canonical: "/projects/sma-config" },
};

export default function SmaConfigV2Page() {
  return (
    <RevealRoot>
      <SmaConfig version="v2" />
      <MoreProjects excludeSlug="sma-config" />
    </RevealRoot>
  );
}
