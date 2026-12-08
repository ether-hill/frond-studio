import { NextResponse } from "next/server";
import { Redis } from "@upstash/redis";
import { createHash, randomBytes } from "node:crypto";

/**
 * Shared presets for SMA Config (V3 and V4). Anyone can save a preset and
 * everyone sees it. The one who saved it gets an edit key (kept in their
 * browser) and only that key can update or delete it.
 *
 * SMA_PRESETS_ADMIN_KEY (env), sent as the key, can delete any preset
 * (moderation).
 *
 * One Upstash hash, field = preset id, value = the stored preset. Same store
 * as the votes (lib/votes.ts).
 */
const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

const HASH = "sma-presets";
const MAX_PRESETS = 1000;
const MAX_SNAP = 32 * 1024; // bytes of JSON
const MAX_NAME = 80;
const CREATES_PER_HOUR = 30;
const ID_RE = /^u-[a-z0-9]{4,24}$/;

type Stored = { id: string; name: string; savedAt: string; snap: Record<string, unknown>; keyHash: string };

const hashKey = (k: string) => createHash("sha256").update(k).digest("hex");
const off = () => NextResponse.json({ error: "Shared presets aren't set up here." }, { status: 503 });
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const parse = (v: unknown): Stored | null => {
  try { return (typeof v === "string" ? JSON.parse(v) : v) as Stored; } catch { return null; }
};
const cleanName = (n: unknown) => String(n ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, MAX_NAME);
function checkSnap(snap: unknown): string | null {
  if (!snap || typeof snap !== "object" || Array.isArray(snap)) return "Bad preset.";
  if (JSON.stringify(snap).length > MAX_SNAP) return "Preset is too big.";
  return null;
}
async function readBody(req: Request) {
  try { return (await req.json()) as Record<string, unknown>; } catch { return null; }
}

export async function GET() {
  if (!redis) return off();
  const all = (await redis.hgetall<Record<string, unknown>>(HASH)) ?? {};
  const presets = Object.values(all)
    .map(parse)
    .filter((p): p is Stored => !!p?.id)
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
    .map(({ id, name, savedAt, snap }) => ({ id, name, savedAt, snap }));
  return NextResponse.json({ presets }, { headers: { "Cache-Control": "no-store" } });
}

/** Save a new preset: { name, snap, id? } → { id, key }. */
export async function POST(req: Request) {
  if (!redis) return off();
  const body = await readBody(req);
  if (!body) return bad("Bad request.");
  const name = cleanName(body.name);
  if (!name) return bad("Give the preset a name.");
  const err = checkSnap(body.snap);
  if (err) return bad(err);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const rl = `sma-presets:rl:${ip}`;
  const n = await redis.incr(rl);
  if (n === 1) await redis.expire(rl, 3600);
  if (n > CREATES_PER_HOUR) return bad("Too many presets saved. Try again later.", 429);
  if ((await redis.hlen(HASH)) >= MAX_PRESETS) return bad("The shared preset list is full.", 507);

  // A browser moving its old local presets up keeps their ids, if free.
  let id = typeof body.id === "string" && ID_RE.test(body.id) ? body.id : "";
  if (!id || (await redis.hexists(HASH, id))) id = "u-" + randomBytes(6).toString("hex");
  const key = randomBytes(18).toString("base64url");
  const stored: Stored = { id, name, savedAt: new Date().toISOString(), snap: { ...(body.snap as object), name }, keyHash: hashKey(key) };
  await redis.hset(HASH, { [id]: JSON.stringify(stored) });
  return NextResponse.json({ id, key, name, savedAt: stored.savedAt, snap: stored.snap });
}

async function owned(body: Record<string, unknown> | null) {
  if (!redis || !body) return null;
  const id = String(body.id ?? "");
  const key = String(body.key ?? "");
  if (!ID_RE.test(id) || !key) return null;
  const it = parse(await redis.hget(HASH, id));
  if (!it) return null;
  const admin = process.env.SMA_PRESETS_ADMIN_KEY;
  return it.keyHash === hashKey(key) || (admin && admin.length >= 16 && key === admin) ? it : null;
}

/** Update your own preset: { id, key, snap } */
export async function PUT(req: Request) {
  if (!redis) return off();
  const body = await readBody(req);
  const it = await owned(body);
  if (!it) return bad("Only the person who saved this preset can change it.", 403);
  const err = checkSnap(body!.snap);
  if (err) return bad(err);
  it.snap = { ...(body!.snap as object), name: it.name };
  it.savedAt = new Date().toISOString();
  await redis.hset(HASH, { [it.id]: JSON.stringify(it) });
  return NextResponse.json({ ok: true, savedAt: it.savedAt });
}

/** Delete your own preset: { id, key } */
export async function DELETE(req: Request) {
  if (!redis) return off();
  const body = await readBody(req);
  const it = await owned(body);
  if (!it) return bad("Only the person who saved this preset can delete it.", 403);
  await redis.hdel(HASH, it.id);
  return NextResponse.json({ ok: true });
}
