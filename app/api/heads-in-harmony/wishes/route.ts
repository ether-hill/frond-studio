import { NextResponse } from "next/server";
import { addWish, cleanWish, publishedWishes } from "@/lib/holidayWishes";

/**
 * Holiday wishes on the Embassy's card.
 *   GET   the published wishes (the tree's lights)
 *   POST  { text, from, website, private } leaves a wish for the Embassy to read first
 * See lib/holidayWishes.ts for where they are kept.
 */

export const dynamic = "force-dynamic";

// Anyone may embed and read this (the card runs inside the Embassy's site).
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };

// The published list, kept for a minute so a busy page doesn't hammer the CMS.
let cache: { at: number; data: Awaited<ReturnType<typeof publishedWishes>> } | null = null;

// Per-instance rate limit: a few wishes per address per ten minutes.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 4;
const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > MAX_PER_WINDOW;
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET() {
  try {
    if (!cache || Date.now() - cache.at > 60_000) cache = { at: Date.now(), data: await publishedWishes() };
    return NextResponse.json({ wishes: cache.data }, { headers: CORS });
  } catch (err) {
    console.error("[wishes] read failed", err);
    return NextResponse.json({ wishes: [] }, { headers: CORS });
  }
}

export async function POST(req: Request) {
  let body: { text?: unknown; from?: unknown; website?: unknown; private?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400, headers: CORS });
  }
  // Honeypot: people never fill this hidden field.
  if (body.website) return NextResponse.json({ ok: true }, { headers: CORS });

  const clean = cleanWish(body.text, body.from);
  if ("error" in clean) return NextResponse.json({ error: clean.error }, { status: 400, headers: CORS });

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return NextResponse.json({ error: "That's a lot of messages at once. Try again in a few minutes." }, { status: 429, headers: CORS });

  try {
    await addWish(clean.text, clean.from, body.private === true);
  } catch (err) {
    console.error("[wishes] save failed", err);
    return NextResponse.json({ error: "Your message couldn't be sent. Please try again." }, { status: 502, headers: CORS });
  }
  return NextResponse.json({ ok: true }, { headers: CORS });
}
