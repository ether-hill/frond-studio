import type { Metadata } from "next";
import { projectShareCard } from "@/lib/projects";
import RevealRoot from "@/components/RevealRoot";
import HeadsInHarmony from "@/components/projects/heads-in-harmony/HeadsInHarmony";
import MoreProjects from "@/components/MoreProjects";

export const metadata: Metadata = {
  ...projectShareCard("heads-in-harmony"),
  title: "Heads in Harmony — Frond Studio",
  description:
    "Season's greetings from the House with the Heads. Six stone gods from a 1622 Amsterdam façade form a choir: wake each head to add its part, from ancient chant to beatbox and sleigh bells, until every voice sings together.",
};

export default function HeadsInHarmonyPage() {
  return (
    <RevealRoot>
      <HeadsInHarmony />
      <MoreProjects excludeSlug="heads-in-harmony" />
    </RevealRoot>
  );
}
