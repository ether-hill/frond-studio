/* eslint-disable @typescript-eslint/no-explicit-any -- ported from Frond Studio’s SMA Config engine, whose loose typing is kept as is */
// SMA Config V3 engine: a fork of ../engine/physarum.ts (V1's, verbatim from
// Frond) with three changes, and the same simulation otherwise:
//   1. a STAGE: the world is W×H (not always square), and its edge either
//      wraps (V1), is a wall, or is a circle inscribed in the frame;
//   2. a SEED: spawn positions and every step's random turn come from a seeded
//      generator, so a run can be replayed exactly (same seed, same settings,
//      same GPU → the same sequence, frame for frame);
//   3. PADDING: the canvas is the stage plus a margin of the surround colour
//      on every side; the simulation never enters it;
//   4. the Params type and DEFAULTS are V1's, re-exported.
import { createProgram, createTarget, hexToRgb, getContext, type Target } from "../engine/gl";
import { CAMERA_FRAG, type Camera } from "./camera";
import { MAX_FOOD, FOOD_FRAG } from "../engine/shaders";
import { FULLSCREEN_VERT, UPDATE_FRAG, DEPOSIT_VERT, DEPOSIT_FRAG, DECAY_FRAG, DISPLAY_FRAG } from "./shaders";
import { DEFAULTS, type Params } from "../engine/physarum";
export { DEFAULTS, type Params };

export type StageEdge = "wrap" | "walls" | "open";
export type StageShapeKind = "rect" | "circle";
export interface StageSpec {
  /** Simulation size in px. */
  w: number;
  h: number;
  edge: StageEdge;
  shape: StageShapeKind;
  /** Colour outside a circular stage, and of the padding. */
  surround: string;
  /** Margin around the stage, in simulation px. */
  pad: number;
  seed: number;
}

/** mulberry32: small, fast, good enough for spawn positions and turn noise. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const EDGE_CODE: Record<StageEdge, number> = { wrap: 0, walls: 1, open: 2 };

const D2R = Math.PI / 180;
/** Colour modes → the display shader's uMode. */
const MODE_CODE: Record<Params["displayMode"], number> = { palette: 0, rgb: 1, mono: 2, grey: 3, yellows: 4, sepia: 5, neon: 6 };

export class Physarum {
  readonly gl: WebGL2RenderingContext;
  private W: number;
  private H: number;
  private edge: StageEdge;
  private shape: StageShapeKind;
  private surround: [number, number, number];
  private canvas: HTMLCanvasElement;
  /** Current padding, in canvas px. */
  pad = 0;
  /** The run's seed: reset() replays from it. Set it, then reset(), for a new run. */
  seed: number;
  private rand: () => number = Math.random;
  private p: Params;

  private progUpdate: WebGLProgram;
  private progDeposit: WebGLProgram;
  private progFood: WebGLProgram;
  private progDecay: WebGLProgram;
  private progDisplay: WebGLProgram;
  // V4 motion: the frame is drawn into `view`, then a camera pass draws it to the screen
  private progCamera: WebGLProgram;
  private progFade: WebGLProgram;
  private view: Target | null = null;
  private cam: Camera | null = null;
  private camTile = false;
  /** V4 dive: how much the world grows per second (0.05 = 5 %), 0 = off. */
  private dive = 0;

  private agentsA!: Target;
  private agentsB!: Target;
  private trailA!: Target;
  private trailB!: Target;
  private vao: WebGLVertexArrayObject;

  paused = false;
  private mouseX = 0;
  private mouseY = 0;
  private mouseActive = false;
  private foodBuf = new Float32Array(MAX_FOOD * 3);

  private prevAgentTexW: number;
  private prevSpawn: Params["spawn"];
  private prevSpecies: number;

