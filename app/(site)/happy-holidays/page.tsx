import type { Metadata } from "next";
import RevealRoot from "@/components/RevealRoot";
import HolidayCard from "@/components/projects/heads-in-harmony/HolidayCard";
import { shareCard } from "@/lib/site";

// The Embassy of the Free Mind's holiday card, at its own address for the
// client to review (the same card as /projects/heads-in-harmony).

const TITLE = "Happy Holidays from the Embassy of the Free Mind";
const DESCRIPTION =
  "As 2026 comes to a close, we wish to extend our most heartfelt gratitude to each and every one of you. We wish you and your loved ones a peaceful holiday season.";
// On a preview deployment point the share image at that deployment, so link
// previews work before the page is on frond-studio.com.
const ORIGIN = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : "";
const IMAGE = { url: `${ORIGIN}/happy-holidays/og.jpg`, width: 1200, height: 630, alt: TITLE };
const card = shareCard("/happy-holidays");

export const metadata: Metadata = {
  ...card,
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { ...card.openGraph, title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE.url] },
  robots: { index: false },
};

export default function HappyHolidaysPage() {
  return (
    <RevealRoot>
      <HolidayCard />
    </RevealRoot>
  );
}
