/**
 * SMA Config V3 metronome: on every bar (bar length × 60/bpm seconds) the
 * ticked parameters jump to a new random mix.
 *
 * It is a pure function of sequence time, so the live view and the export
 * agree: bar n's mix comes from a hash of (seed, n, parameter), not from
 * Math.random, and each mix is drawn around the HOME values (your own
 * settings), not around the previous bar's. Bar 0 is home; the first remix
 * lands on the downbeat of bar 1. `amount` is how far a mix strays from home
 * (1 = anywhere in the parameter's range); `glide` eases from the previous
 * mix over that fraction of the bar instead of cutting on the beat.
 */
import type { Params } from "./physarum";

export interface MetroState {
  on: boolean;
  bpm: number;
  /** Beats per bar: one remix per bar. */
  beats: number;
  amount: number;
  glide: number;
  /** Roll a new soundscape on every bar too. */
  soundEveryBar?: boolean;
}

export interface RemixSpec {
  k: keyof Params;
  min?: number;
  max?: number;
  int?: boolean;
  /** Colour: each channel drawn in [lo, hi] (kept viewable: dark bg, bright highs). */
  color?: [number, number];
}

// Ranges are RANDOMISE's (playground actions.randomize), so a full-amount
// remix lands where a RANDOMISE would.
export const REMIX: RemixSpec[] = [
  { k: "sensorAngle", min: 3, max: 80 },
  { k: "sensorDist", min: 2, max: 34 },
  { k: "turnSpeed", min: 4, max: 72 },
  { k: "stepSize", min: 0.4, max: 3 },
  { k: "avoid", min: 0, max: 1 },
  { k: "deposit", min: 0.02, max: 0.9 },
  { k: "decay", min: 0.8, max: 0.99 },
  { k: "diffuse", min: 0, max: 1 },
  { k: "stepsPerFrame", min: 1, max: 8, int: true },
  { k: "intensity", min: 0.6, max: 3.6 },
  { k: "gamma", min: 0.3, max: 1.6 },
  { k: "bg", color: [0, 46] },
  { k: "lo", color: [28, 150] },
  { k: "hi", color: [130, 256] },
  { k: "colR", color: [70, 256] },
  { k: "colG", color: [70, 256] },
  { k: "colB", color: [70, 256] },
];
export const REMIX_KEYS = new Set<string>(REMIX.map((r) => r.k));
/** Ticked by default: behaviour, not colour. */
export const DEFAULT_KEYS = ["sensorAngle", "sensorDist", "turnSpeed", "stepSize", "deposit", "decay", "diffuse"];

export const barSeconds = (m: MetroState) => (Math.max(1, m.beats) * 60) / Math.max(1, m.bpm);

/** Deterministic 0..1 from (seed, bar, key, channel). */
function h01(seed: number, bar: number, key: string, ch = 0): number {
  let h = (seed ^ Math.imul(bar + 1, 0x9e3779b1) ^ Math.imul(ch + 7, 0x85ebca6b)) >>> 0;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const hexToRgb = (hex: string) => { const n = parseInt(hex.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (c: number[]) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const smooth = (x: number) => x * x * (3 - 2 * x);

/** The value of one parameter in bar `bar` (bar 0 = home). */
function mixFor(spec: RemixSpec, bar: number, home: Params, m: MetroState, seed: number): number | string {
  const hv = home[spec.k] as number | string;
  if (bar <= 0) return hv;
  if (spec.color) {
    const [lo, hi] = spec.color;
    const base = hexToRgb(hv as string);
    return rgbToHex(base.map((b, ch) => b + (lo + h01(seed, bar, spec.k, ch) * (hi - lo) - b) * m.amount));
  }
  const r = spec.min! + h01(seed, bar, spec.k) * (spec.max! - spec.min!);
  const v = (hv as number) + (r - (hv as number)) * m.amount;
  return spec.int ? Math.round(v) : v;
}
function lerpVal(a: number | string, b: number | string, k: number, spec: RemixSpec): number | string {
  if (spec.color) { const A = hexToRgb(a as string), B = hexToRgb(b as string); return rgbToHex(A.map((x, i) => x + (B[i] - x) * k)); }
  const v = (a as number) + ((b as number) - (a as number)) * k;
  return spec.int ? Math.round(v) : v;
}

export interface BeatInfo { bar: number; beat: number; }

/** Write the ticked parameters' values at sequence time t into `out`. */
export function applyRemix(t: number, m: MetroState, seed: number, home: Params, keys: Set<string>, out: Params): BeatInfo {
  const bs = barSeconds(m);
  const pos = Math.max(0, t) / bs;
  const bar = Math.floor(pos), phase = pos - bar;
  for (const spec of REMIX) {
    if (!keys.has(spec.k)) continue;
    let v = mixFor(spec, bar, home, m, seed);
    if (m.glide > 0 && bar > 0 && phase < m.glide) {
      v = lerpVal(mixFor(spec, bar - 1, home, m, seed), v, smooth(phase / m.glide), spec);
    }
    (out as unknown as Record<string, unknown>)[spec.k] = v;
  }
  return { bar, beat: Math.floor(phase * Math.max(1, m.beats)) };
}
