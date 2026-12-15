"use client";

import { useEffect, useState, type CSSProperties } from "react";
import s from "./HolidayCard.module.css";

/**
 * Local preview only: a small panel to try how see-through and how frosted
 * the letter is, how large it is and where it sits. The settings stay in the
 * link (?pa=…&blur=…) so a look can be shared.
 */

export type Tune = {
  pa: number; // paper opacity, 0..1
  blur: number; // frost, px
  grain: number; // paper texture, 0..1
  tint: "cream" | "white" | "ice";
  ink: "dark" | "light";
  lw: number; // page width, px
  ts: number; // text size, x
  shape: "a4" | "fit";
  place: "right" | "centre";
};

const TINTS = { cream: "246 240 228", white: "240 243 248", ice: "214 226 242" } as const;

const MATERIALS: { id: string; label: string; v: Pick<Tune, "pa" | "blur" | "grain" | "tint" | "ink"> }[] = [
  { id: "paper", label: "Paper", v: { pa: 1, blur: 0, grain: 1, tint: "cream", ink: "dark" } },
  { id: "thin", label: "Thin paper", v: { pa: 0.82, blur: 8, grain: 0.6, tint: "cream", ink: "dark" } },
  { id: "frost", label: "Frosted", v: { pa: 0.6, blur: 18, grain: 0.2, tint: "white", ink: "dark" } },
  { id: "milky", label: "Milky glass", v: { pa: 0.4, blur: 26, grain: 0, tint: "white", ink: "dark" } },
  { id: "clear", label: "Clear glass", v: { pa: 0.14, blur: 16, grain: 0, tint: "ice", ink: "light" } },
];

const DEFAULT: Tune = { ...MATERIALS[0].v, lw: 560, ts: 1.03, shape: "fit", place: "right" };

const KEYS = Object.keys(DEFAULT) as (keyof Tune)[];

export function useTune() {
  const [tune, setTune] = useState<Tune>(DEFAULT);
  // Read the link once.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const next: Record<string, unknown> = { ...DEFAULT };
    for (const k of KEYS) {
      const v = q.get(k);
      if (v === null) continue;
      next[k] = typeof DEFAULT[k] === "number" ? Number(v) : v;
    }
    setTune(next as Tune);
  }, []);
  // Keep the link up to date.
  useEffect(() => {
    const u = new URL(window.location.href);
    for (const k of KEYS) {
      if (tune[k] === DEFAULT[k]) u.searchParams.delete(k);
      else u.searchParams.set(k, String(tune[k]));
    }
    window.history.replaceState(null, "", u);
  }, [tune]);

  const style = {
    "--pa": tune.pa,
    "--blur": `${tune.blur}px`,
    "--grain": tune.grain,
    "--tint": TINTS[tune.tint],
    "--edge": (0.4 * (1 - tune.pa)).toFixed(3),
    "--radius": tune.pa >= 0.95 && tune.blur < 1 ? "1px" : "6px",
    "--lw": `${tune.lw}px`,
    "--ts": tune.ts,
    "--ar": tune.shape === "a4" ? "210 / 297" : "auto",
  } as CSSProperties;
  const attrs = { "data-tune": "", "data-ink": tune.ink, "data-place": tune.place, "data-shape": tune.shape };
  // Untouched, the page shows the card exactly as on Webflow (the default
  // look in the CSS); the panel only takes over once something is changed.
  const isDefault = KEYS.every((k) => tune[k] === DEFAULT[k]);
  if (isDefault) return { tune, setTune, style: {} as CSSProperties, attrs: {} };
  return { tune, setTune, style, attrs };
}

function Slider(p: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) {
  return (
    <label className={s.tunerSlider}>
      <span>{p.label}</span>
      <output>{p.show}</output>
      <input type="range" min={p.min} max={p.max} step={p.step} value={p.value} onChange={(e) => p.onChange(Number(e.target.value))} />
    </label>
  );
}

export default function LetterTuner({ tune, setTune }: { tune: Tune; setTune: (t: Tune) => void }) {
  // Open on desktop, folded away on a phone (where it would cover the letter).
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (window.innerWidth <= 700) setOpen(false);
  }, []);
  const set = (p: Partial<Tune>) => setTune({ ...tune, ...p });
  const active = MATERIALS.find((m) => (Object.keys(m.v) as (keyof typeof m.v)[]).every((k) => m.v[k] === tune[k]))?.id;

  return (
    <div className={s.tuner} data-closed={open ? undefined : ""}>
      <button type="button" className={s.tunerToggle} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Letter ▾" : "Letter ▸"}
      </button>
      {open && (
        <>
          <div className={s.tunerRow}>
            {MATERIALS.map((m) => (
              <button key={m.id} type="button" aria-pressed={active === m.id} onClick={() => set(m.v)}>
                {m.label}
              </button>
            ))}
          </div>
          <Slider label="Opacity" value={tune.pa} min={0} max={1} step={0.02} show={`${Math.round(tune.pa * 100)}%`} onChange={(pa) => set({ pa })} />
          <Slider label="Frost" value={tune.blur} min={0} max={40} step={1} show={`${tune.blur}px`} onChange={(blur) => set({ blur })} />
          <Slider label="Paper grain" value={tune.grain} min={0} max={1} step={0.05} show={`${Math.round(tune.grain * 100)}%`} onChange={(grain) => set({ grain })} />
          <p className={s.tunerLabel}>Tint</p>
          <div className={s.tunerRow}>
            {(Object.keys(TINTS) as Tune["tint"][]).map((t) => (
              <button key={t} type="button" aria-pressed={tune.tint === t} onClick={() => set({ tint: t })}>
                {t === "cream" ? "Cream" : t === "white" ? "White" : "Icy blue"}
              </button>
            ))}
          </div>
          <p className={s.tunerLabel}>Ink</p>
          <div className={s.tunerRow}>
            <button type="button" aria-pressed={tune.ink === "dark"} onClick={() => set({ ink: "dark" })}>
              Dark
            </button>
            <button type="button" aria-pressed={tune.ink === "light"} onClick={() => set({ ink: "light" })}>
              Light
            </button>
          </div>
          <Slider label="Page width" value={tune.lw} min={420} max={820} step={10} show={`${tune.lw}px`} onChange={(lw) => set({ lw })} />
          <Slider label="Text size" value={tune.ts} min={0.85} max={1.5} step={0.01} show={`${Math.round(tune.ts * 100)}%`} onChange={(ts) => set({ ts })} />
          <p className={s.tunerLabel}>Page shape</p>
          <div className={s.tunerRow}>
            <button type="button" aria-pressed={tune.shape === "fit"} onClick={() => set({ shape: "fit" })}>
              Fits the text
            </button>
            <button type="button" aria-pressed={tune.shape === "a4"} onClick={() => set({ shape: "a4" })}>
              A4
            </button>
          </div>
          <p className={s.tunerLabel}>Position (desktop)</p>
          <div className={s.tunerRow}>
            <button type="button" aria-pressed={tune.place === "right"} onClick={() => set({ place: "right" })}>
              Right of the house
            </button>
            <button type="button" aria-pressed={tune.place === "centre"} onClick={() => set({ place: "centre" })}>
              Centre
            </button>
          </div>
          <div className={s.tunerRow}>
            <button type="button" onClick={() => setTune(DEFAULT)}>
              Reset
            </button>
            <button type="button" onClick={() => window.location.reload()}>
              Replay opening
            </button>
          </div>
        </>
      )}
    </div>
  );
}
