/* eslint-disable @typescript-eslint/no-explicit-any -- ported from Frond Studio’s SMA Config engine, whose loose typing is kept as is */
// SMA Config V4 — a fork of ../v3/playground.ts. What V4 adds: MOTION, a
// camera over the stage (./camera.ts): rotate, zoom, dolly, pan, tilt
// (perspective) and skew, each with its own speed, on the run's clock, so
// exports replay it. Saved presets are shared with V3 (V3 ignores the motion).
//
// What V3 added over V2:
//   · a STAGE: the area the sequence plays out in. Square, rectangle (by
//     aspect ratio), circle (a round dish inside the frame) or custom pixel
//     dimensions, with wrapping or walled edges. The simulation runs at the
//     stage's shape (./physarum.ts), and the export takes the stage's shape.
//   · a SEED, so a run can be replayed exactly (lock it to keep it on RESTART).
//   · a METRONOME: at a BPM, every bar (a number of beats) remixes the
//     parameters ticked ♩ in the panel (./metronome.ts), replayed exactly in exports.
//   · a 🎲 toggle per parameter: what RANDOMISE is allowed to change; and a
//     soundscape that can roll anew on every metronome bar (also in exports).
//   · a GPU USE limit: after each frame the GPU is left idle long enough to
//     hold the studio to a share of it, so the rest of the machine stays usable.
//   · UNDO / REDO (⌘Z / ⇧⌘Z, Ctrl+Z / Ctrl+Y) over every edit in the panel,
//     preset picks and RANDOMISE.
//   · SAVED PRESETS: every setting (behaviour, look, auto drift, stage, seed,
//     soundscape, export) under a name, shared with everyone and listed in the
//     preset menu; also as a share link or a .json file.
import GUI from "lil-gui";
import * as Shared from "../sharedPresets";
import { Physarum, DEFAULTS, rng, type Params, type StageSpec } from "./physarum";
import { Cosmic } from "../engine/cosmic";
import { VERSIONS, VERSION_BY_ID, HERO_VERSION_ID, type Version } from "../engine/versions";
import { renderSequence, bitrateFor, fitPlayable, MAX_SIDE, SIM_HZ } from "../v2/render";
import { renderSoundOffline, soundConfigOf, soundForBar, type SoundConfig, type SoundChange } from "../biomeOffline";
import { Biome, randomConfig } from "@/components/projects/instruments/engine/instruments/biomeEngine";
import { ensureAudio, suspendAudio } from "@/components/projects/instruments/engine/instruments/shared";
import type { Engine } from "../engine/algo";
import { V2_PRESETS } from "../v2/presets";
import { attachTips } from "./tips";
import { MOTION_DEFAULTS, motionActive, cameraAt, viewToFrame, type MotionState, type Camera } from "./camera";
import { applyRemix, REMIX, REMIX_KEYS, DEFAULT_KEYS, barSeconds, type MetroState, type BeatInfo } from "./metronome";
import { TeroNetwork, TERO_DEFAULTS, TERO_PRESETS, type TeroParams } from "../engine/teroNetwork";

export function mount(): () => void {
  let __rafId = 0, __stopped = false, __timer = 0;
const rootEl = document.getElementById("root") as HTMLElement;

const canvas = document.getElementById("gl") as HTMLCanvasElement;
const fpsEl = document.getElementById("fps")!;
const fatalEl = document.getElementById("fatal")!;
const algoSel = document.getElementById("algorithm") as HTMLSelectElement;
const versionSel = document.getElementById("version") as HTMLSelectElement;
const blurbEl = document.getElementById("blurb")!;

// Each algorithm is a documented slime-mould model:
//   jones — Jones (2010) agent-based Physarum (2D)
//   mcpm  — Monte Carlo Physarum Machine, Elek/Burchett (2020/22) (3D)
//   tero  — Tero et al. (2010) adaptive transport network
type AlgoId = "jones" | "mcpm" | "tero";
const slimeFamily = (id: AlgoId) => id === "jones" || id === "mcpm";
// Playground 3 is the Jones agent model only, restricted to three signature presets:
// v6 Aurora Veil, v7 Monochrome Drift, and Blue Field (registered just below). The
// registration is local to this page, so Playground 1's version list is untouched.
const EXTRA_PRESETS: Version[] = [
  {
    id: "blue", label: "Blue Field", blurb: "",
    params: {
      ...DEFAULTS,
      agentTexW: 256, sensorAngle: 6.341, sensorDist: 8.739, turnSpeed: 26.023, stepSize: 1.7,
      deposit: 0.09, decay: 0.9052, diffuse: 0.0353, stepsPerFrame: 3, spawn: "random",
      bg: "#04060a", lo: "#0b3a6b", hi: "#7df3ff", intensity: 3, gamma: 0.3,
      displayMode: "palette", species: 1, avoid: 0,
    },
  },
  {
    id: "starseed", label: "Starseed", blurb: "",
    params: {
      ...DEFAULTS,
      agentTexW: 512, sensorAngle: 10, sensorDist: 7, turnSpeed: 23, stepSize: 1.5,
      deposit: 0.04, decay: 0.815, diffuse: 0, stepsPerFrame: 3, intensity: 3.15, gamma: 0.3,
      bg: "#1a1438", lo: "#2a1457", hi: "#a8963e", spawn: "ring", species: 2, avoid: 0,
      mouseFood: 0, foodRadius: 36, displayMode: "rgb", colR: "#e1c45b", colG: "#937a34", colB: "#ffd23d",
    },
  },
  {
    id: "bubblegum", label: "Bubble Gum", blurb: "",
    params: {
      ...DEFAULTS,
      agentTexW: 256, sensorAngle: 26, sensorDist: 24, turnSpeed: 45.383, stepSize: 2.6,
      deposit: 0.5888, decay: 0.899, diffuse: 0.1, stepsPerFrame: 3, intensity: 0.865, gamma: 0.4859,
      bg: "#2b1226", lo: "#5a2490", hi: "#f0a8ec", spawn: "center", species: 3, avoid: 0.28,
      mouseFood: 0, foodRadius: 36, displayMode: "rgb", colR: "#b65e77", colG: "#c7527b", colB: "#f47c94",
    },
  },
];
// V2: the ten presets bred from the five above (./presets.ts), listed after them.
for (const v of [...EXTRA_PRESETS, ...V2_PRESETS]) if (!VERSION_BY_ID[v.id]) { VERSIONS.push(v); VERSION_BY_ID[v.id] = v; }
const ALLOWED_VERSIONS = new Set(["v6", "v7", "blue", "starseed", "bubblegum", ...V2_PRESETS.map((v) => v.id)]);
const versionsFor = (_id: AlgoId) => VERSIONS.filter((v) => ALLOWED_VERSIONS.has(v.id));

interface AutoState { on: boolean; speed: number; jump?: boolean; ms?: number; }
interface Snapshot {
  alg?: AlgoId;
  v: string;
  p?: Partial<Params>;
  ap?: Record<string, any>;
  auto?: { sense: AutoState; trail: AutoState; look: AutoState };
  aauto?: AutoState;
  // V3
  ver?: 3;
  name?: string;
  stage?: StageState;
  sound?: (SoundConfig & { on: boolean; volume: number }) | null;
  exp?: ExportSave;
  metro?: MetroState & { keys: string[] };
  /** Parameters RANDOMISE may change. */
  rand?: string[];
  // V4
  motion?: MotionState;
  pulse?: PulseState;
  touch?: boolean;
}

// ---- the stage ----
type StageShape = "square" | "rectangle" | "circle" | "custom";
interface StageState {
  shape: StageShape;
  /** Rectangle only: "w:h". */
  aspect: string;
  /** Custom only: exact pixels, which are also the export size. */
  width: number;
  height: number;
  /** Simulation size (long edge, px) for square / rectangle / circle. */
  detail: number;
  /** wrap (not for a circle) · walls (bounce, and trails follow the edge) · open (agents walk off and are lost) */
  edges: "wrap" | "walls" | "open";
  /** Circle, or any shape with padding: the colour around the stage. */
  surround: string;
  /** Margin around the shape, in pixels of the exported video. */
  padding: number;
  seed: number;
  lockSeed: boolean;
}
interface ExportSave { size: number; fps: string; seconds: number; quality: number; }
const ASPECTS = ["16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "4:5", "5:4", "21:9", "2:1", "1:2"];
// The simulation's largest size: 6000 px, or less if this GPU says so. At 6000
// the two half-float trail maps alone are ~0.6 GB, and each step touches 36 M
// pixels, so it runs slowly live; a GPU that runs out of memory loses the
// WebGL context, which is caught below and recovered at SAFE_DETAIL.
const SIM_CAP = 6000;
const SAFE_DETAIL = 2048;
const GPU_MAX = (() => {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return SAFE_DETAIL;
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    const n = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, vp[0], vp[1]);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return n;
  } catch { return SAFE_DETAIL; }
})();
const SIM_MAX = Math.min(SIM_CAP, GPU_MAX);
const newSeed = () => Math.floor(Math.random() * 1e9);
const stage: StageState = {
  shape: "square", aspect: "16:9", width: 1920, height: 1080, detail: 1024,
  edges: "wrap", surround: "#000000", padding: 0, seed: newSeed(), lockSeed: false,
};
// export settings live up here: padding is in video pixels, so the stage's
// frame depends on the export size before the engine is built
const exportState: ExportSave = { size: 1080, fps: "30", seconds: 8, quality: 60 };
const evenFloor = (n: number) => Math.max(2, Math.floor(n / 2) * 2);
/** w/h of the stage. */
function stageAspect(): number {
  if (stage.shape === "rectangle") { const [a, b] = stage.aspect.split(":").map(Number); return a / b; }
  if (stage.shape === "custom") return stage.width / stage.height;
  return 1;
}
/** Long edge `long` at the stage's aspect. */
function dimsAt(long: number): { w: number; h: number } {
  const a = stageAspect();
  return a >= 1 ? { w: evenFloor(long), h: evenFloor(long / a) } : { w: evenFloor(long * a), h: evenFloor(long) };
}
/**
 * Padding is in pixels of the exported VIDEO, so "40" is 40 px in the file.
 * The frame is the stage plus that margin on every side:
 *   · custom: the frame IS width × height, and the stage is inset by the padding;
 *   · otherwise: the frame's long edge is the export size, and the stage (in the
 *     chosen shape) fills it less the padding.
 * The simulation runs on the stage only, scaled to `detail` (or the custom
 * stage's own size, up to SIM_MAX); the padding is scaled by the same factor
 * for the canvas, so the live view is the video's layout.
 */
function frameOut(): { W: number; H: number; sw: number; sh: number; P: number } {
  if (stage.shape === "custom") {
    const W = stage.width, H = stage.height;
    const P = Math.max(0, Math.min(stage.padding, Math.floor(Math.min(W, H) / 2) - 16));
    return { W, H, sw: evenFloor(W - 2 * P), sh: evenFloor(H - 2 * P), P };
  }
  const L = exportState.size;
  const P = Math.max(0, Math.min(stage.padding, Math.floor(L / 2) - 16));
  const { w, h } = dimsAt(L - 2 * P);
  return { W: w + 2 * P, H: h + 2 * P, sw: w, sh: h, P };
}
function simDims(): { w: number; h: number; pad: number } {
  const f = frameOut();
  const long = Math.max(f.sw, f.sh);
  const target = stage.shape === "custom" ? Math.min(SIM_MAX, long) : Math.min(SIM_MAX, stage.detail);
  // the canvas (stage + padding) must also fit the GPU's limits
  const k = Math.min(target / long, GPU_MAX / (long + 2 * f.P));
  return { w: evenFloor(f.sw * k), h: evenFloor(f.sh * k), pad: Math.round(f.P * k) };
}
function stageSpec(): StageSpec {
  const { w, h, pad } = simDims();
  return { w, h, pad, edge: stage.edges, shape: stage.shape === "circle" ? "circle" : "rect", surround: stage.surround, seed: stage.seed };
}
/** After a size or padding change: re-pad the canvas, or rebuild if the stage itself changed. */
function syncPadding() {
  const d = simDims();
  const cur = engine as Physarum;
  if (canvas.width - 2 * (cur.pad ?? 0) === d.w && canvas.height - 2 * (cur.pad ?? 0) === d.h && cur.setPadding) cur.setPadding(d.pad);
  else applyStage();
  showStageControls();
  showEstimate();
}

// ---- saved presets (shared with everyone through the server: ../sharedPresets) ----
const readSaved = () => Shared.readSaved<Snapshot>();

// UTF-8 safe (a preset name with "·" or an emoji broke plain btoa); old latin-1 links still decode
const encode = (s: Snapshot) => {
  const b = new TextEncoder().encode(JSON.stringify(s));
  let bin = "";
  for (let i = 0; i < b.length; i += 8192) bin += String.fromCharCode(...b.subarray(i, i + 8192));
  return encodeURIComponent(btoa(bin));
};
const decode = (str: string): Snapshot => {
  const bin = atob(decodeURIComponent(str));
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))); }
  catch { return JSON.parse(bin); }
};

