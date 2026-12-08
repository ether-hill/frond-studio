import type { Metadata } from "next";
import { projectShareCard } from "@/lib/projects";
import RevealRoot from "@/components/RevealRoot";
import SmaConfig from "@/components/projects/sma-config/SmaConfig";
import MoreProjects from "@/components/MoreProjects";

export const metadata: Metadata = {
  ...projectShareCard("sma-config"),
  title: "SMA Config V3 — Frond Studio",
  description: "The SMA Config studio with a stage (shape, edges, padding), a replayable seed, a metronome and saved presets.",
  alternates: { canonical: "/projects/sma-config" },
};

export default function SmaConfigV3Page() {
  return (
    <RevealRoot>
      <SmaConfig version="v3" />
      <MoreProjects excludeSlug="sma-config" />
    </RevealRoot>
  );
}