  constructor(canvas: HTMLCanvasElement, stage: StageSpec, params: Params) {
    const gl = getContext(canvas);
    this.gl = gl;
    this.W = Math.max(16, Math.round(stage.w));
    this.H = Math.max(16, Math.round(stage.h));
    // a circle cannot wrap; it gets walls (its rim)
    this.shape = stage.shape;
    this.edge = stage.shape === "circle" && stage.edge === "wrap" ? "walls" : stage.edge;
    this.surround = hexToRgb(stage.surround);
    this.seed = stage.seed >>> 0;
    this.p = params;
    this.prevAgentTexW = params.agentTexW;
    this.prevSpawn = params.spawn;
    this.prevSpecies = params.species;
    this.canvas = canvas;
    this.setPadding(stage.pad);

    this.progUpdate = createProgram(gl, FULLSCREEN_VERT, UPDATE_FRAG);
    this.progDeposit = createProgram(gl, DEPOSIT_VERT, DEPOSIT_FRAG);
    this.progFood = createProgram(gl, FULLSCREEN_VERT, FOOD_FRAG);
    this.progDecay = createProgram(gl, FULLSCREEN_VERT, DECAY_FRAG);
    this.progDisplay = createProgram(gl, FULLSCREEN_VERT, DISPLAY_FRAG);
    this.progCamera = createProgram(gl, FULLSCREEN_VERT, CAMERA_FRAG);
    this.progFade = createProgram(gl, FULLSCREEN_VERT, "#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(0.0); }");

    this.vao = gl.createVertexArray()!;
    this.initTrails();
    this.reset();
  }

  private initTrails() {
    const gl = this.gl;
    this.trailA = createTarget(gl, this.W, this.H, gl.RGBA16F, gl.HALF_FLOAT, null, gl.LINEAR);
    this.trailB = createTarget(gl, this.W, this.H, gl.RGBA16F, gl.HALF_FLOAT, null, gl.LINEAR);
  }

  /** One agent of a spawn pattern: x, y, heading. y = 0 is the bottom of the stage. */
  private spawnOne(kind: Params["spawn"], R: () => number): [number, number, number] {
    const W = this.W, H = this.H, m = Math.min(W, H), cx = W / 2, cy = H / 2;
    const circle = this.shape === "circle";
    const UP = Math.PI / 2, DOWN = -Math.PI / 2;
    // a horizontal line at height y; on a circle, the chord across the dish there
    const line = (y: number): number => {
      if (!circle) return 2 + R() * (W - 4);
      const r = m / 2 - 2, dy = y - cy, half = Math.sqrt(Math.max(0, r * r - dy * dy));
      return cx - half + R() * 2 * half;
    };
    const jitter = () => (R() - 0.5) * 0.6; // headings fan out a little, so the front is not a ruler
    if (kind === "center") {
      const rad = R() * m * 0.04, t = R() * Math.PI * 2;
      return [cx + Math.cos(t) * rad, cy + Math.sin(t) * rad, R() * Math.PI * 2];
    }
    if (kind === "ring") {
      const rad = m * 0.36, t = R() * Math.PI * 2;
      return [cx + Math.cos(t) * rad, cy + Math.sin(t) * rad, t + Math.PI + (R() - 0.5)];
    }
    if (kind === "ringOut") {
      // a small ring at the centre, every agent facing outward: it grows as an expanding ring
      const rad = m * 0.06, t = R() * Math.PI * 2;
      return [cx + Math.cos(t) * rad, cy + Math.sin(t) * rad, t + jitter() * 0.5];
    }
    if (kind === "horizon") {
      // a line across the middle, half heading up and half down: it opens out vertically
      const y = cy + (R() - 0.5) * 2;
      return [line(y), y, (R() < 0.5 ? UP : DOWN) + jitter()];
    }
    if (kind === "top" || kind === "bottom") {
      const top = kind === "top";
      const edge = circle ? (m / 2 - 2) * 0.92 : H / 2 - 3; // a band just inside the edge
      const y = cy + (top ? edge : -edge) + (R() - 0.5) * 2;
      return [line(y), y, (top ? DOWN : UP) + jitter()];
    }
    if (circle) {
      // uniform over the dish
      const rad = Math.sqrt(R()) * (m / 2 - 2), t = R() * Math.PI * 2;
      return [cx + Math.cos(t) * rad, cy + Math.sin(t) * rad, R() * Math.PI * 2];
    }
    return [R() * W, R() * H, R() * Math.PI * 2];
  }

  /** Agents [first, first + count) of the texture, laid out as `kind`. Species go by index, as at the start. */
  private spawnRange(kind: Params["spawn"], R: () => number, first: number, count: number): Float32Array {
    const data = new Float32Array(count * 4);
    const species = Math.max(1, Math.round(this.p.species));
    for (let j = 0; j < count; j++) {
      const [x, y, a] = this.spawnOne(kind, R);
      data[j * 4] = x;
      data[j * 4 + 1] = y;
      data[j * 4 + 2] = a;
      data[j * 4 + 3] = (first + j) % species;
    }
    return data;
  }