let suppressHash = false;
function setHash(h: string) { suppressHash = true; location.hash = h; }
const setVis = (folder: GUI, vis: boolean) => { folder.domElement.style.display = vis ? "" : "none"; };

// ---- initial state ----
const simRes = 1024;
let initSnap: Snapshot | null = null;
const hash = location.hash.replace("#", "");
if (hash.startsWith("s=")) { try { initSnap = decode(hash.slice(2)); } catch { /* ignore */ } }
const lastId = localStorage.getItem("p3v4-version");
// a saved preset reopens exactly as it was saved
if (!initSnap && lastId?.startsWith("u-")) initSnap = readSaved().find((x) => x.id === lastId)?.snap ?? null;
if (initSnap?.stage) Object.assign(stage, { padding: 0 }, initSnap.stage);
if (initSnap?.exp) Object.assign(exportState, initSnap.exp);
const wantId = initSnap?.v || hash || lastId || HERO_VERSION_ID;
const startId = ALLOWED_VERSIONS.has(wantId) ? wantId : HERO_VERSION_ID;
let current: Version = VERSION_BY_ID[startId] ?? VERSION_BY_ID[HERO_VERSION_ID];
let algoId: AlgoId = "jones"; // locked — Jones agent model only
const params: Params = { ...current.params };
// ---- metronome state (the panel is further down) ----
// `home` is your own settings; while the metronome runs, the ticked
// parameters in `params` are remixed around it every bar.
const metro: MetroState = { on: false, bpm: 120, beats: 4, amount: 0.6, glide: 0, soundEveryBar: false };
// ---- what RANDOMISE may touch (🎲 on each row); all of it to start, as before ----
const RAND_KEYS = ["sensorAngle", "sensorDist", "turnSpeed", "stepSize", "avoid", "deposit", "decay", "diffuse",
  "spawn", "displayMode", "intensity", "gamma", "bg", "lo", "hi", "colR", "colG", "colB"];
const randKeys = new Set<string>(RAND_KEYS);
const metroKeys = new Set<string>(DEFAULT_KEYS);
const home: Params = { ...params };
let beatInfo: BeatInfo = { bar: 0, beat: 0 };
/** Your settings, with home values where the metronome is remixing. */
function effectiveParams(): Params {
  const p = { ...params } as Record<string, unknown>;
  if (metro.on) for (const k of metroKeys) p[k] = (home as unknown as Record<string, unknown>)[k];
  return p as unknown as Params;
}
/** After a preset, RANDOMISE, an undo or a loaded file: those are the new home. */
function rebaseHome() { Object.assign(home, params); }

// ---- crash-loop breaker ----
// A stage bigger than SAFE_DETAIL² is flagged in localStorage while it is
// built and cleared after it has run for a few seconds. If the flag is still
// there on the next load, that stage took the GPU down (and Chrome may have
// switched WebGL off for the site), so open at SAFE_DETAIL instead of
// rebuilding it, and crash again, on every reload.
const BIG_KEY = "sma-v3-big-stage";
let crashNote = "";
if (localStorage.getItem(BIG_KEY)) {
  localStorage.removeItem(BIG_KEY);
  const was = stage.shape === "custom" ? Math.max(stage.width, stage.height) : stage.detail;
  if (was > SAFE_DETAIL) {
    if (stage.shape === "custom") {
      const k = SAFE_DETAIL / was;
      stage.width = Math.round((stage.width * k) / 2) * 2; stage.height = Math.round((stage.height * k) / 2) * 2;
    } else stage.detail = SAFE_DETAIL;
    crashNote = `Last time the ${was} px stage stopped the GPU, so this opened at ${SAFE_DETAIL}. `;
    // the saved preset is applied again at the end of start-up: give it the safe size too
    if (initSnap?.stage) Object.assign(initSnap.stage, { detail: stage.detail, width: stage.width, height: stage.height });
  }
}
let bigSince = 0;
function markBigStage() {
  const { w, h } = simDims();
  if (w * h > SAFE_DETAIL * SAFE_DETAIL) { localStorage.setItem(BIG_KEY, String(Date.now())); bigSince = performance.now(); }
  else { localStorage.removeItem(BIG_KEY); bigSince = 0; }
}

let engine: Engine & { seed?: number };
try {
  engine = makeActiveEngine();
} catch (err) {
  fatalEl.style.display = "grid";
  const msg = (err as Error).message;
  fatalEl.textContent = /WebGL2 is not available/.test(msg)
      ? "WebGL is switched off. If this studio worked before, the browser has probably turned WebGL off for this site after the GPU crashed (very large stages can do that). Quit the browser completely (⌘Q) and reopen it; the studio will open at a safe size. chrome://gpu shows whether WebGL is enabled."
      : "Could not start the simulation: " + msg;
  throw err;
}

function makeSlimeEngine(v: Version): Engine {
  if (v.dimension === "3d") return new Cosmic(canvas, simRes, params);
  markBigStage();
  return new Physarum(canvas, stageSpec(), params);
}
function makeActiveEngine(): Engine {
  if (algoId === "tero") return new TeroNetwork(canvas, simRes, teroParams);
  return makeSlimeEngine(current);
}

// ---- controls ----
const gui = new GUI({ title: "Controls", container: document.getElementById("guihost")! });
// the root heading is a static title, not a collapse toggle
{
  const t = gui.domElement.querySelector(":scope > .title") as HTMLElement | null;
  if (t) { t.removeAttribute("tabindex"); t.setAttribute("role", "heading"); t.setAttribute("aria-level", "2"); t.removeAttribute("aria-expanded"); }
  gui.open();
}
const syncGui = () => gui.controllersRecursive().forEach((c) => c.updateDisplay());
const ctl: Record<string, any> = {};
// jump: instead of wandering smoothly, jump to a new random value every `ms`
const autoSense: AutoState = { on: false, speed: 0.3, jump: false, ms: 500 };
const autoTrail: AutoState = { on: false, speed: 0.3, jump: false, ms: 500 };
const autoLook: AutoState = { on: false, speed: 0.25, jump: false, ms: 500 };
const AUTO_RESET = { jump: false, ms: 500 }; // for presets saved before jump existed
/** The jump toggle and its interval, under a folder's auto-random switches. */
function addJump(folder: GUI, st: AutoState) {
  folder.add(st, "jump").name("↻ jump").onChange((v: boolean) => { if (v && !st.on) { st.on = true; syncGui(); } });
  folder.add(st, "ms").name("↻ jump every (ms)").onFinishChange((v: number) => {
    st.ms = Math.max(16, Math.round(Number(v) || 500)); // at least one frame
    syncGui();
  });
}

const fStage = gui.addFolder("Stage");
const stageCtl: Record<string, any> = {};
stageCtl.shape = fStage.add(stage, "shape", ["square", "rectangle", "circle", "custom"]).name("shape").onChange(() => applyStage());
stageCtl.aspect = fStage.add(stage, "aspect", ASPECTS).name("aspect (w:h)").onChange(() => applyStage());
stageCtl.width = fStage.add(stage, "width", 128, MAX_SIDE, 2).name("width (px)").onFinishChange(() => applyStage());
stageCtl.height = fStage.add(stage, "height", 128, MAX_SIDE, 2).name("height (px)").onFinishChange(() => applyStage());
stageCtl.padding = fStage.add(stage, "padding", 0, 1000, 1).name("padding (px)").onFinishChange(() => syncPadding());
stageCtl.detail = fStage.add(stage, "detail", 256, SIM_MAX, 8).name("detail (px)").onFinishChange(() => applyStage());
stageCtl.edges = fStage.add(stage, "edges", ["wrap", "walls", "open"]).name("edges").onChange(() => applyStage());
stageCtl.surround = fStage.addColor(stage, "surround").name("surround / padding").onChange((v: string) => (engine as Physarum).setSurround?.(v));
stageCtl.seed = fStage.add(stage, "seed", 0, 999_999_999, 1).name("seed").onFinishChange(() => { engine.seed = stage.seed; restartSim(false); });
stageCtl.lockSeed = fStage.add(stage, "lockSeed").name("lock seed (replay)");
const stageNote = document.createElement("div");
stageNote.className = "studio-exportnote";
fStage.domElement.querySelector(".children")?.appendChild(stageNote);
// Out of GPU memory: the browser drops the WebGL context. Ask for it back and
// rebuild at a size that fits, instead of leaving a blank canvas.
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  // keep the crash flag: if the page is reloaded now, it opens at a safe size
  localStorage.setItem(BIG_KEY, String(Date.now())); bigSince = 0;
  fatalEl.style.display = "grid";
  fatalEl.textContent = `The GPU ran out of memory at ${simDims().w}×${simDims().h}. Recovering at ${SAFE_DETAIL} px…`;
});
canvas.addEventListener("webglcontextrestored", () => {
  stage.detail = Math.min(stage.detail, SAFE_DETAIL);
  if (stage.shape === "custom" && Math.max(stage.width, stage.height) > SAFE_DETAIL) {
    const k = SAFE_DETAIL / Math.max(stage.width, stage.height);
    stage.width = Math.round(stage.width * k / 2) * 2; stage.height = Math.round(stage.height * k / 2) * 2;
  }
  lastGoodDetail = stage.detail;
  applyStage();
  fatalEl.style.display = "none";
});
function showStageControls() {
  const sh = stage.shape;
  setCtl(stageCtl.aspect, sh === "rectangle");
  setCtl(stageCtl.width, sh === "custom");
  setCtl(stageCtl.height, sh === "custom");
  setCtl(stageCtl.detail, sh !== "custom");
  setCtl(stageCtl.edges, true);
  setCtl(stageCtl.surround, sh === "circle" || stage.padding > 0);
  const f = frameOut();
  const { w, h } = simDims();
  const pad = f.P > 0 ? `Shape ${f.sw}×${f.sh} inside ${f.P} px of padding (${f.W}×${f.H} frame, in video pixels). ` : "";
  const sim = `Simulated at ${w}×${h}. `;
  const where = sh === "circle" ? "the rim" : "the edges";
  const edgeText = stage.edges === "open"
    ? `Open: agents that cross ${where} are gone for good, so the population thins from the outside in (RESTART refills it).`
    : stage.edges === "walls" || sh === "circle"
      ? `Walls: agents bounce off ${where}, and trails run along ${sh === "circle" ? "it" : "them"}.${sh === "circle" && stage.edges === "wrap" ? " (A circle cannot wrap, so it has walls.)" : ""}`
      : "Wrap: what leaves one side comes back on the other.";
  stageNote.textContent = crashNote + pad + sim + edgeText;
}
function setCtl(c: any, vis: boolean) { c.domElement.style.display = vis ? "" : "none"; }
/** Rebuild the simulation at the stage's size and shape, and restart it. */
let lastGoodDetail = Math.min(stage.detail, SAFE_DETAIL);
function applyStage() {
  crashNote = "";
  if (stage.shape === "custom") {
    const fit = fitPlayable(stage.width, stage.height);
    stage.width = fit.width; stage.height = fit.height;
  }
  try {
    rebuildEngine();
    lastGoodDetail = stage.detail;
  } catch (err) {
    // the GPU refused this size (an incomplete framebuffer): back to the last one that worked
    console.error("stage too large for this GPU", err);
    stage.detail = lastGoodDetail;
    rebuildEngine();
    stageNote.textContent = `This GPU could not allocate that stage; back to ${lastGoodDetail} px. ` + stageNote.textContent;
  }
  restartSim(false);
  showStageControls();
  showEstimate();
  showPerf();
  showMotionNote();
  syncGui();
}

