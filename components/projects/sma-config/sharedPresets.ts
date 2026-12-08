/**
 * Saved presets for SMA Config V3/V4, shared through the server
 * (app/api/sma-presets): anyone can save one and everyone sees them all.
 *
 * The list is cached in localStorage so it is there synchronously at start-up
 * (a saved preset can reopen exactly as it was), then refreshed from the server.
 * Saving returns an edit key, kept in this browser: only it can update or
 * delete that preset. Presets saved before sharing existed (local only) are
 * moved up once, keeping their ids.
 */
export interface SavedPreset<S = any> { id: string; name: string; savedAt: string; snap: S; }

const API = "/api/sma-presets";
const CACHE = "sma-shared-presets";
const KEYS = "sma-preset-keys";
const OLD = "sma-v3-saved"; // the local-only list V3/V4 used before
const MIGRATED = "sma-v3-saved-shared";

const readJSON = <T>(k: string, fallback: T): T => {
  try { const v = JSON.parse(localStorage.getItem(k) || ""); return v ?? fallback; } catch { return fallback; }
};
const keys = (): Record<string, string> => readJSON(KEYS, {});
const setKeys = (k: Record<string, string>) => localStorage.setItem(KEYS, JSON.stringify(k));

let list: SavedPreset[] = (() => {
  const c = readJSON<SavedPreset[]>(CACHE, []);
  const cached = Array.isArray(c) ? c : [];
  // before the first sync, show the old local ones too
  const old = localStorage.getItem(MIGRATED) ? [] : readJSON<SavedPreset[]>(OLD, []);
  const ids = new Set(cached.map((p) => p.id));
  return [...cached, ...(Array.isArray(old) ? old.filter((p) => p?.id && !ids.has(p.id)) : [])];
})();

const store = (l: SavedPreset[]) => { list = l; localStorage.setItem(CACHE, JSON.stringify(l)); };

/** The current list (cached; call refresh() to sync). */
export function readSaved<S = any>(): SavedPreset<S>[] { return list; }

export function isMine(id: string) { return !!keys()[id]; }

async function call(method: string, body?: unknown) {
  const r = await fetch(API, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Server error (${r.status})`);
  return j;
}

/** Fetch the shared list (moving old local presets up first, once). */
export async function refresh(): Promise<SavedPreset[]> {
  if (!localStorage.getItem(MIGRATED)) {
    const old = readJSON<SavedPreset[]>(OLD, []);
    const k = keys();
    try {
      for (const p of Array.isArray(old) ? old : []) {
        if (!p?.id || k[p.id]) continue;
        const r = await call("POST", { id: p.id, name: p.name, snap: p.snap });
        k[r.id] = r.key;
        setKeys(k);
        if (r.id !== p.id && localStorage.getItem("p3v4-version") === p.id) localStorage.setItem("p3v4-version", r.id);
        if (r.id !== p.id && localStorage.getItem("p3v3-version") === p.id) localStorage.setItem("p3v3-version", r.id);
      }
      localStorage.setItem(MIGRATED, "1");
    } catch { /* try again next visit; the old list is left as it is */ }
  }
  const j = await call("GET");
  store(Array.isArray(j.presets) ? j.presets : []);
  return list;
}

export async function create<S>(name: string, snap: S): Promise<SavedPreset<S>> {
  const r = await call("POST", { name, snap });
  const k = keys(); k[r.id] = r.key; setKeys(k);
  const p: SavedPreset<S> = { id: r.id, name: r.name, savedAt: r.savedAt, snap: r.snap };
  store([...list.filter((x) => x.id !== p.id), p]);
  return p;
}

export async function update<S>(id: string, snap: S) {
  const key = keys()[id];
  if (!key) throw new Error("Only the person who saved this preset can change it.");
  const r = await call("PUT", { id, key, snap });
  store(list.map((x) => (x.id === id ? { ...x, snap: { ...snap, name: x.name }, savedAt: r.savedAt } : x)));
}

export async function remove(id: string) {
  const key = keys()[id];
  if (!key) throw new Error("Only the person who saved this preset can delete it.");
  await call("DELETE", { id, key });
  const k = keys(); delete k[id]; setKeys(k);
  store(list.filter((x) => x.id !== id));
}
