import type { Metadata } from "next";
import { projectShareCard } from "@/lib/projects";
import RevealRoot from "@/components/RevealRoot";
import HeadsInHarmony from "@/components/projects/heads-in-harmony/HeadsInHarmony";
import MoreProjects from "@/components/MoreProjects";

const TITLE = "Heads in Harmony · Happy Holidays from the Embassy of the Free Mind";
const DESCRIPTION =
  "This season let’s unite in multi-part harmony and give thanks for the wisdom of ancient books. Wake the six stone heads of Keizersgracht 123 and create a holiday choir in your browser.";
const IMAGE = {
  url: "/heads-in-harmony/og.jpg",
  width: 1200,
  height: 630,
  alt: "Six porcelain stone heads around a Christmas wreath with engraved heavenly horns: Happy Holidays from the Embassy of the Free Mind.",
};

const card = projectShareCard("heads-in-harmony");

export const metadata: Metadata = {
  ...card,
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    ...card.openGraph,
    title: TITLE,
    description: DESCRIPTION,
    images: [IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [IMAGE.url],
  },
};

export default function HeadsInHarmonyPage() {
  return (
    <RevealRoot>
      <HeadsInHarmony />
      <MoreProjects excludeSlug="heads-in-harmony" />
    </RevealRoot>
  );
}