// ---- metronome ----
// ---- MOTION: a camera over the stage ----
const motion: MotionState = { ...MOTION_DEFAULTS };
let lastCam: Camera | null = null;
let camTile = false;
const fMotion = gui.addFolder("Motion");
fMotion.add(motion, "on").name("motion on");
fMotion.add({ reset: () => { Object.assign(motion, MOTION_DEFAULTS, { on: motion.on }); syncGui(); commitHistory(); } }, "reset").name("⟲ reset motion");
fMotion.add(motion, "rotate", -180, 180, 1).name("rotate (°)");
fMotion.add(motion, "spin", -180, 180, 0.5).name("rotate speed (°/s)");
fMotion.add(motion, "dive", 0, 50, 0.5).name("dive in, endless (%/s)");
fMotion.add(motion, "zoom", 0.25, 8, 0.01).name("zoom (×)");
fMotion.add(motion, "zoomDepth", 0, 3, 0.01).name("zoom in/out (octaves)");
fMotion.add(motion, "zoomSpeed", 0, 2, 0.01).name("zoom speed (cycles/s)");
fMotion.add(motion, "dolly", 0.2, 4, 0.01).name("dolly (distance)");
fMotion.add(motion, "dollyDepth", 0, 2, 0.01).name("dolly push/pull");
fMotion.add(motion, "dollySpeed", 0, 2, 0.01).name("dolly speed (cycles/s)");
fMotion.add(motion, "vertigo").name("dolly zoom (vertigo)");
fMotion.add(motion, "panX", -1, 1, 0.005).name("pan X (frames/s)");
fMotion.add(motion, "panY", -1, 1, 0.005).name("pan Y (frames/s)");
fMotion.add(motion, "tiltX", -80, 80, 0.5).name("tilt X (°)");
fMotion.add(motion, "tiltY", -80, 80, 0.5).name("tilt Y (°)");
fMotion.add(motion, "tiltSwing", 0, 60, 0.5).name("tilt wobble (°)");
fMotion.add(motion, "tiltSpeed", 0, 2, 0.01).name("tilt speed (cycles/s)");
fMotion.add(motion, "skewX", -1.5, 1.5, 0.01).name("skew X");
fMotion.add(motion, "skewY", -1.5, 1.5, 0.01).name("skew Y");
fMotion.add(motion, "skewSwing", 0, 1, 0.01).name("skew wobble");
fMotion.add(motion, "skewSpeed", 0, 2, 0.01).name("skew speed (cycles/s)");
fMotion.add(motion, "outside", { "auto": "auto", "tile the frame": "tile", "flat colour": "colour" }).name("beyond the frame");
const motionNote = document.createElement("div");
motionNote.className = "studio-exportnote";
fMotion.domElement.querySelector(".children")?.appendChild(motionNote);
function showMotionNote() {
  const supported = !!(engine as Physarum).setCamera;
  motionNote.textContent = !supported
    ? "Motion moves the 2D stage; this preset runs the 3D or Tero engine, which has no camera here."
    : motion.on
      ? "The camera moves over the finished frame; the simulation itself is untouched. Every motion follows the run's clock, so STOP freezes it, RESTART rewinds it, and exports replay it exactly."
      : "Switch motion on to move a camera over the stage.";
}
fMotion.onChange(() => showMotionNote());
/** The camera at run time t, handed to the engine (or none, when nothing moves). */
function applyMotion(t: number) {
  const e = engine as Physarum;
  if (!e.setCamera) return;
  e.setDive(motion.on ? motion.dive / 100 : 0);
  if (!motionActive(motion)) { if (lastCam) { e.setCamera(null, false); lastCam = null; } return; }
  const aspect = canvas.width / canvas.height;
  camTile = motion.outside === "tile" || (motion.outside === "auto" && stage.edges === "wrap" && stage.shape !== "circle" && !(stage.padding > 0));
  lastCam = cameraAt(t, motion, aspect);
  e.setCamera(lastCam, camTile);
}

// ---- GPU use ----
// A page cannot reserve a slice of the GPU, but it can leave it idle: after a
// frame, wait for the GPU to finish (gl.finish), time the frame, then hold off
// for work × (1/share − 1) so the studio uses about `share` of the GPU. "auto"
// takes less as the stage gets bigger. Kept per machine, not in presets.
const GPU_OPTIONS = ["auto", "25%", "50%", "75%", "100%"];
const perf = { gpu: localStorage.getItem("sma-v3-gpu") ?? "auto" };
if (!GPU_OPTIONS.includes(perf.gpu)) perf.gpu = "auto";
function gpuShare(): number {
  if (perf.gpu !== "auto") return parseInt(perf.gpu, 10) / 100;
  const { w, h } = simDims();
  const mp = (w * h) / 1e6; // megapixels per step
  return mp <= 1.2 ? 1 : mp <= 4.5 ? 0.6 : mp <= 12 ? 0.4 : 0.3;
}
const fPerf = gui.addFolder("GPU");
fPerf.add(perf, "gpu", GPU_OPTIONS).name("GPU use").onChange((v: string) => { localStorage.setItem("sma-v3-gpu", v); showPerf(); });
const perfNote = document.createElement("div");
perfNote.className = "studio-exportnote";
fPerf.domElement.querySelector(".children")?.appendChild(perfNote);
function showPerf() {
  const sh = gpuShare();
  perfNote.textContent = sh >= 1
    ? "Full speed: the studio takes as much of the GPU as it can get."
    : `About ${Math.round(sh * 100)}% of the GPU${perf.gpu === "auto" ? " (auto, for this stage size)" : ""}: it idles the rest of the time, so other apps stay responsive. The live view and exports run correspondingly slower; the result is the same.`;
}
/** Wait out the idle part of the GPU budget after a frame that took `workMs`. */
function gpuRest(workMs: number): Promise<void> {
  const sh = gpuShare();
  const idle = sh >= 1 ? 0 : workMs * (1 / sh - 1);
  return new Promise((r) => setTimeout(r, Math.min(5000, idle)));
}
const glOf = () => (engine as unknown as { gl?: WebGL2RenderingContext }).gl;

const fMetro = gui.addFolder("Metronome");
const metroCtl: Record<string, any> = {};
metroCtl.on = fMetro.add(metro, "on").name("♩ metronome").onChange((on: boolean) => {
  if (on) { rebaseHome(); }
  else { for (const k of metroKeys) (params as unknown as Record<string, unknown>)[k] = (home as unknown as Record<string, unknown>)[k]; engine.setParams(params); syncGui(); }
  showBeat();
});
metroCtl.bpm = fMetro.add(metro, "bpm", 20, 300, 1).name("bpm");
metroCtl.beats = fMetro.add(metro, "beats", 1, 32, 1).name("bar length (beats)");
metroCtl.amount = fMetro.add(metro, "amount", 0, 1, 0.01).name("remix amount");
metroCtl.glide = fMetro.add(metro, "glide", 0, 1, 0.01).name("glide");
const metroActions = {
  keep: () => { for (const k of metroKeys) (home as unknown as Record<string, unknown>)[k] = (params as unknown as Record<string, unknown>)[k]; commitHistory(); },
  all: () => { for (const r of REMIX) metroKeys.add(r.k); syncTicks(); commitHistory(); },
  none: () => { for (const k of [...metroKeys]) setTick(k, false); syncTicks(); commitHistory(); },
};
fMetro.add(metroActions, "keep").name("keep this remix as my settings");
fMetro.add(metroActions, "all").name("tick every parameter ♩");
fMetro.add(metroActions, "none").name("untick all");
const metroNote = document.createElement("div");
metroNote.className = "studio-exportnote";
fMetro.domElement.querySelector(".children")?.appendChild(metroNote);
const showMetroNote = () => {
  const bs = barSeconds(metro);
  metroNote.textContent = `A remix every ${metro.beats} beat${metro.beats === 1 ? "" : "s"} at ${metro.bpm} bpm = every ${bs < 10 ? bs.toFixed(2) : bs.toFixed(1)} s. Tick ♩ beside a parameter to include it (${metroKeys.size} ticked). Exports replay the same remixes${metro.soundEveryBar ? ", and a new soundscape lands on every bar" : ""}.`;
};
// folder-level, so it does not replace the controls' own handlers (lil-gui keeps one per control)
fMetro.onChange(() => showMetroNote());
// the ♩ tick boxes on each remixable parameter (made after the whole panel exists)
const ticks = new Map<string, { set: (v: boolean) => void }>();
const randTicks = new Map<string, { set: (v: boolean) => void }>();
function setTick(k: string, on: boolean) {
  if (on) metroKeys.add(k);
  else {
    metroKeys.delete(k);
    // let go of it: back to your value
    if (metro.on) { (params as unknown as Record<string, unknown>)[k] = (home as unknown as Record<string, unknown>)[k]; engine.setParams(params); }
  }
}
function syncTicks() {
  for (const [k, f] of ticks) f.set(metroKeys.has(k));
  for (const [k, f] of randTicks) f.set(randKeys.has(k));
  showMetroNote(); syncGui();
}

const fSense = gui.addFolder("Sensing");
fSense.add(autoSense, "on").name("↻ auto-random");
fSense.add(autoSense, "speed", 0, 1, 0.01).name("↻ speed");
addJump(fSense, autoSense);
ctl.sensorAngle = fSense.add(params, "sensorAngle", 1, 90, 1).name("sensor angle°");
ctl.sensorDist = fSense.add(params, "sensorDist", 1, 40, 0.5).name("sensor dist");
ctl.turnSpeed = fSense.add(params, "turnSpeed", 1, 90, 1).name("turn speed°");
ctl.stepSize = fSense.add(params, "stepSize", 0.2, 4, 0.1).name("step size");
ctl.avoid = fSense.add(params, "avoid", 0, 1, 0.01).name("species avoid");

const fTrail = gui.addFolder("Trail");
fTrail.add(autoTrail, "on").name("↻ auto-random");
fTrail.add(autoTrail, "speed", 0, 1, 0.01).name("↻ speed");
addJump(fTrail, autoTrail);
ctl.deposit = fTrail.add(params, "deposit", 0.01, 1, 0.01).name("deposit");
ctl.decay = fTrail.add(params, "decay", 0.7, 0.999, 0.001).name("decay");
ctl.diffuse = fTrail.add(params, "diffuse", 0, 1, 0.01).name("diffuse");
fTrail.add(params, "stepsPerFrame", 1, 23, 1).name("sim speed");

const fLook = gui.addFolder("Look");
fLook.add(autoLook, "on").name("↻ auto-random");
fLook.add(autoLook, "speed", 0, 1, 0.01).name("↻ speed");
addJump(fLook, autoLook);
fLook.add(params, "displayMode", { palette: "palette", rgb: "rgb", monochrome: "mono", greyscale: "grey", yellows: "yellows", sepia: "sepia", neon: "neon" }).name("color mode");
ctl.bg = fLook.addColor(params, "bg").name("background");
ctl.lo = fLook.addColor(params, "lo").name("low / far");
ctl.hi = fLook.addColor(params, "hi").name("high / near");
ctl.colR = fLook.addColor(params, "colR").name("species 1");
ctl.colG = fLook.addColor(params, "colG").name("species 2");
ctl.colB = fLook.addColor(params, "colB").name("species 3");
ctl.intensity = fLook.add(params, "intensity", 0.2, 4, 0.05).name("intensity");
ctl.gamma = fLook.add(params, "gamma", 0.3, 2.5, 0.05).name("gamma");

const fFood = gui.addFolder("Touch (cursor)");
// the cursor's scent can be switched off, so a mouse crossing the stage leaves the run alone
const touch = { on: false }; // off by default: a mouse crossing the stage leaves the run alone
fFood.add(touch, "on").name("touch on").onChange((on: boolean) => { if (!on) engine.setMouse?.(0, 0, false); });
fFood.add(params, "mouseFood", 0, 1.5, 0.05).name("strength");
fFood.add(params, "foodRadius", 8, 120, 1).name("radius");

const fAgents = gui.addFolder("Agents");
const AGENT_OPTIONS: Record<string, number> = { "256K": 512, "1M": 1024, "4M": 2048 };
const agentState = { count: "1M" };
function rebuildAgentSelect() {
  const m = Object.entries(AGENT_OPTIONS).find(([, w]) => w === params.agentTexW);
  agentState.count = m ? m[0] : "1M";
}
rebuildAgentSelect();
fAgents.add(agentState, "count", Object.keys(AGENT_OPTIONS)).name("count").onChange((val: string) => {
  params.agentTexW = AGENT_OPTIONS[val];
  engine.setParams(params);
});
fAgents.add(params, "species", { "1": 1, "2": 2, "3": 3 }).name("species").onChange((v: string) => {
  params.species = Number(v);
  engine.setParams(params);
});
const SPAWNS = ["center", "ring", "ringOut", "random", "horizon", "top", "bottom"] as const;
fAgents.add(params, "spawn", { center: "center", ring: "ring", "ring out": "ringOut", random: "random", horizon: "horizon", "top down": "top", "bottom up": "bottom" }).name("spawn").onChange(() => engine.setParams(params));
// Pulse: every interval (or every metronome bar), a share of the agents is
// picked up and spawned again over the running network. On the run's clock
// and seeded, so an export pulses at the same moments in the same places.
const pulse = { pulse: false, pulseStrength: 0.25, pulseMs: 2000, pulseSync: false, pulseRandom: false };
type PulseState = typeof pulse;
const PULSE_DEFAULTS: PulseState = { ...pulse };
fAgents.add(pulse, "pulse").name("pulse");
fAgents.add(pulse, "pulseStrength", 0.01, 1, 0.01).name("pulse strength");
const pulseMsCtl = fAgents.add(pulse, "pulseMs", 50, 20000, 10).name("pulse interval (ms)");
fAgents.add(pulse, "pulseSync").name("sync to metronome bar").onChange(() => setCtl(pulseMsCtl, !pulse.pulseSync));
fAgents.add(pulse, "pulseRandom").name("random spawn each pulse");

