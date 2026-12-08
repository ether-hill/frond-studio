import type { Metadata } from "next";
import { projectShareCard } from "@/lib/projects";
import RevealRoot from "@/components/RevealRoot";
import SmaConfig from "@/components/projects/sma-config/SmaConfig";
import MoreProjects from "@/components/MoreProjects";

export const metadata: Metadata = {
  ...projectShareCard("sma-config"),
  title: "SMA Config V4 — Frond Studio",
  description: "The SMA Config studio with a camera that rotates, zooms, dollies, pans, tilts and skews the stage, replayed frame for frame in exports.",
  alternates: { canonical: "/projects/sma-config" },
};

export default function SmaConfigV4Page() {
  return (
    <RevealRoot>
      <SmaConfig version="v4" />
      <MoreProjects excludeSlug="sma-config" />
    </RevealRoot>
  );
}
