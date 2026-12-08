import type { Metadata } from "next";
import { pageMetadata } from "./meta";
import RevealRoot from "@/components/RevealRoot";
import HeadsInHarmony from "@/components/projects/heads-in-harmony/HeadsInHarmony";
import MoreProjects from "@/components/MoreProjects";

export const metadata: Metadata = pageMetadata;

export default function HeadsInHarmonyPage() {
  return (
    <RevealRoot>
      <HeadsInHarmony />
      <MoreProjects excludeSlug="heads-in-harmony" />
    </RevealRoot>
  );
}
