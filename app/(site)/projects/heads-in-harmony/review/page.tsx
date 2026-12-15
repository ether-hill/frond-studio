import { notFound } from "next/navigation";
import { allLocalWishes, usingWebflow } from "@/lib/holidayWishes";
import WishReview from "@/components/projects/heads-in-harmony/WishReview";

// Local stand-in for the Embassy's Webflow CMS step: read each wish, publish it
// to the tree or keep it hidden. Not on the live site.
export const dynamic = "force-dynamic";
export const metadata = { title: "Holiday messages: review", robots: { index: false } };

export default async function ReviewPage() {
  if (process.env.NODE_ENV === "production" || usingWebflow) notFound();
  return <WishReview initial={await allLocalWishes()} />;
}
