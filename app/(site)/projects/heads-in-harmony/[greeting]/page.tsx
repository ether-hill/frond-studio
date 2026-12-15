import type { Metadata } from "next";
import RevealRoot from "@/components/RevealRoot";
import HolidayCard from "@/components/projects/heads-in-harmony/HolidayCard";
import MoreProjects from "@/components/MoreProjects";
import { personalMetadata } from "../meta";

// Personal links sent out earlier (e.g. /projects/heads-in-harmony/dear-maria-marques)
// keep working, but now show the same card to everyone: "Dear Friend of the
// Embassy of the Free Mind".
type Props = { params: Promise<{ greeting: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { greeting } = await params;
  return personalMetadata(greeting);
}

export default function HeadsInHarmonyGreetingPage() {
  return (
    <RevealRoot>
      <HolidayCard />
      <MoreProjects excludeSlug="heads-in-harmony" />
    </RevealRoot>
  );
}