// ---- Tero adaptive network controls ----
const teroParams: TeroParams = { ...TERO_DEFAULTS };
const teroCtl: Record<string, any> = {};
const teroAuto = { on: false, speed: 0.3 };
const fTero = gui.addFolder("Tero Network");
fTero.add(teroAuto, "on").name("↻ auto-random");
fTero.add(teroAuto, "speed", 0, 1, 0.01).name("↻ speed");
teroCtl.mu = fTero.add(teroParams, "mu", 1, 3, 0.05).name("flux exponent μ");
teroCtl.dt = fTero.add(teroParams, "dt", 0.02, 0.4, 0.01).name("adapt rate");
teroCtl.iters = fTero.add(teroParams, "iters", 4, 60, 1).name("solver iters");
teroCtl.foods = fTero.add(teroParams, "foods", 2, 30, 1).name("food sources");
teroCtl.bg = fTero.addColor(teroParams, "bg").name("background");
teroCtl.lo = fTero.addColor(teroParams, "lo").name("low color");
teroCtl.hi = fTero.addColor(teroParams, "hi").name("high color");
teroCtl.intensity = fTero.add(teroParams, "intensity", 0.3, 3, 0.05).name("intensity");

interface AutoSpec { k: string; min?: number; max?: number; color?: boolean; s?: number; l?: number; }
interface Desc {
  id: AlgoId; params: any; defaults: any; ctl: Record<string, any>;
  autoState: { on: boolean; speed: number }; autoSpecs: AutoSpec[];
  reactive: [string, number, number][]; reactiveTargets: Record<string, number>;
  presets: { id: string; label: string; blurb: string; params: Record<string, any> }[]; presetId: string; folder: GUI;
}
const teroDesc: Desc = {
  id: "tero", params: teroParams, defaults: TERO_DEFAULTS, ctl: teroCtl, autoState: teroAuto, folder: fTero,
  autoSpecs: [
    { k: "mu", min: 1, max: 2.6 }, { k: "dt", min: 0.08, max: 0.3 },
    { k: "bg", color: true, s: 0.5, l: 0.05 }, { k: "lo", color: true, s: 0.7, l: 0.3 }, { k: "hi", color: true, s: 0.85, l: 0.62 },
  ],
  reactive: [["mu", 1, 2.6], ["dt", 0.08, 0.3]], reactiveTargets: {},
  presets: TERO_PRESETS, presetId: TERO_PRESETS[0].id,
};

