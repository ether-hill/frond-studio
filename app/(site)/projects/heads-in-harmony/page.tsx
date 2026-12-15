import type { Metadata } from "next";
import { pageMetadata } from "./meta";
import RevealRoot from "@/components/RevealRoot";
import HolidayCard from "@/components/projects/heads-in-harmony/HolidayCard";
import MoreProjects from "@/components/MoreProjects";

export const metadata: Metadata = pageMetadata;

export default function HeadsInHarmonyPage() {
  return (
    <RevealRoot>
      <HolidayCard />
      <MoreProjects excludeSlug="heads-in-harmony" />
    </RevealRoot>
  );
}
