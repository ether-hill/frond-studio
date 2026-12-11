import { promises as fs } from "fs";
import path from "path";

/**
 * Holiday wishes left on the Embassy's card. Nothing a reader sends is shown
 * until the Embassy has read it and chosen to publish it.
 *
 * Two stores, picked by environment:
 *
 * - Webflow CMS (live). Set WEBFLOW_API_TOKEN (a site token with CMS read and
 *   write) and WEBFLOW_WISHES_COLLECTION_ID. Each wish is created as a DRAFT
 *   item in a "Holiday Wishes" collection; the Embassy publishes the ones it
 *   likes in the Webflow editor, and only published (live) items are read back.
 *   Collection fields: Name (built in), Slug (built in), "wish" (plain text),
 *   "from" (plain text). Other field slugs can be set with WEBFLOW_WISH_FIELD
 *   and WEBFLOW_FROM_FIELD.
 *
 * - A local JSON file (.data/holiday-wishes.json) for working on this
 *   machine, approved on /projects/heads-in-harmony/review.
 */

export type Wish = { id: string; text: string; from: string; createdAt: string; status: "pending" | "published" | "hidden"; private?: boolean };
export type PublicWish = { id: string; text: string; from: string };

export const MAX_WISH = 200;
export const MAX_FROM = 40;

const WF_TOKEN = process.env.WEBFLOW_API_TOKEN?.trim();
const WF_COLLECTION = process.env.WEBFLOW_WISHES_COLLECTION_ID;
const WF_WISH = process.env.WEBFLOW_WISH_FIELD || "wish";
const WF_FROM = process.env.WEBFLOW_FROM_FIELD || "from";
export const usingWebflow = Boolean(WF_TOKEN && WF_COLLECTION);

/** Tidy and check what a reader typed. Returns an error message, or the clean wish. */
export function cleanWish(rawText: unknown, rawFrom: unknown): { error: string } | { text: string; from: string } {
  const text = String(rawText ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const from = String(rawFrom ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FROM);
  if (text.length < 2) return { error: "Write a few words first." };
  if (text.length > MAX_WISH) return { error: `Keep it to ${MAX_WISH} characters.` };
  // Links are the usual sign of spam, and a wish doesn't need one.
  if (/https?:\/\/|www\.|\.(com|net|org|ru|io|xyz)\b/i.test(text + " " + from)) return { error: "Please leave out web links." };
  return { text, from };
}

// ---------------------------------------------------------------------------
// Webflow

async function wf(pathname: string, init?: RequestInit) {
  const res = await fetch(`https://api.webflow.com/v2${pathname}`, {
    ...init,
    headers: { Authorization: `Bearer ${WF_TOKEN}`, "Content-Type": "application/json", accept: "application/json", ...init?.headers },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Webflow ${res.status}: ${await res.text().catch(() => "")}`);
  return res.json();
}


// ---------------------------------------------------------------------------
// Local file

const FILE = path.join(process.cwd(), ".data", "holiday-wishes.json");

async function readLocal(): Promise<Wish[]> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as Wish[];
  } catch {
    return [];
  }
}
async function writeLocal(list: Wish[]) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(list, null, 2));
}

// ---------------------------------------------------------------------------

/** A private wish is for the Embassy only: it is kept but never hangs on the tree. */
export async function addWish(text: string, from: string, isPrivate = false) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  if (usingWebflow) {
    await wf(`/collections/${WF_COLLECTION}/items`, {
      method: "POST",
      body: JSON.stringify({
        isArchived: false,
        isDraft: true,
        fieldData: {
          name: (isPrivate ? "Private · " : "") + (from ? `${from}: ` : "") + text.slice(0, 60),
          // Starts with the time it came in, so the card can hang wishes in order.
          slug: `wish-${id}`,
          [WF_WISH]: text,
          [WF_FROM]: from,
          received: new Date().toISOString(),
          private: isPrivate,
        },
      }),
    });
    return;
  }
  const list = await readLocal();
  list.push({ id, text, from, createdAt: new Date().toISOString(), status: "pending", private: isPrivate });
  await writeLocal(list);
}

/** Only the wishes the Embassy has published, newest first. */
export async function publishedWishes(): Promise<PublicWish[]> {
  if (usingWebflow) {
    const out: PublicWish[] = [];
    for (let offset = 0; offset < 1000; offset += 100) {
      const data = (await wf(`/collections/${WF_COLLECTION}/items/live?limit=100&offset=${offset}`)) as {
        items: { id: string; createdOn?: string; fieldData: Record<string, string | boolean> }[];
        pagination: { total: number };
      };
      for (const it of data.items) {
        const text = String(it.fieldData[WF_WISH] ?? "").trim();
        // Private wishes never hang on the tree, even if published by mistake.
        if (text && !it.fieldData.private) out.push({ id: it.id, text, from: String(it.fieldData[WF_FROM] ?? "").trim() });
      }
      if (offset + 100 >= data.pagination.total) break;
    }
    return out.reverse();
  }
  return (await readLocal())
    .filter((w) => w.status === "published" && !w.private)
    .reverse()
    .map(({ id, text, from }) => ({ id, text, from }));
}

/** Local review only: every wish with its status. */
export async function allLocalWishes() {
  return (await readLocal()).reverse();
}

export async function setLocalStatus(id: string, status: Wish["status"] | "delete") {
  const list = await readLocal();
  await writeLocal(status === "delete" ? list.filter((w) => w.id !== id) : list.map((w) => (w.id === id ? { ...w, status } : w)));
}
