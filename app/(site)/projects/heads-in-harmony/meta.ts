import type { Metadata } from "next";
import { projectShareCard } from "@/lib/projects";

// Share cards for Heads in Harmony: the plain page, and personal links
// (/projects/heads-in-harmony/dear-maria-marques), which now show the same card.

const TITLE = "Happy Holidays from the Embassy of the Free Mind";
const DESCRIPTION =
  "As the year comes to a close, we want to thank you for being part of our incredible community. We wish you and your loved ones a peaceful holiday season.";
// On a preview deployment (e.g. the staging alias) point share images at that
// deployment, so link previews work before the page is on frond-studio.com.
const PREVIEW_ORIGIN =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : "";

export const SHARE_IMAGE = {
  url: `${PREVIEW_ORIGIN}/heads-in-harmony/og.jpg`,
  width: 1200,
  height: 630,
  alt: "Six porcelain heads from the House with the Heads in front of a white-ink etching of Keizersgracht at night: Happy Holidays from the Embassy of the Free Mind.",
};

const card = projectShareCard("heads-in-harmony");

function share(title: string, description: string): Metadata {
  return {
    ...card,
    title,
    description,
    openGraph: { ...card.openGraph, title, description, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SHARE_IMAGE.url] },
  };
}

export const pageMetadata: Metadata = share(TITLE, DESCRIPTION);

export function personalMetadata(slug: string): Metadata {
  const url = `${PREVIEW_ORIGIN}/projects/heads-in-harmony/${slug}`;
  return {
    ...pageMetadata,
    alternates: { canonical: "/projects/heads-in-harmony" },
    openGraph: { ...pageMetadata.openGraph, url },
    robots: { index: false },
  };
}
