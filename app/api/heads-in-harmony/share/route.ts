import { NextResponse } from "next/server";
import { SITE_URL } from "@/lib/site";

/**
 * Heads in Harmony: send the holiday greeting by email, straight from the page.
 *
 * Sends through Resend's REST API (no SDK). Needs two environment variables:
 *   RESEND_API_KEY      an API key from resend.com
 *   SHARE_FROM_EMAIL    the sender, on a domain verified in Resend,
 *                       e.g. "Heads in Harmony <greetings@frond-studio.com>"
 * Without them it answers 503 and the page says sending isn't available.
 *
 * A public "send an email to anyone" form invites abuse, so the message is a
 * fixed greeting (only a short personal note and the sender's name are free
 * text, both escaped), at most three recipients, a honeypot field, and a small
 * per-address rate limit.
 */

const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const MAX_RECIPIENTS = 3;
const MAX_NOTE = 500;
const MAX_NAME = 60;
const PAGE_URL = `${SITE_URL}/projects/heads-in-harmony`;
const IMAGE_URL = `${SITE_URL}/heads-in-harmony/og.jpg`;

// Per-instance rate limit: a few sends per address per ten minutes.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > MAX_PER_WINDOW;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function html(name: string, note: string) {
  const serif = "Georgia, 'Times New Roman', serif";
  const noteBlock = note
    ? `<p style="margin:0 0 22px;font:italic 18px/1.5 ${serif};color:#2b2418;">${esc(note).replace(/\n/g, "<br>")}</p>${
        name ? `<p style="margin:-12px 0 26px;font:14px/1.4 ${serif};color:#5f5444;">— ${esc(name)}</p>` : ""
      }`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:0;background:#ebe3d7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ebe3d7;padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#f6f1e8;border:1px solid #d8ccb8;border-radius:14px;overflow:hidden;">
<tr><td><a href="${PAGE_URL}"><img src="${IMAGE_URL}" width="600" alt="Heads in Harmony: six stone heads around a Christmas wreath" style="display:block;width:100%;height:auto;border:0;"></a></td></tr>
<tr><td style="padding:30px 34px 34px;">
${noteBlock}
<p style="margin:0 0 14px;font:italic 26px/1.2 ${serif};color:#2b2418;">Happy Holidays from the Embassy of the Free Mind.</p>
<p style="margin:0 0 26px;font:17px/1.55 ${serif};color:#5f5444;">This season let&rsquo;s unite in multi-part harmony and give thanks for the wisdom of ancient books.</p>
<a href="${PAGE_URL}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#2b2418;color:#f6f1e8;font:600 16px ${serif};text-decoration:none;">Create harmony &rarr;</a>
</td></tr></table>
<p style="margin:16px 0 0;font:12px/1.5 ${serif};color:#8b7f6c;">${name ? `${esc(name)} sent you this greeting from` : "Sent from"} <a href="${PAGE_URL}" style="color:#8b7f6c;">Heads in Harmony</a>.</p>
</td></tr></table></body></html>`;
}

function text(name: string, note: string) {
  return [
    note ? `${note}${name ? `\n— ${name}` : ""}` : "",
    "Happy Holidays from the Embassy of the Free Mind.",
    "This season let’s unite in multi-part harmony and give thanks for the wisdom of ancient books.",
    `Create harmony: ${PAGE_URL}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function POST(req: Request) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.SHARE_FROM_EMAIL;
  if (!key || !from) return NextResponse.json({ error: "Email sending isn't set up yet." }, { status: 503 });

  let body: { to?: string; name?: string; note?: string; website?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  // Honeypot: people never fill this hidden field.
  if (body.website) return NextResponse.json({ ok: true });

  const to = [...new Set(String(body.to ?? "").split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!to.length || to.length > MAX_RECIPIENTS || !to.every((e) => EMAIL_RE.test(e)))
    return NextResponse.json({ error: `Enter up to ${MAX_RECIPIENTS} valid email addresses.` }, { status: 400 });
  const note = String(body.note ?? "").trim().slice(0, MAX_NOTE);
  const name = String(body.name ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, MAX_NAME);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return NextResponse.json({ error: "Too many greetings at once. Try again in a few minutes." }, { status: 429 });

  const subject = name ? `${name} sent you Happy Holidays from the Embassy of the Free Mind` : "Happy Holidays from the Embassy of the Free Mind";
  // One email per recipient, so addresses aren't shared with each other.
  const results = await Promise.all(
    to.map((addr) =>
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [addr], subject, html: html(name, note), text: text(name, note) }),
      })
        .then((r) => r.ok)
        .catch(() => false),
    ),
  );
  const sent = results.filter(Boolean).length;
  if (!sent) return NextResponse.json({ error: "The greeting couldn't be sent. Please try again." }, { status: 502 });
  if (sent < to.length) return NextResponse.json({ error: `Sent to ${sent} of ${to.length}. Please try the others again.`, sent }, { status: 502 });
  return NextResponse.json({ ok: true, sent });
}