  private seedAgents(): Float32Array {
    const w = this.p.agentTexW;
    return this.spawnRange(this.p.spawn, this.rand, 0, w * w);
  }

  /**
   * V4 pulse: a RESTART laid over the running run, at `fraction` strength.
   * That share of the agents (whole rows of the agent texture, from a seeded
   * row) is picked up and put down again across the whole `kind` pattern, so
   * the fresh spawn appears complete at that density; and the network fades by
   * the same share, as a restart clears it. At 1 every agent respawns and the
   * trails are wiped: a restart. `seed` decides which rows and where, so the
   * same pulse lands the same way live and in an export.
   */
  pulse(fraction: number, kind: Params["spawn"], seed: number) {
    const gl = this.gl, w = this.p.agentTexW;
    if (fraction <= 0) return;
    const full = fraction >= 0.999;
    const rows = full ? w : Math.max(1, Math.min(w, Math.round(fraction * w)));
    this.fadeTrail(full ? 0 : 1 - fraction);
    const R = rng(seed);
    const row0 = Math.floor(R() * w);
    gl.bindTexture(gl.TEXTURE_2D, this.agentsA.tex);
    // in at most two strips: the rows wrap round the bottom of the texture
    const first = Math.min(rows, w - row0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row0, w, first, gl.RGBA, gl.FLOAT, this.spawnRange(kind, R, row0 * w, first * w));
    if (rows > first) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, rows - first, gl.RGBA, gl.FLOAT, this.spawnRange(kind, R, 0, (rows - first) * w));
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** Multiply the trail by `keep` (0 clears it). Only trailA carries over to the next step. */
  private fadeTrail(keep: number) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.trailA.fbo);
    gl.viewport(0, 0, this.W, this.H);
    if (keep <= 0) {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      // dst × keep, by blending: the source colour is ignored (ZERO), the destination scaled by the constant
      gl.useProgram(this.progFade);
      gl.bindVertexArray(this.vao);
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, keep);
      gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  reset() {
    const gl = this.gl;
    const w = this.p.agentTexW;
    if (this.agentsA) {
      gl.deleteTexture(this.agentsA.tex);
      gl.deleteFramebuffer(this.agentsA.fbo);
      gl.deleteTexture(this.agentsB.tex);
      gl.deleteFramebuffer(this.agentsB.fbo);
    }
    this.rand = rng(this.seed); // the whole run replays from here
    const seed = this.seedAgents();
    this.agentsA = createTarget(gl, w, w, gl.RGBA32F, gl.FLOAT, seed);
    this.agentsB = createTarget(gl, w, w, gl.RGBA32F, gl.FLOAT, null);
    for (const t of [this.trailA, this.trailB]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.w, t.h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setParams(p: Params) {
    const reseed =
      p.agentTexW !== this.prevAgentTexW ||
      p.spawn !== this.prevSpawn ||
      p.species !== this.prevSpecies;
    this.p = p;
    this.prevAgentTexW = p.agentTexW;
    this.prevSpawn = p.spawn;
    this.prevSpecies = p.species;
    if (reseed) this.reset();
  }

  setMouse(x: number, y: number, active: boolean) {
    this.mouseX = x;
    this.mouseY = y;
    this.mouseActive = active;
  }

  private u(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    return this.gl.getUniformLocation(prog, name);
  }

  private step() {
    const gl = this.gl;
    const p = this.p;
    const W = this.W, H = this.H, E = EDGE_CODE[this.edge];
    const w = p.agentTexW;
    gl.bindVertexArray(this.vao);

    // --- Pass 1: sense & move (agentsA -> agentsB) ---
    gl.useProgram(this.progUpdate);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.agentsB.fbo);
    gl.viewport(0, 0, w, w);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.agentsA.tex);
    gl.uniform1i(this.u(this.progUpdate, "uAgents"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.trailA.tex);
    gl.uniform1i(this.u(this.progUpdate, "uTrail"), 1);
    gl.uniform2f(this.u(this.progUpdate, "uRes"), W, H);
    gl.uniform1i(this.u(this.progUpdate, "uEdge"), E);
    gl.uniform1i(this.u(this.progUpdate, "uShape"), this.shape === "circle" ? 1 : 0);
    gl.uniform1f(this.u(this.progUpdate, "uSensorAngle"), p.sensorAngle * D2R);
    gl.uniform1f(this.u(this.progUpdate, "uSensorDist"), p.sensorDist);
    gl.uniform1f(this.u(this.progUpdate, "uTurnSpeed"), p.turnSpeed * D2R);
    gl.uniform1f(this.u(this.progUpdate, "uStepSize"), p.stepSize);
    gl.uniform1f(this.u(this.progUpdate, "uFrame"), this.rand() * 1000);
    gl.uniform1f(this.u(this.progUpdate, "uAvoid"), p.avoid);
    // one tick is 1/60 s and runs stepsPerFrame steps: the same growth per second whatever the steps
    const dive = this.dive > 0 ? Math.pow(1 + this.dive, 1 / (60 * Math.max(1, p.stepsPerFrame))) : 1;
    gl.uniform1f(this.u(this.progUpdate, "uDive"), dive);
    // touch: a sense-only scent at the cursor (attracts agents, nothing visible)
    gl.uniform2f(this.u(this.progUpdate, "uMouse"), this.mouseX, this.mouseY);
    gl.uniform1f(this.u(this.progUpdate, "uMouseStr"), this.mouseActive && p.mouseFood > 0 ? p.mouseFood : 0);
    gl.uniform1f(this.u(this.progUpdate, "uMouseRad"), Math.max(1, p.foodRadius));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- Pass 2: deposit (agentsB -> trailA, additive) ---
    gl.useProgram(this.progDeposit);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.trailA.fbo);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.agentsB.tex);
    gl.uniform1i(this.u(this.progDeposit, "uAgents"), 0);
    gl.uniform1f(this.u(this.progDeposit, "uAgentTexW"), w);
    gl.uniform2f(this.u(this.progDeposit, "uRes"), W, H);
    gl.uniform1f(this.u(this.progDeposit, "uDeposit"), p.deposit);
    gl.drawArrays(gl.POINTS, 0, w * w);

    // --- Optional: food (audio spectrum), additive onto trailA. The cursor is no
    // longer deposited here — it's a sense-only scent in the update pass, so it
    // attracts the slime without drawing a visible orb. ---
    const food = this.foodBuf;
    const n = 0;
    if (n > 0) {
      for (let k = n * 3; k < food.length; k++) food[k] = 0;
      gl.useProgram(this.progFood);
      gl.uniform2f(this.u(this.progFood, "uRes"), W, H);
      gl.uniform1i(this.u(this.progFood, "uCount"), n);
      gl.uniform3fv(this.u(this.progFood, "uPoints"), food);
      gl.uniform1f(this.u(this.progFood, "uRadius"), p.foodRadius);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    // --- Pass 3: diffuse + decay (trailA -> trailB) ---
    gl.useProgram(this.progDecay);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.trailB.fbo);
    gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.trailA.tex);
    gl.uniform1i(this.u(this.progDecay, "uTrail"), 0);
    gl.uniform2f(this.u(this.progDecay, "uRes"), W, H);
    gl.uniform1i(this.u(this.progDecay, "uEdge"), E);
    gl.uniform1i(this.u(this.progDecay, "uShape"), this.shape === "circle" ? 1 : 0);
    gl.uniform1f(this.u(this.progDecay, "uDecay"), p.decay);
    gl.uniform1f(this.u(this.progDecay, "uDiffuse"), p.diffuse);
    gl.uniform1f(this.u(this.progDecay, "uDive"), dive);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // swap
    [this.agentsA, this.agentsB] = [this.agentsB, this.agentsA];
    [this.trailA, this.trailB] = [this.trailB, this.trailA];
  }

  /** One step batch (one 60 Hz tick of the run), no drawing. */
  advance() {
    if (!this.paused) for (let i = 0; i < this.p.stepsPerFrame; i++) this.step();
  }

  render() {
    this.advance();
    this.draw();
  }

  /** Draw the current state; the simulation does not move. */
  draw() {
    const gl = this.gl;
    // --- Pass 4: display trailA -> screen ---
    gl.useProgram(this.progDisplay);
    gl.bindVertexArray(this.vao);
    const cam = this.cam;
    if (cam) this.ensureView();
    gl.bindFramebuffer(gl.FRAMEBUFFER, cam ? this.view!.fbo : null);
    if (this.pad > 0) {
      // the padding: the whole canvas in the surround colour, then the stage inset
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(this.surround[0], this.surround[1], this.surround[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.viewport(this.pad, this.pad, this.W, this.H);
    gl.uniform2f(this.u(this.progDisplay, "uRes"), this.W, this.H);
    gl.uniform1i(this.u(this.progDisplay, "uShape"), this.shape === "circle" ? 1 : 0);
    gl.uniform3fv(this.u(this.progDisplay, "uSurround"), this.surround);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.trailA.tex);
    gl.uniform1i(this.u(this.progDisplay, "uTrail"), 0);
    gl.uniform1i(this.u(this.progDisplay, "uMode"), MODE_CODE[this.p.displayMode] ?? 0);
    gl.uniform3fv(this.u(this.progDisplay, "uBg"), hexToRgb(this.p.bg));
    gl.uniform3fv(this.u(this.progDisplay, "uLo"), hexToRgb(this.p.lo));
    gl.uniform3fv(this.u(this.progDisplay, "uHi"), hexToRgb(this.p.hi));
    gl.uniform3fv(this.u(this.progDisplay, "uColR"), hexToRgb(this.p.colR));
    gl.uniform3fv(this.u(this.progDisplay, "uColG"), hexToRgb(this.p.colG));
    gl.uniform3fv(this.u(this.progDisplay, "uColB"), hexToRgb(this.p.colB));
    gl.uniform1f(this.u(this.progDisplay, "uIntensity"), this.p.intensity);
    gl.uniform1f(this.u(this.progDisplay, "uGamma"), this.p.gamma);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (cam) this.drawCamera(cam);
  }

  /** V4: zoom into the simulation itself, endlessly: `perSecond` growth (0 = off). */
  setDive(perSecond: number) { this.dive = Math.max(0, perSecond); }

  /** V4: set the camera for the next frames, or null for none (the frame as it is). */
  setCamera(cam: Camera | null, tile: boolean) {
    this.cam = cam;
    this.camTile = tile;
    if (!cam && this.view) { this.gl.deleteTexture(this.view.tex); this.gl.deleteFramebuffer(this.view.fbo); this.view = null; }
  }

  private ensureView() {
    const gl = this.gl, w = this.canvas.width, h = this.canvas.height;
    if (this.view && this.view.w === w && this.view.h === h) return;
    if (this.view) { gl.deleteTexture(this.view.tex); gl.deleteFramebuffer(this.view.fbo); }
    this.view = createTarget(gl, w, h, gl.RGBA8, gl.UNSIGNED_BYTE, null, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, this.view.tex);
    // mipmapped, so a zoomed-out or steeply tilted view does not shimmer
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  private drawCamera(cam: Camera) {
    const gl = this.gl, pr = this.progCamera, v = this.view!;
    gl.bindTexture(gl.TEXTURE_2D, v.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(pr);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, v.tex);
    gl.uniform1i(this.u(pr, "uView"), 0);
    gl.uniform2f(this.u(pr, "uCanvas"), this.canvas.width, this.canvas.height);
    gl.uniformMatrix3fv(this.u(pr, "uR"), false, cam.R);
    gl.uniform3fv(this.u(pr, "uC"), cam.C);
    gl.uniform1f(this.u(pr, "uF"), cam.f);
    gl.uniform2fv(this.u(pr, "uSkew"), cam.skew);
    gl.uniform1i(this.u(pr, "uTile"), this.camTile ? 1 : 0);
    // beyond the frame: the padding / surround colour, or the background when there is neither
    gl.uniform3fv(this.u(pr, "uOut"), this.pad > 0 || this.shape === "circle" ? this.surround : hexToRgb(this.p.bg));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  agentCount(): number {
    return this.p.agentTexW * this.p.agentTexW;
  }

  /** Change the surround colour of a circular stage without a restart. */
  setSurround(hex: string) { this.surround = hexToRgb(hex); }

  /** Change the margin around the stage (canvas px) without touching the simulation. */
  setPadding(px: number) {
    this.pad = Math.max(0, Math.round(px));
    const w = this.W + 2 * this.pad, h = this.H + 2 * this.pad;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  readonly is3D = false as const;

  dispose() {
    const gl = this.gl;
    for (const t of [this.agentsA, this.agentsB, this.trailA, this.trailB]) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
    }
    this.setCamera(null, false);
    for (const pr of [this.progUpdate, this.progDeposit, this.progFood, this.progDecay, this.progDisplay, this.progCamera, this.progFade]) {
      gl.deleteProgram(pr);
    }
    gl.deleteVertexArray(this.vao);
  }
}
