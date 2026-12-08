import type { Metadata } from "next";
import RevealRoot from "@/components/RevealRoot";
import HeadsInHarmony from "@/components/projects/heads-in-harmony/HeadsInHarmony";
import { greetingName } from "@/components/projects/heads-in-harmony/greeting";
import MoreProjects from "@/components/MoreProjects";
import { pageMetadata, personalMetadata } from "../meta";

// A personal link, e.g. /projects/heads-in-harmony/dear-maria-marques: the
// same greeting, with "Dear Maria," on the welcome card.
type Props = { params: Promise<{ greeting: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { greeting } = await params;
  const name = greetingName(greeting);
  return name ? personalMetadata(name, greeting) : pageMetadata;
}

export default async function HeadsInHarmonyGreetingPage({ params }: Props) {
  const { greeting } = await params;
  return (
    <RevealRoot>
      <HeadsInHarmony to={greetingName(greeting)} />
      <MoreProjects excludeSlug="heads-in-harmony" />
    </RevealRoot>
  );
}