// ---- biome soundscape (in the controls panel, where sonification was) ----
// A living generative soundscape; when it's playing, its audio is mixed into the
// video export. Lives as a lil-gui folder like the old sonification controls.
// The voice you hear (and the one the controls edit). A change of soundscape is
// a CROSSFADE between two voices, not Biome.apply() on one: apply rebuilds a
// strand's oscillators the moment its pitch changes, so only the levels would
// glide. The new voice fades in while the old one fades out, equal power, over
// the metronome's glide (glide × bar length), and the old one is then torn down.
let biome = new Biome();
const faderOf = new WeakMap<Biome, GainNode>();
const fadingOut = new Set<Biome>();
/** Seconds a soundscape change takes: the metronome's glide, as a share of its bar. */
const soundGlide = () => metro.glide * barSeconds(metro);
/** Equal-power ramp of a voice's fader from where it is now, in or out, over `dur` s. */
function rampFader(g: GainNode, dir: "in" | "out", dur: number, at?: number) {
  const p = g.gain, now = g.context.currentTime;
  const t0 = Math.max(now, at ?? now);
  // a fade booked ahead (on the bar) starts from rest: the old voice full, the new one silent
  const v0 = t0 > now + 0.005 ? (dir === "in" ? 0 : 1) : p.value;
  p.cancelAndHoldAtTime(t0); // truncates a crossfade still in progress, so a new curve can start then
  if (dur < 0.02) { p.setValueAtTime(dir === "in" ? 1 : 0, t0); return; }
  const n = 64, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * Math.PI / 2;
    c[i] = dir === "in" ? v0 + (1 - v0) * Math.sin(x) : v0 * Math.cos(x);
  }
  p.setValueCurveAtTime(c, t0, dur);
}
/** Stop every node of a voice (Biome has no dispose; its graph is reached on purpose). */
function killVoice(b: Biome) {
  fadingOut.delete(b);
  b.setGrowing(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = b as any;
  if (!a.started) return;
  for (const st of a.nodes ?? []) {
    for (const n of st.sources) { try { n.stop?.(); } catch { /* already */ } try { n.disconnect(); } catch { /* already */ } }
    try { st.breathLfo.stop(); st.panner.disconnect(); } catch { /* already */ }
  }
  try { a.masterBreathLfo.stop(); a.comp.disconnect(); } catch { /* already */ }
  faderOf.get(b)?.disconnect();
}
/** A new voice playing `cfg`, silent behind its own fader. */
async function newVoice(cfg: Omit<SoundChange, "at">): Promise<Biome> {
  const b = new Biome();
  b.apply(cfg.strands, cfg.master); // before start(): the strands are built as they are, not rebuilt
  b.setPalette(cfg.palette);
  await b.start();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const comp = (b as any).comp as DynamicsCompressorNode;
  const fader = comp.context.createGain();
  fader.gain.value = 0;
  comp.disconnect(); comp.connect(fader); fader.connect(comp.context.destination);
  faderOf.set(b, fader);
  return b;
}
/** Crossfade from the voice playing now (if any) to `cfg`. */
/** At glide 0 the picture cuts; the sound still takes 30 ms, or the cut clicks. */
const DECLICK = 0.03;
/** Bumped by every STOP: a voice still being built when it changes is thrown away, not played. */
let soundGen = 0;
async function crossTo(cfg: Omit<SoundChange, "at">, minDur = 0, at?: number): Promise<boolean> {
  const gen = soundGen;
  const nb = await newVoice(cfg);
  if (gen !== soundGen) { killVoice(nb); return false; } // stopped while it was loading
  const dur = Math.max(minDur, DECLICK, soundGlide());
  const old = biome;
  biome = nb;
  nb.setGrowing(soundState.grow);
  rampFader(faderOf.get(nb)!, "in", dur, at);
  if (biomeOn && faderOf.has(old)) {
    old.setGrowing(false);
    fadingOut.add(old);
    rampFader(faderOf.get(old)!, "out", dur, at);
    const lead = at !== undefined && biomeCtx ? Math.max(0, at - biomeCtx.currentTime) : 0;
    setTimeout(() => killVoice(old), (lead + dur) * 1000 + 250);
  } else killVoice(old); // silent already (stopped, or never started)
  return true;
}
let biomeOn = false;
let biomeCtx: AudioContext | null = null;
/** `on` is the sound switch: what you want, kept through STOP, renders and presets. */
const soundState = { on: false, volume: 0.7, grow: false };
const fSound = gui.addFolder("Soundscape");
/** The soundscape to save: the live one, or the last one played, or one loaded and not yet started. */
let soundCfg: (SoundConfig & { volume: number }) | null = null;
/** The soundscape bar 0 starts from when it changes every bar (the one you chose). */
let soundHome: SoundConfig | null = null;
let liveSoundBar = -1;
/** The last bar whose soundscape change is booked on the audio clock. */
let schedBar = -1;
/**
 * Book the next bar's crossfade on the AUDIO clock, ahead of time, so it
 * starts exactly on the bar with the visual glide. Triggered from the render
 * loop it would start up to a frame late, and a heavy stage runs at a few
 * frames a second. Booked as soon as the bar before it starts.
 */
function scheduleSoundBar(frameSec: number) {
  if (!(metro.on && metro.soundEveryBar && biomeOn && playing && soundHome && biomeCtx)) return;
  // the run's clock NOW (not the frame's start: a heavy frame has used some of it)
  const tNow = performance.now() / 1000 - liveT0;
  const bs = barSeconds(metro);
  const next = Math.floor(Math.max(0, tNow) / bs) + 1;
  if (next <= schedBar) return;
  const lead = next * bs - tNow;
  if (lead > Math.max(bs, 0.5, 3 * frameSec)) return; // a whole bar ahead: no frame gap can miss it
  schedBar = next;
  // the bar's moment on the audio clock, through the context's own clock pairing
  const ts = biomeCtx.getOutputTimestamp?.();
  const at = ts && ts.contextTime !== undefined && ts.performanceTime
    ? ts.contextTime + ((next * bs + liveT0) * 1000 - ts.performanceTime) / 1000
    : biomeCtx.currentTime + lead;
  void crossTo(soundForBar(stage.seed, next, soundState.volume), 0, at);
}
/** A start in progress (the voice is loading): STOP must catch it too. */
let soundStarting = false;
let suspendTimer = 0;
async function startSound(cfg?: SoundConfig): Promise<void> {
  // a STOP just before may still have the audio's suspend pending: cancel it, and
  // resume regardless of the state the context reports ("running" while a suspend is in flight)
  clearTimeout(suspendTimer);
  soundStarting = true;
  const gen = soundGen;
  biomeCtx = await ensureAudio();
  await biomeCtx.resume().catch(() => undefined);
  if (gen !== soundGen) return; // stopped meanwhile
  if (cfg) {
    soundState.volume = cfg.master.volume;
    soundState.grow = cfg.grow;
  }
  const r = cfg ? null : randomConfig();
  // every strand, exactly, enabled or not; from silence it still fades in (at least 0.25 s, no click)
  const ok = await crossTo(cfg ?? { strands: r!.strands, master: { ...r!.master, volume: soundState.volume }, palette: r!.palette }, biomeOn ? 0 : 0.25);
  if (!ok || gen !== soundGen) return; // stopped while it loaded
  soundStarting = false;
  if (biomeCtx.state !== "running") await biomeCtx.resume().catch(() => undefined);
  biomeOn = true;
  soundHome = soundConfigOf(biome, soundState.grow);
  liveSoundBar = beatInfo.bar; // a hand-picked soundscape holds until the next bar
  soundState.on = true;
  syncGui();
}
/** Live: a new soundscape on each bar (bar 0 is yours), the same ones the export renders. */
function soundOnBar(bar: number) {
  if (!biomeOn || !soundHome) return;
  const cfg = bar <= 0
    ? { strands: soundHome.strands, master: { ...soundHome.master, volume: soundState.volume }, palette: soundHome.palette }
    : soundForBar(stage.seed, bar, soundState.volume);
  void crossTo(cfg);
}
function stopSound() {
  if (!biomeOn && !soundStarting) return;
  soundGen++; // any voice still loading (a start, a bar booked ahead) is dropped when it arrives
  if (biomeOn) soundCfg = { ...soundConfigOf(biome, soundState.grow), volume: soundState.volume };
  soundStarting = false;
  biome.setMuted(true);
  biome.setGrowing(false);
  for (const b of [...fadingOut]) killVoice(b); // a crossfade in progress stops with it
  biomeOn = false;
  clearTimeout(suspendTimer);
  suspendTimer = window.setTimeout(() => { if (!biomeOn && !soundStarting) suspendAudio(); }, 240);
}
/** Make the audio match the switch: on and playing → sounding; otherwise silent. */
function syncSound() {
  if (soundState.on && playing && !exporting) {
    if (biomeOn || soundStarting) return;
    const home = soundHome; // resuming a per-bar soundscape must not make it the new home
    void startSound(soundCfg ?? undefined).then(() => { if (home && metro.on && metro.soundEveryBar) soundHome = home; });
  } else if (biomeOn || soundStarting) stopSound();
}
// a saved preset with sound on can only start once you touch the page (browser rule)
window.addEventListener("pointerdown", () => { if (soundState.on && playing && !biomeOn && !soundStarting) syncSound(); }, { capture: true });
const rollBiome = () => startSound();
const soundChk = fSound.add(soundState, "on").name("🔊 sound").onChange(() => syncSound());
fSound.add({ randomise: () => rollBiome() }, "randomise").name("⟲ new soundscape");
fSound.add(metro, "soundEveryBar").name("⟲ new soundscape every bar").onChange(() => { liveSoundBar = -1; schedBar = -1; showMetroNote(); });
fSound.add(soundState, "grow").name("❀ grow").onChange((g: boolean) => { if (biomeOn) biome.setGrowing(g); });
fSound.add(soundState, "volume", 0, 1, 0.01).name("volume").onChange((v: number) => biome.setMaster({ volume: v }));
// The export renders the soundscape offline from its exact current state.
function soundtrack() {
  // the switch decides, not whether it is sounding now (STOP silences it, the render still has it)
  if (!soundState.on) return null;
  const cur: SoundConfig | null = biomeOn ? soundConfigOf(biome, soundState.grow) : soundCfg;
  const home0 = soundHome ?? cur;
  if (!home0) return null;
  if (metro.on && metro.soundEveryBar) {
    // bar 0 is your soundscape, then the same per-bar soundscapes as live, at the bar times
    const base = { ...home0, master: { ...home0.master, volume: soundState.volume }, grow: soundState.grow };
    const seed = stage.seed, bs = barSeconds(metro), vol = soundState.volume, glide = soundGlide();
    return (seconds: number) => {
      const changes: SoundChange[] = [];
      for (let n = 1; n * bs < seconds; n++) changes.push({ at: n * bs, ...soundForBar(seed, n, vol) });
      return renderSoundOffline(base, seconds, 48000, changes, glide);
    };
  }
  const cfg = { ...cur!, master: { ...cur!.master, volume: soundState.volume }, grow: soundState.grow };
  return (seconds: number) => renderSoundOffline(cfg, seconds);
}

// ---- video export ----
let exporting = false;
const fExport = gui.addFolder("Export");
/** The video's size: the stage's shape at `size` on the long edge, or a custom
 *  stage's own pixels; always brought inside what plays (render.ts). */
function exportDims(): { width: number; height: number; clamped: boolean } {
  const f = frameOut();
  return fitPlayable(f.W, f.H);
}
// padding is in video pixels, so a new size re-pads the canvas
const sizeCtl = fExport.add(exportState, "size", 128, MAX_SIDE, 2).name("size (long edge px)").onChange(() => showEstimate()).onFinishChange(() => syncPadding());
fExport.add(exportState, "fps", ["24", "30", "60"]).name("frame rate");
// any length, typed in seconds (no slider, no cap): long clips take long to render and the
// whole file is held in memory until it is saved, so the estimate below says how big it will be
fExport.add(exportState, "seconds").min(1).step(1).name("duration (s)").onChange(() => showEstimate()).onFinishChange((v: number) => {
  exportState.seconds = Math.max(1, Math.round(Number(v) || 1)); showEstimate(); syncGui();
});
fExport.add(exportState, "quality", 1, 100, 1).name("quality").onChange(() => showEstimate());
const recBtn = fExport.add({ rec: recordVideo }, "rec").name("● render video");
const exportNote = document.createElement("div");
exportNote.className = "studio-exportnote";
const exportEst = document.createElement("div");
exportEst.className = "studio-exportnote";
exportNote.textContent = "MP4 (H.264) in the stage's shape, up to 4096 a side and 8.9 megapixels a frame (2984×2984 square, 3840×2160): beyond that most players cannot open it. Rendered frame by frame from the start of the current run (same seed), not recorded from the screen. Sound, if on, is rendered offline from the soundscape's current settings and starts with the clip.";
fExport.domElement.querySelector(".children")?.append(exportEst, exportNote);
function showEstimate() {
  const d = exportDims();
  const spec = { width: d.width, height: d.height, fps: Number(exportState.fps), quality: exportState.quality };
  const bps = bitrateFor(spec);
  const mb = (bps * exportState.seconds) / 8 / 1e6;
  const sim = simDims();
  const f = frameOut();
  const up = Math.max(f.sw, f.sh) > Math.max(sim.w, sim.h) ? ` The stage is upscaled from the ${sim.w}×${sim.h} simulation.` : "";
  const fit = d.clamped ? " Brought down to the largest of this shape that plays." : "";
  setCtl(sizeCtl, stage.shape !== "custom");
  const secs = exportState.seconds;
  const len = secs >= 60 ? ` · ${Math.floor(secs / 60)} min${secs % 60 ? ` ${secs % 60} s` : ""}` : "";
  // the finished file (and the soundtrack, rendered whole) sit in memory until saved
  const big = mb > 1500 ? " Very large: the browser holds the whole file in memory while it renders, and may run out. A lower quality or size keeps it smaller." : "";
  exportEst.textContent = `${d.width}×${d.height}${len} · ≈ ${(bps / 1e6).toFixed(bps < 1e7 ? 1 : 0)} Mb/s · about ${mb < 10 ? mb.toFixed(1) : mb < 1000 ? Math.round(mb) + "" : (mb / 1000).toFixed(1) + " G"}${mb >= 1000 ? "B" : " MB"}.${fit}${up}${big}`;
}
for (const c of fExport.controllers) if (c.property === "fps") c.onChange(showEstimate);

function rebuildEngine() {
  engine.dispose();
  engine = makeActiveEngine();
  engine.setParams(slimeFamily(algoId) ? params : teroParams);
}
function activePresetId() { return slimeFamily(algoId) ? current.id : teroDesc.presetId; }

// pause / cancel, shown only while a render runs
let renderAbort: AbortController | null = null;
let renderPaused = false;
let resumeRender: (() => void) | null = null;
const renderCtl = {
  pause: () => {
    renderPaused = !renderPaused;
    pauseBtn.name(renderPaused ? "▶ resume render" : "❚❚ pause render");
    if (renderPaused) recBtn.name(recBtn._name.replace("rendering…", "paused at"));
    if (!renderPaused) { resumeRender?.(); resumeRender = null; }
  },
  cancel: () => {
    renderAbort?.abort();
    renderPaused = false;
    resumeRender?.(); resumeRender = null; // a paused render wakes up to see it is cancelled
  },
};
const pauseBtn = fExport.add(renderCtl, "pause").name("❚❚ pause render");
const cancelBtn = fExport.add(renderCtl, "cancel").name("✕ cancel render");
recBtn.domElement.after(pauseBtn.domElement, cancelBtn.domElement);
function showRenderCtl(on: boolean) { setCtl(pauseBtn, on); setCtl(cancelBtn, on); pauseBtn.name("❚❚ pause render"); }
showRenderCtl(false);

async function recordVideo() {
  if (exporting) return;
  exporting = true;
  setUiBusy(true);
  renderAbort = new AbortController();
  renderPaused = false;
  showRenderCtl(true);
  recBtn.name("● rendering… 0%");
  engine.setMouse?.(0, 0, false);
  const fps = Number(exportState.fps);
  try {
    const { blob, ext } = await renderSequence(
      { ...exportDims(), fps, seconds: exportState.seconds, quality: exportState.quality },
      {
        source: canvas,
        // the clip is the current run from its first frame: same seed, so it
        // replays what the live view showed (cursor touches aside)
        restart: () => { engine.paused = false; engine.seed = stage.seed; engine.reset(); resetClock(); },
        // one tick of the run, exactly as the live loop does it (simTick): the
        // parameters at sequence time t, then one step batch
        tick: (t) => { stepParams(t); engine.paused = false; advanceEngine(); simTick++; },
        present: () => drawEngine(),
        audio: soundtrack(),
        // exports keep to the same GPU share, so a long render leaves the machine usable
        pace: async (ms) => { if (gpuShare() < 1) { glOf()?.finish(); await gpuRest(ms); } else await new Promise((r) => setTimeout(r, 0)); },
        onProgress: (done, total) => {
          recBtn.name(`● ${renderPaused ? "paused at" : "rendering…"} ${Math.round((done / total) * 100)}%`);
          fpsEl.textContent = `rendering frame ${done} / ${total}`;
        },
        hold: () => (renderPaused ? new Promise<void>((r) => { resumeRender = r; fpsEl.textContent = "render paused"; }) : Promise.resolve()),
        signal: renderAbort.signal,
      },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const d = exportDims();
    a.download = `sma-${activePresetId()}-${stage.shape}-${d.width}x${d.height}-${fps}fps-seed${stage.seed}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    recBtn.name("● render video");
  } catch (e) {
    if ((e as Error).name === "AbortError") {
      recBtn.name("● render cancelled");
      setTimeout(() => recBtn.name("● render video"), 2500);
    } else {
      console.error("render failed", e);
      recBtn.name("● render failed: " + ((e as Error).message || "see console").slice(0, 60));
      setTimeout(() => recBtn.name("● render video"), 6000);
    }
  }
  renderAbort = null; renderPaused = false; resumeRender = null;
  showRenderCtl(false);
  // the live view carries on from where the render left the simulation
  exporting = false;
  setUiBusy(false);
  syncSound();
  liveT0 = performance.now() / 1000 - simTick / SIM_HZ;
}

// ---- algorithm + preset selection ----
const ALGOS: { id: AlgoId; label: string }[] = [
  { id: "jones", label: "Jones Agent Model · 2D (Jones 2010)" },
];
for (const a of ALGOS) {
  const o = document.createElement("option");
  o.value = a.id; o.textContent = a.label; algoSel.appendChild(o);
}

function populatePresets(id: AlgoId) {
  versionSel.innerHTML = "";
  const clean = (s: string) => s.replace(/^v\d+\s*·\s*/, ""); // drop the "vN · " prefix
  const list = slimeFamily(id)
    ? versionsFor(id).map((v) => ({ id: v.id, label: clean(v.label) }))
    : TERO_PRESETS.map((p) => ({ id: p.id, label: clean(p.label) }));
  const builtIn = document.createElement("optgroup");
  builtIn.label = "Presets";
  for (const it of list) {
    const o = document.createElement("option");
    o.value = it.id; o.textContent = it.label; builtIn.appendChild(o);
  }
  versionSel.appendChild(builtIn);
  const saved = readSaved();
  if (saved.length) {
    const g = document.createElement("optgroup");
    g.label = "Shared presets";
    for (const it of saved) {
      const o = document.createElement("option");
      o.value = it.id; o.textContent = it.name + (Shared.isMine(it.id) ? " (yours)" : ""); g.appendChild(o);
    }
    versionSel.appendChild(g);
  }
}
function showFolders() {
  const sf = slimeFamily(algoId);
  setVis(fSense, sf); setVis(fTrail, sf); setVis(fLook, sf);
  setVis(fFood, algoId === "jones"); setVis(fAgents, algoId === "jones");
  setVis(fTero, algoId === "tero");
}
populatePresets(algoId);
versionSel.value = current.id;
algoSel.value = algoId;
blurbEl.textContent = current.blurb;
showFolders();

function setEngineFor(v: Version) {
  const need3D = v.dimension === "3d";
  if (engine.is3D !== need3D) { engine.dispose(); engine = makeSlimeEngine(v); }
  else { engine.setParams(params); restartSim(); }
}

function loadVersion(id: string) {
  const v = VERSION_BY_ID[id];
  if (!v) return;
  Object.assign(params, v.params);
  current = v;
  setEngineFor(v);
  blurbEl.textContent = v.blurb;
  versionSel.value = id;
  setHash(id);
  localStorage.setItem("p3v4-version", id);
  rebuildAgentSelect();
  rebaseHome();
  syncGui();
}

function loadTeroPreset(id: string) {
  const preset = TERO_PRESETS.find((p) => p.id === id) ?? TERO_PRESETS[0];
  Object.assign(teroParams, TERO_DEFAULTS, preset.params);
  teroDesc.presetId = preset.id; teroDesc.reactiveTargets = {};
  engine.setParams(teroParams); engine.reset();
  blurbEl.textContent = preset.blurb;
  versionSel.value = preset.id;
  syncGui();
}

function loadPreset(id: string) {
  if (id.startsWith("u-")) {
    const sp = readSaved().find((x) => x.id === id);
    if (sp) { applySnapshot(sp.snap); versionSel.value = id; localStorage.setItem("p3v4-version", id); }
    return;
  }
  if (slimeFamily(algoId)) loadVersion(id);
  else loadTeroPreset(id);
}
versionSel.addEventListener("change", () => { loadPreset(versionSel.value); commitHistory(); });

function loadAlgorithm(id: AlgoId, presetId?: string) {
  engine.dispose();
  algoId = id;
  algoSel.value = id;
  localStorage.setItem("sms-algo", id);
  populatePresets(id);
  showFolders();
  if (slimeFamily(id)) {
    const list = versionsFor(id);
    let v = (presetId && VERSION_BY_ID[presetId]) || list[0];
    if (!list.includes(v)) v = list[0];
    current = v;
    Object.assign(params, v.params);
    engine = makeSlimeEngine(v);
    blurbEl.textContent = v.blurb;
    versionSel.value = v.id;
    rebuildAgentSelect();
  } else {
    const preset = TERO_PRESETS.find((p) => p.id === (presetId || teroDesc.presetId)) ?? TERO_PRESETS[0];
    Object.assign(teroParams, TERO_DEFAULTS, preset.params);
    teroDesc.presetId = preset.id; teroDesc.reactiveTargets = {};
    engine = makeActiveEngine();
    blurbEl.textContent = preset.blurb;
    versionSel.value = preset.id;
  }
  syncGui();
}
algoSel.addEventListener("change", () => loadAlgorithm(algoSel.value as AlgoId));

// ---- settings snapshot + share ----
function snapshot(): Snapshot {
  if (slimeFamily(algoId)) {
    const perBar = metro.on && metro.soundEveryBar && soundHome; // save your soundscape, not this bar's
    const live = biomeOn ? { ...(perBar ? soundHome! : soundConfigOf(biome, soundState.grow)), grow: soundState.grow, volume: soundState.volume } : soundCfg;
    return {
      ver: 3, alg: algoId, v: current.id, p: effectiveParams(),
      metro: { ...metro, keys: [...metroKeys] },
      rand: [...randKeys],
      auto: { sense: { ...autoSense }, trail: { ...autoTrail }, look: { ...autoLook } },
      stage: { ...stage },
      sound: live ? { ...live, on: soundState.on } : null,
      exp: { ...exportState },
      motion: { ...motion },
      pulse: { ...pulse },
      touch: touch.on,
    };
  }
  return { alg: "tero", v: teroDesc.presetId, ap: { ...teroParams }, aauto: { ...teroAuto } };
}
/** Bring back a saved soundscape. It starts at once when the preset was picked
 *  by hand (a click may start audio); on page load it waits for "enable sound". */
function applySound(snd: Snapshot["sound"]) {
  if (biomeOn || soundStarting) stopSound();
  if (!snd) { soundCfg = null; soundHome = null; soundState.on = false; soundChk.updateDisplay(); return; }
  soundCfg = { strands: snd.strands, master: snd.master, palette: snd.palette, grow: snd.grow, volume: snd.volume };
  soundHome = null; // the preset's soundscape becomes bar 0 when it starts
  soundState.grow = snd.grow;
  soundState.volume = snd.volume;
  soundState.on = !!snd.on;
  syncGui();
  // starts now if this came from a click; on page load it waits for the first touch
  const gesture = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive;
  if (gesture) syncSound();
}
function applySnapshot(s: Snapshot) {
  if ((s.alg ?? "jones") === "tero") {
    loadAlgorithm("tero", s.v);
    if (s.ap) Object.assign(teroParams, s.ap);
    if (s.aauto) Object.assign(teroAuto, s.aauto);
    engine.setParams(teroParams);
    syncGui();
    return;
  }
  const v = VERSION_BY_ID[s.v] ?? VERSIONS[0];
  const targetAlg: AlgoId = v.dimension === "3d" ? "mcpm" : "jones";
  if (algoId !== targetAlg) loadAlgorithm(targetAlg, s.v);
  Object.assign(params, v.params, s.p);
  current = v;
  if (s.stage) {
    // the run replays from the saved seed; RESTART rerolls unless it was locked
    Object.assign(stage, { padding: 0 }, s.stage);
    rebuildEngine();
    restartSim(false);
    showStageControls();
  } else setEngineFor(v);
  if (s.exp) Object.assign(exportState, s.exp);
  Object.assign(motion, MOTION_DEFAULTS, s.motion ?? {}); // a V3 preset has none: the camera rests
  Object.assign(pulse, PULSE_DEFAULTS, s.pulse ?? {});
  touch.on = s.touch ?? false; // presets from before the switch: off, like a fresh start
  if (!touch.on) engine.setMouse?.(0, 0, false);
  setCtl(pulseMsCtl, !pulse.pulseSync);
  lastCam = null; (engine as Physarum).setCamera?.(null, false);
  if (s.sound !== undefined) applySound(s.sound);
  if (s.metro) {
    const { keys, ...m } = s.metro;
    Object.assign(metro, m);
    metroKeys.clear(); for (const k of keys) if (REMIX_KEYS.has(k)) metroKeys.add(k);
  } else metro.on = false;
  randKeys.clear(); for (const k of s.rand ?? RAND_KEYS) randKeys.add(k);
  rebaseHome();
  syncTicks();
  showEstimate();
  if (s.auto) { Object.assign(autoSense, AUTO_RESET, s.auto.sense); Object.assign(autoTrail, AUTO_RESET, s.auto.trail); Object.assign(autoLook, AUTO_RESET, s.auto.look); }
  versionSel.value = current.id;
  blurbEl.textContent = current.blurb;
  rebuildAgentSelect();
  syncGui();
}

const fShare = gui.addFolder("Save preset");
const selectedSaved = () => (versionSel.value.startsWith("u-") ? versionSel.value : null);
async function saveAs(name: string, snap: Snapshot): Promise<string> {
  const p = await Shared.create(name, snap);
  populatePresets(algoId);
  versionSel.value = p.id;
  localStorage.setItem("p3v4-version", p.id);
  return p.id;
}
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "couldn't reach the server");
const fileSlug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "preset";
const shareCtl = {
  save: async () => {
    const base = selectedSaved() ? readSaved().find((x) => x.id === selectedSaved())?.name : current.label.replace(/^v\d+\s*·\s*/, "");
    const name = window.prompt("Name this preset", `${base} · ${stage.shape}`);
    if (!name?.trim()) return;
    flash(saveBtn, "saving…", "save preset…");
    try { await saveAs(name.trim(), snapshot()); flash(saveBtn, "✓ saved for everyone", "save preset…"); }
    catch (e) { flash(saveBtn, errMsg(e), "save preset…", 4000); }
  },
  update: async () => {
    const id = selectedSaved();
    if (!id) { flash(updateBtn, "pick a saved preset first", "update saved preset"); return; }
    if (!Shared.isMine(id)) { flash(updateBtn, "only its creator can update it: save a copy instead", "update saved preset", 3500); return; }
    try { await Shared.update(id, snapshot()); flash(updateBtn, "✓ updated", "update saved preset"); }
    catch (e) { flash(updateBtn, errMsg(e), "update saved preset", 4000); }
  },
  remove: async () => {
    const id = selectedSaved();
    if (!id) { flash(removeBtn, "pick a saved preset first", "delete saved preset"); return; }
    if (!Shared.isMine(id)) { flash(removeBtn, "only its creator can delete it", "delete saved preset", 3500); return; }
    const it = readSaved().find((x) => x.id === id);
    if (!it || !window.confirm(`Delete "${it.name}" for everyone?`)) return;
    try { await Shared.remove(id); } catch (e) { flash(removeBtn, errMsg(e), "delete saved preset", 4000); return; }
    populatePresets(algoId);
    versionSel.value = current.id;
    localStorage.setItem("p3v4-version", current.id);
  },
  copy: async () => {
    const link = location.origin + location.pathname + "#s=" + encode(snapshot());
    setHash("s=" + encode(snapshot()));
    try { await navigator.clipboard.writeText(link); flash(shareBtn, "✓ link copied", "copy share link"); }
    catch { flash(shareBtn, "link in address bar", "copy share link"); }
  },
  download: () => {
    const id = selectedSaved();
    const name = id ? readSaved().find((x) => x.id === id)?.name ?? "preset" : `${activePresetId()}-${stage.shape}`;
    const blob = new Blob([JSON.stringify({ ...snapshot(), name }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sma-preset-${fileSlug(name)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },
  load: () => fileInput.click(),
};
function flash(c: any, msg: string, back: string, ms = 1600) { c.name(msg); setTimeout(() => c.name(back), ms); }
const saveBtn = fShare.add(shareCtl, "save").name("save preset…");
const updateBtn = fShare.add(shareCtl, "update").name("update saved preset");
const removeBtn = fShare.add(shareCtl, "remove").name("delete saved preset");
const shareBtn = fShare.add(shareCtl, "copy").name("copy share link");
fShare.add(shareCtl, "download").name("download .json");
fShare.add(shareCtl, "load").name("load .json");
const saveNote = document.createElement("div");
saveNote.className = "studio-exportnote";
saveNote.textContent = "A preset keeps everything: behaviour, look, auto drift, stage, seed, soundscape and export settings. Saved presets are shared with everyone, under Shared presets in the preset menu. Only the browser that saved a preset can update or delete it; anyone can save a copy. Download a .json to keep one offline.";
fShare.domElement.querySelector(".children")?.appendChild(saveNote);

const fileInput = document.createElement("input");
fileInput.type = "file";
fileInput.accept = "application/json";
fileInput.style.display = "none";
fileInput.addEventListener("change", async () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  try {
    const snap = JSON.parse(await f.text()) as Snapshot;
    applySnapshot(snap);
    // a loaded file joins the saved presets, so it is in the menu from now on
    if (snap.ver === 3) saveAs(snap.name || f.name.replace(/\.json$/i, ""), snap).catch((e) => console.error("couldn't share the preset", e));
    commitHistory();
  } catch (e) { console.error("bad settings file", e); }
  fileInput.value = "";
});
document.body.appendChild(fileInput);

// ---- actions ----
const actions = {
  pause: () => setPlaying(!playing),
  reset: () => restartSim(),
  randomize: () => {
    if (slimeFamily(algoId)) randomizeKeys(RAND_KEYS);
    else {
      for (const s of teroDesc.autoSpecs) if (!s.color) teroParams[s.k as keyof TeroParams] = (s.min! + Math.random() * (s.max! - s.min!)) as never;
      engine.setParams(teroParams);
    }
    syncGui();
  },
  savePNG: () => {
    drawEngine(); // draw only: a still must not move the run on
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `sma-${algoId}-${activePresetId()}-${Date.now()}.png`;
    a.click();
  },
};
// play/stop is the button over the display (and the space bar); the still sits with the video
const pngBtn = fExport.add(actions, "savePNG").name("save PNG ⤓");
cancelBtn.domElement.after(pngBtn.domElement);
// RESTART / RANDOMISE live in the top-right bar (#topctl) over the display.
document.getElementById("p3-restart")?.addEventListener("click", actions.reset);
document.getElementById("p3-rand")?.addEventListener("click", () => { actions.randomize(); rebaseHome(); commitHistory(); });

/** Roll the given parameters, skipping any unticked 🎲. The ranges are V1's RANDOMISE. */
function randomizeKeys(keys: string[]) {
  const r = (a: number, b: number) => a + Math.random() * (b - a);
  // a random hex colour, each channel in [lo,hi] (kept viewable: dark bg, bright highs)
  const rcol = (lo: number, hi: number) =>
    "#" + [0, 1, 2].map(() => Math.max(0, Math.min(255, Math.round(r(lo, hi)))).toString(16).padStart(2, "0")).join("");
  const roll: Record<string, () => unknown> = {
    sensorAngle: () => r(3, 80), sensorDist: () => r(2, 34), turnSpeed: () => r(4, 72),
    stepSize: () => r(0.4, 3), deposit: () => r(0.02, 0.9), decay: () => r(0.8, 0.99),
    diffuse: () => Math.random(), avoid: () => Math.random(),
    spawn: () => SPAWNS[Math.floor(Math.random() * SPAWNS.length)],
    displayMode: () => (["palette", "palette", "rgb", "rgb", "mono", "grey", "yellows", "sepia", "neon"] as const)[Math.floor(Math.random() * 9)],
    intensity: () => r(0.6, 3.6), gamma: () => r(0.3, 1.6),
    bg: () => rcol(0, 46), lo: () => rcol(28, 150), hi: () => rcol(130, 256),
    colR: () => rcol(70, 256), colG: () => rcol(70, 256), colB: () => rcol(70, 256),
  };
  for (const k of keys) if (randKeys.has(k) && roll[k]) (params as unknown as Record<string, unknown>)[k] = roll[k]();
  engine.setParams(params);
}

// ---- 🎲 per folder: randomise just this category (first row of each folder) ----
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
function folderDice(folder: GUI, label: string, fn: () => void) {
  const c = folder.add({ dice: () => { fn(); rebaseHome(); syncGui(); commitHistory(); } }, "dice").name(label);
  (folder as unknown as { $children: HTMLElement }).$children.prepend(c.domElement);
}
folderDice(fMotion, "🎲 randomise motion", () => {
  // a few motions at a time, gently: all of them at once is just noise
  const r = Math.random, pick = (p: number) => r() < p;
  Object.assign(motion, MOTION_DEFAULTS, { on: true, outside: motion.outside });
  if (pick(0.7)) motion.spin = Math.round((r() * 2 - 1) * 30 * 2) / 2;
  if (pick(0.5)) { motion.zoom = +(1 + r() * 1.5).toFixed(2); motion.zoomDepth = +(r() * 1.2).toFixed(2); motion.zoomSpeed = +(0.03 + r() * 0.2).toFixed(2); }
  if (pick(0.35)) { motion.dollyDepth = +(r() * 0.5).toFixed(2); motion.dollySpeed = +(0.03 + r() * 0.15).toFixed(2); motion.vertigo = pick(0.4); }
  if (pick(0.5)) { motion.tiltX = Math.round((r() * 2 - 1) * 45); motion.tiltSwing = Math.round(r() * 20); motion.tiltSpeed = +(0.03 + r() * 0.15).toFixed(2); }
  if (pick(0.3)) { motion.skewSwing = +(r() * 0.4).toFixed(2); motion.skewSpeed = +(0.03 + r() * 0.2).toFixed(2); }
  if (pick(0.3)) { motion.panX = +((r() * 2 - 1) * 0.08).toFixed(3); motion.panY = +((r() * 2 - 1) * 0.08).toFixed(3); }
  if (!motionActive(motion)) motion.spin = 10;
});
folderDice(fStage, "🎲 randomise stage", () => {
  // shape, proportions and edges; custom pixel sizes are left alone
  stage.shape = pick(["square", "rectangle", "circle"] as const);
  stage.aspect = pick(ASPECTS);
  stage.edges = pick(stage.shape === "circle" ? (["walls", "open"] as const) : (["wrap", "walls", "open"] as const));
  applyStage();
});
folderDice(fMetro, "🎲 randomise metronome", () => {
  metro.bpm = Math.round(60 + Math.random() * 120);
  metro.beats = pick([2, 3, 4, 4, 6, 8, 16]);
  metro.amount = Math.round((0.3 + Math.random() * 0.7) * 100) / 100;
  metro.glide = pick([0, 0, 0.25, 0.5, 1]);
  showMetroNote();
});
folderDice(fSense, "🎲 randomise sensing", () => randomizeKeys(["sensorAngle", "sensorDist", "turnSpeed", "stepSize", "avoid"]));
folderDice(fTrail, "🎲 randomise trail", () => randomizeKeys(["deposit", "decay", "diffuse"]));
folderDice(fLook, "🎲 randomise look", () => randomizeKeys(["displayMode", "intensity", "gamma", "bg", "lo", "hi", "colR", "colG", "colB"]));
folderDice(fAgents, "🎲 randomise agents", () => {
  if (randKeys.has("spawn")) params.spawn = pick(SPAWNS);
  params.species = pick([1, 2, 3]);
  engine.setParams(params); // a new spawn or species count restarts the run
  rebuildAgentSelect();
});

// ---- undo / redo ----
// Each committed edit (a slider released, a menu changed, a colour picked, a
// preset picked, RANDOMISE) pushes the state from before it. Covered: the
// behaviour and look parameters, auto-drift switches, stage and export
// settings, and which preset is selected. Not covered: the soundscape (undoing
// a slider should not restart the audio), and the run itself: undoing a
// parameter carries the simulation on with the old value, it does not rewind
// the growth. A stage change does rebuild the stage, as it did going forward.
interface HistoryState { sel: string; v: string; p: Params; auto: Snapshot["auto"]; stage: StageState; exp: ExportSave; m: MetroState; keys: string[]; rand: string[]; mo: MotionState; pu: PulseState; to: boolean; }
const HISTORY_MAX = 100;
const undoStack: HistoryState[] = [];
const redoStack: HistoryState[] = [];
let historyHead: HistoryState | null = null;
let restoring = false;
const historyNow = (): HistoryState => ({
  sel: versionSel.value, v: current.id, p: effectiveParams(), m: { ...metro }, keys: [...metroKeys].sort(), rand: [...randKeys].sort(),
  auto: { sense: { ...autoSense }, trail: { ...autoTrail }, look: { ...autoLook } },
  stage: { ...stage }, exp: { ...exportState }, mo: { ...motion }, pu: { ...pulse }, to: touch.on,
});
const sameState = (a: HistoryState, b: HistoryState) => JSON.stringify(a) === JSON.stringify(b);
function commitHistory() {
  if (restoring) return;
  const now = historyNow();
  if (historyHead && !sameState(historyHead, now)) {
    undoStack.push(historyHead);
    if (undoStack.length > HISTORY_MAX) undoStack.shift();
    redoStack.length = 0;
  }
  historyHead = now;
  showHistory();
}
const STRUCTURAL: (keyof StageState)[] = ["shape", "aspect", "width", "height", "detail", "edges"];
function restoreHistory(h: HistoryState) {
  restoring = true;
  const prevStage = { ...stage };
  const prevSpecies = params.species, prevSpawn = params.spawn, prevAgents = params.agentTexW;
  current = VERSION_BY_ID[h.v] ?? current;
  Object.assign(params, h.p);
  Object.assign(metro, h.m);
  metroKeys.clear(); for (const k of h.keys) metroKeys.add(k);
  randKeys.clear(); for (const k of h.rand) randKeys.add(k);
  rebaseHome();
  syncTicks();
  if (h.auto) { Object.assign(autoSense, h.auto.sense); Object.assign(autoTrail, h.auto.trail); Object.assign(autoLook, h.auto.look); }
  Object.assign(exportState, h.exp);
  if (h.mo) Object.assign(motion, h.mo);
  if (h.pu) { Object.assign(pulse, h.pu); setCtl(pulseMsCtl, !pulse.pulseSync); }
  if (h.to !== undefined) { touch.on = h.to; if (!touch.on) engine.setMouse?.(0, 0, false); }
  Object.assign(stage, h.stage);
  if (STRUCTURAL.some((k) => prevStage[k] !== stage[k])) applyStage();
  else {
    if (prevStage.padding !== stage.padding) syncPadding();
    if (prevStage.surround !== stage.surround) (engine as Physarum).setSurround?.(stage.surround);
    if (prevStage.seed !== stage.seed) restartSim(false);
    engine.setParams(params); // reseeds by itself if agents / spawn / species changed
    if (prevSpecies !== params.species || prevSpawn !== params.spawn || prevAgents !== params.agentTexW) { engine.seed = stage.seed; engine.reset(); }
  }
  versionSel.value = h.sel;
  rebuildAgentSelect();
  showStageControls();
  showEstimate();
  syncGui();
  historyHead = h;
  restoring = false;
  showHistory();
}
function undo() {
  if (exporting || !undoStack.length || !historyHead) return;
  redoStack.push(historyHead);
  restoreHistory(undoStack.pop()!);
}
function redo() {
  if (exporting || !redoStack.length || !historyHead) return;
  undoStack.push(historyHead);
  restoreHistory(redoStack.pop()!);
}
const histCtl = {
  undo, redo,
};
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
// undo / redo are keyboard only (⌘Z / ⇧⌘Z, Ctrl+Z / Ctrl+Y): no panel buttons
void histCtl; void isMac;
function showHistory() { /* nothing on the panel to update */ }
// every committed panel edit, from any folder
gui.onFinishChange(() => commitHistory());
// a hand edit to a parameter is an edit to YOUR setting: the metronome remixes around it
gui.onChange((e) => {
  if (e.object === params && REMIX_KEYS.has(e.property)) (home as unknown as Record<string, unknown>)[e.property] = e.value;
});

// ---- PLAY / STOP: first in the top-right bar. Stopping freezes the simulation
// and the auto drift where they are; PLAY carries on from that frame.
let playing = true;
const topctl = document.getElementById("topctl");
const playBtn = document.createElement("button");
playBtn.id = "p3-play";
playBtn.type = "button";
playBtn.addEventListener("click", () => actions.pause());
topctl?.prepend(playBtn);
function setPlaying(v: boolean) {
  if (exporting) return;
  if (v && !playing) liveT0 = performance.now() / 1000 - simTick / SIM_HZ; // resume the run's clock where it stopped
  playing = v;
  // STOP silences the soundscape; PLAY brings it back if the sound switch is on (the switch itself stays)
  syncSound();
  engine.paused = !v;
  playBtn.textContent = v ? "■ STOP" : "▶ PLAY";
  playBtn.setAttribute("aria-pressed", String(!v));
  playBtn.setAttribute("aria-label", v ? "Stop the simulation" : "Play the simulation");
}
function setUiBusy(b: boolean) {
  for (const el of topctl?.querySelectorAll("button") ?? []) (el as HTMLButtonElement).disabled = b;
  versionSel.disabled = b;
}

// ---- pointer: 2D paint / 3D rotate ----
let dragging = false;
let lastX = 0, lastY = 0;
// the canvas is contain-fitted (the whole stage is visible), so map through the fit
const pointerXY = (e: PointerEvent) => {
  const r = canvas.getBoundingClientRect();
  const cw = canvas.width, ch = canvas.height;
  const k = Math.min(r.width / cw, r.height / ch);
  const ox = r.left + (r.width - cw * k) / 2, oy = r.top + (r.height - ch * k) / 2;
  const pad = (engine as Physarum).pad ?? 0;
  let x = (e.clientX - ox) / k, y = ch - (e.clientY - oy) / k;
  if (lastCam) {
    // through the camera: the point of the frame under the cursor (off the frame: nowhere)
    const f = viewToFrame(x / cw, y / ch, lastCam, cw / ch, camTile);
    if (!f) return { x: -1e6, y: -1e6 };
    x = f[0] * cw; y = f[1] * ch;
  }
  return { x: x - pad, y: y - pad };
};
canvas.addEventListener("pointerdown", (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  if (!(engine.is3D && engine.setView) && touch.on) { const { x, y } = pointerXY(e); engine.setMouse?.(x, y, true); }
});
canvas.addEventListener("pointermove", (e) => {
  if (engine.is3D && engine.setView) {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    engine.setView(engine.yaw! + dx * 0.01, Math.max(-1.4, Math.min(1.4, engine.pitch! + dy * 0.01)));
  } else if (touch.on) {
    const { x, y } = pointerXY(e);
    engine.setMouse?.(x, y, true);
  }
});
const endDrag = () => { dragging = false; if (!(engine.is3D && engine.setView)) engine.setMouse?.(0, 0, false); };
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointerleave", endDrag);

window.addEventListener("keydown", (e) => {
  // a text box keeps its own undo while you are typing in it
  if (e.target instanceof HTMLInputElement && e.target.type === "text" && document.activeElement === e.target) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && (e.key === "z" || e.key === "Z")) { e.preventDefault(); (e.shiftKey ? redo : undo)(); return; }
  if (mod && (e.key === "y" || e.key === "Y")) { e.preventDefault(); redo(); return; }
  if (mod) return; // leave other shortcuts (⌘S, ⌘R…) to the browser
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (e.key === " ") { e.preventDefault(); actions.pause(); }
  else if (e.key === "r") actions.reset();
  else if (e.key === "s") actions.savePNG();
});

window.addEventListener("hashchange", () => {
  if (suppressHash) { suppressHash = false; return; }
  const h = location.hash.replace("#", "");
  if (h.startsWith("s=")) { try { applySnapshot(decode(h.slice(2))); } catch { /* ignore */ } }
  else if (slimeFamily(algoId) && VERSION_BY_ID[h]) loadVersion(h);
});

// ---- auto-random ----
const TAU = Math.PI * 2;
function seedOf(k: string): number {
  let h = 2166136261;
  for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function wander(seed: number, tt: number): number {
  const ph = (seed % 1000) / 1000 * TAU;
  const fa = 0.11 + (seed % 7) * 0.017;
  const fb = 0.05 + (seed % 5) * 0.013;
  const n = 0.6 * Math.sin(tt * fa * TAU + ph) + 0.4 * Math.sin(tt * fb * TAU + ph * 1.7);
  return 0.5 + 0.5 * Math.max(-1, Math.min(1, n));
}
function hslToHex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    return Math.round(255 * c).toString(16).padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}
const slimeAutoGroups: { state: { on: boolean; speed: number }; specs: AutoSpec[] }[] = [
  { state: autoSense, specs: [
    { k: "sensorAngle", min: 4, max: 80 }, { k: "sensorDist", min: 3, max: 30 },
    { k: "turnSpeed", min: 6, max: 70 }, { k: "stepSize", min: 0.4, max: 2.4 }, { k: "avoid", min: 0, max: 0.9 },
  ] },
  { state: autoTrail, specs: [
    { k: "deposit", min: 0.04, max: 0.45 }, { k: "decay", min: 0.86, max: 0.99 }, { k: "diffuse", min: 0.1, max: 0.9 },
  ] },
  { state: autoLook, specs: [
    { k: "intensity", min: 0.5, max: 2.6 }, { k: "gamma", min: 0.55, max: 1.7 },
    { k: "bg", color: true, s: 0.5, l: 0.05 }, { k: "lo", color: true, s: 0.7, l: 0.3 },
    { k: "hi", color: true, s: 0.85, l: 0.62 }, { k: "colR", color: true, s: 0.8, l: 0.55 },
    { k: "colG", color: true, s: 0.8, l: 0.55 }, { k: "colB", color: true, s: 0.8, l: 0.55 },
  ] },
];
let autoTick = 0;
/** 0..1 from (seed, step, key): the same jump for the same run, live or exported. */
function jump01(seed: number, step: number, key: string): number {
  let h = (seed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function driftSpecs(t: number, state: AutoState, specs: AutoSpec[], target: any, ctlMap: Record<string, any>, salt: string, refresh: boolean) {
  if (!state.on) return;
  if (state.jump) {
    // a new random value every `ms` of the run's clock, anywhere in the auto range
    const step = Math.floor((Math.max(0, t) * 1000) / Math.max(16, state.ms ?? 500));
    for (const s of specs) {
      const r = jump01(stage.seed, step, salt + s.k);
      if (s.color) target[s.k] = hslToHex(r, s.s!, s.l!);
      else target[s.k] = s.min! + (s.max! - s.min!) * r;
    }
    if (refresh) for (const s of specs) ctlMap[s.k]?.updateDisplay();
    return;
  }
  const tt = t * (0.012 * Math.pow(260, state.speed));
  for (const s of specs) {
    const seed = seedOf(salt + s.k);
    if (s.color) target[s.k] = hslToHex((wander(seed, tt * 0.6) + (seed % 360) / 360) % 1, s.s!, s.l!);
    else target[s.k] = s.min! + (s.max! - s.min!) * wander(seed, tt);
  }
  if (refresh) for (const s of specs) ctlMap[s.k]?.updateDisplay();
}
function applyAutoSlime(t: number) {
  const refresh = autoTick++ % 4 === 0;
  // only the parameters ticked 🎲 drift: the same toggles that decide what RANDOMISE changes
  for (const g of slimeAutoGroups) driftSpecs(t, g.state, g.specs.filter((sp) => randKeys.has(sp.k)), params, ctl, "", refresh);
}
function applyAutoDesc(d: Desc, t: number) {
  driftSpecs(t, d.autoState, d.autoSpecs, d.params, d.ctl, d.id, autoTick++ % 4 === 0);
}

// ---- left "about the model" panel · responsive toggles (no live-math here) ----
const panelBody = document.getElementById("panelbody")!;
const panelToggle = document.getElementById("paneltoggle")!;
const ctrlToggle = document.getElementById("ctrltoggle")!;
const caret = panelToggle.querySelector(".caret")!;
function setPanel(v: boolean) { panelBody.classList.toggle("hidden", !v); caret.textContent = v ? "▾" : "▸"; }
function setCtrl(v: boolean) { gui.domElement.style.display = v ? "" : "none"; }
panelToggle.addEventListener("click", () => setPanel(panelBody.classList.contains("hidden")));
ctrlToggle.addEventListener("click", () => setCtrl(gui.domElement.style.display === "none"));
if (window.innerWidth < 820) { setPanel(false); setCtrl(false); }

// ---- loop ----
let last = performance.now();
let frames = 0;
// the auto drift's clock, in seconds; held while stopped and set to the clip's
// end after a render, so the live view continues the rendered sequence
let liveT0 = performance.now() / 1000;
/**
 * The run's clock is a count of ticks, SIM_HZ a second, each one parameter
 * update + one step batch. The export (v2/render.ts) runs the same ticks, so
 * live and rendered are the same sequence: tick n has the same parameters, the
 * same pulses and the same steps either way. Live, the loop runs as many ticks
 * as the wall clock says are due (a slow frame runs several); when the GPU
 * cannot keep up even then, the clock slips and the run plays slower, but it
 * is still the same run. (One step batch per screen frame, as before, made a
 * slow frame rate grow less per second of drift than the export did.)
 */
let simTick = 0;
let lastPulse = 0;
/** The most ticks one frame may run to catch up before the clock slips instead. */
const MAX_CATCH = 4;
function resetClock() { simTick = 0; lastPulse = 0; autoTick = 0; }
// development only: lets a test stop the run on an exact tick, to compare live against an export
let stopAtTick = -1;
if (process.env.NODE_ENV === "development") {
  (window as unknown as Record<string, unknown>).__smaV4 = { tick: () => simTick, stopAt: (n: number) => { stopAtTick = n; } };
}
function advanceEngine() {
  if (engine.advance) engine.advance();
  else engine.render(); // the 3D and Tero engines step and draw in one
}
function drawEngine() {
  if (engine.draw) { engine.draw(); return; }
  const p = engine.paused; engine.paused = true; engine.render(); engine.paused = p;
}
/** Start the run again. A new seed unless it is locked (or `reroll` is false),
 *  and the auto drift's clock back to 0, so the live view is the sequence the
 *  export renders. */
function restartSim(reroll = true) {
  if (reroll && !stage.lockSeed) stage.seed = newSeed();
  engine.seed = stage.seed;
  engine.reset();
  resetClock();
  liveT0 = performance.now() / 1000;
  beatInfo = { bar: 0, beat: 0 };
  liveSoundBar = -1; schedBar = -1;
  stageCtl.seed?.updateDisplay();
}
function stepParams(t: number) {
  if (slimeFamily(algoId)) {
    applyAutoSlime(t);
    if (metro.on) {
      beatInfo = applyRemix(t, metro, stage.seed, home, metroKeys, params);
      if (autoTick % 4 === 0) for (const c of remixCtls) c.updateDisplay();
    }
    engine.setParams(params);
    applyPulse(t);
    applyMotion(t);
  }
  else { applyAutoDesc(teroDesc, t); engine.setParams(teroParams); }
}
/** Pulse number at time t: by the interval, or by the metronome's bar. 0 is the start's own spawn. */
function pulseIndex(t: number): number {
  return pulse.pulseSync ? Math.floor(Math.max(0, t) / barSeconds(metro)) : Math.floor((Math.max(0, t) * 1000) / Math.max(50, pulse.pulseMs));
}
function applyPulse(t: number) {
  const k = pulseIndex(t);
  // counted while off too, so switching it on waits for the next pulse instead of firing at once
  if (k <= lastPulse) { lastPulse = k; return; }
  lastPulse = k;
  const e = engine as Physarum;
  if (!pulse.pulse || !e.pulse) return;
  const seed = (Math.imul(stage.seed ^ 0x5bd1e995, 31) + Math.imul(k, 0x9e3779b1)) >>> 0;
  const kind = pulse.pulseRandom ? SPAWNS[(rng(seed ^ 0xa5a5a5)() * SPAWNS.length) | 0] : params.spawn;
  e.pulse(pulse.pulseStrength, kind, seed);
}
let curFps = 60;
let ticksRun = 0;
if (initSnap) applySnapshot(initSnap);
// The address bar always holds the whole current setup (#s=…): copy it at any
// moment and it opens exactly this, sound and all; a reload keeps it too.
// replaceState, so it neither fills the back button nor fires hashchange.
let lastLiveHash = "";
function syncUrl() {
  if (exporting) return;
  try {
    const h = "#s=" + encode(snapshot());
    if (h !== lastLiveHash) { lastLiveHash = h; history.replaceState(history.state, "", h); }
  } catch { /* leave the address as it is */ }
}
const urlTimer = window.setInterval(syncUrl, 1000);
setPlaying(true);
showStageControls();
showEstimate();
if (lastId?.startsWith("u-") && readSaved().some((x) => x.id === lastId)) versionSel.value = lastId;
// pull the shared list from the server, keeping whatever is selected
Shared.refresh().then(() => {
  if (__stopped) return;
  const sel = versionSel.value;
  populatePresets(algoId);
  versionSel.value = sel;
  if (!versionSel.value) versionSel.value = current.id;
}).catch(() => { /* offline: the cached list stays */ });
commitHistory(); // the starting point
showPerf();
showMotionNote();
// Per-row toggles: 🎲 = RANDOMISE may change it, ♩ = the metronome remixes it.
// Two fixed slots on every row that has either, so the columns line up.
function flag(glyph: string, label: string, on: boolean, cls: string, toggle: (on: boolean) => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `studio-flag ${cls}`;
  b.textContent = glyph;
  b.title = label;
  b.setAttribute("aria-label", label);
  const set = (v: boolean) => b.setAttribute("aria-pressed", String(v));
  set(on);
  b.addEventListener("click", (e) => { e.stopPropagation(); const v = b.getAttribute("aria-pressed") !== "true"; set(v); toggle(v); commitHistory(); });
  return { el: b, set };
}
const remixCtls = gui.controllersRecursive().filter((c) => c.object === params && REMIX_KEYS.has(c.property));
for (const c of gui.controllersRecursive().filter((c) => c.object === params && (REMIX_KEYS.has(c.property) || RAND_KEYS.includes(c.property)))) {
  const k = c.property, name = c._name ?? k;
  const wrap = document.createElement("span");
  wrap.className = "studio-flags";
  if (RAND_KEYS.includes(k)) {
    const f = flag("🎲", `RANDOMISE and auto-random change ${name}`, randKeys.has(k), "rand", (v) => { if (v) randKeys.add(k); else randKeys.delete(k); });
    randTicks.set(k, f); wrap.appendChild(f.el);
  } else wrap.appendChild(Object.assign(document.createElement("span"), { className: "studio-flag-gap" }));
  if (REMIX_KEYS.has(k)) {
    const f = flag("♩", `Metronome remixes ${name}`, metroKeys.has(k), "metro", (v) => { setTick(k, v); showMetroNote(); });
    ticks.set(k, f); wrap.appendChild(f.el);
  } else wrap.appendChild(Object.assign(document.createElement("span"), { className: "studio-flag-gap" }));
  c.domElement.classList.add("has-flags");
  c.domElement.appendChild(wrap);
}
showMetroNote();
// the beat, over the display
const beatEl = document.createElement("div");
beatEl.className = "studio-beat";
canvas.parentElement?.appendChild(beatEl);
let lastBeatKey = "";
function showBeat() {
  beatEl.hidden = !metro.on;
  if (!metro.on) return;
  const key = `${beatInfo.bar}:${beatInfo.beat}`;
  if (key === lastBeatKey) return;
  lastBeatKey = key;
  const dots = Array.from({ length: Math.min(metro.beats, 16) }, (_, i) => `<i class="${i === beatInfo.beat ? "now" : ""}${i === 0 ? " down" : ""}"></i>`).join("");
  beatEl.innerHTML = `<span>♩ ${metro.bpm}</span><span class="dots">${dots}</span><span>bar ${beatInfo.bar + 1}</span>`;
}
showBeat();
const detachTips = attachTips(gui, rootEl);

function loop(now: number) {
  if (__stopped) return;
  // a render owns the simulation while it runs
  if (exporting) { __rafId = requestAnimationFrame(loop); return; }
  engine.paused = !playing; // survives engine rebuilds (preset, size, algorithm)
  // a big stage that has run for a few seconds is not going to take the GPU down on load
  if (bigSince && performance.now() - bigSince > 4000) { localStorage.removeItem(BIG_KEY); bigSince = 0; }
  const w0 = performance.now();
  if (playing) {
    const due = Math.floor((w0 / 1000 - liveT0) * SIM_HZ) - simTick;
    // too far behind: run what a frame can and let the clock slip (the run slows, it does not change)
    if (due > MAX_CATCH) liveT0 += (due - MAX_CATCH) / SIM_HZ;
    for (let i = 0, n = Math.max(0, Math.min(MAX_CATCH, due)); i < n; i++) {
      if (stopAtTick >= 0 && simTick >= stopAtTick) { stopAtTick = -1; setPlaying(false); break; }
      stepParams(simTick / SIM_HZ);
      advanceEngine();
      simTick++; ticksRun++;
    }
  } else stepParams(Math.max(0, simTick - 1) / SIM_HZ); // stopped: edits still show, the clock holds
  drawEngine();
  // GPU budget: time the frame (finish waits for the GPU), then idle for the rest
  const share = gpuShare();
  let rest = 0;
  if (share < 1) { glOf()?.finish(); rest = (performance.now() - w0) * (1 / share - 1); }
  showBeat();
  // a bar booked ahead (scheduleSoundBar) plays by itself; this catches the rest
  // (bar 0 after RESTART, the toggle switched on mid-bar), then books the next
  // a bar already booked on the audio clock is playing by itself
  if (beatInfo.bar > liveSoundBar && beatInfo.bar <= schedBar) liveSoundBar = beatInfo.bar;
  if (metro.on && metro.soundEveryBar && biomeOn && playing && beatInfo.bar !== liveSoundBar) {
    liveSoundBar = beatInfo.bar;
    schedBar = beatInfo.bar;
    soundOnBar(beatInfo.bar);
  }
  if (playing) scheduleSoundBar(1 / Math.max(1, curFps));
  frames++;
  if (now - last > 500) {
    curFps = Math.round((frames * 1000) / (now - last));
    // how fast the run is going against real time (below 100%: the GPU cannot keep up, so it slows)
    const speed = playing ? (ticksRun * 1000) / (now - last) / SIM_HZ : 1;
    fpsEl.textContent = `${curFps} fps · ${(engine.agentCount() / 1e6).toFixed(2)}M cells${share < 1 ? ` · GPU ${Math.round(share * 100)}%` : ""}${speed < 0.95 ? ` · run at ${Math.round(speed * 100)}% speed` : ""}`;
    frames = 0; last = now; ticksRun = 0;
  }
  if (rest > 2) __timer = window.setTimeout(() => { __rafId = requestAnimationFrame(loop); }, Math.min(5000, rest));
  else __rafId = requestAnimationFrame(loop);
}
__rafId = requestAnimationFrame(loop);

  return () => { clearInterval(urlTimer); detachTips(); __stopped = true; cancelAnimationFrame(__rafId); clearTimeout(__timer); try { biome.setMuted(true); for (const b of [...fadingOut]) killVoice(b); suspendAudio(); } catch { /* no audio */ } };
}
