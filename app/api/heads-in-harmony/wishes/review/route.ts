import { NextResponse } from "next/server";
import { setLocalStatus, usingWebflow } from "@/lib/holidayWishes";

// Local review only (on the live site the Embassy publishes wishes in Webflow).
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production" || usingWebflow) return NextResponse.json({ error: "Not here" }, { status: 404 });
  const { id, status } = (await req.json().catch(() => ({}))) as { id?: string; status?: string };
  if (!id || !["pending", "published", "hidden", "delete"].includes(String(status)))
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await setLocalStatus(id, status as "pending" | "published" | "hidden" | "delete");
  return NextResponse.json({ ok: true });
}
