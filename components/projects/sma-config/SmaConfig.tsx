"use client";

import Link from "next/link";
import StudioShell from "@/components/studio/StudioShell";

/**
 * SMA Config — the advanced Jones-agent slime-mould studio. Renders through the
 * shared StudioShell master template (layout/styles/chrome live there); this file
 * only supplies the title, summary, the engine scaffold (studio classes + the
 * engine's own ids) and the About copy. The engine reads the scaffold by id.
 */
const SCAFFOLD = `
<div class="studio-grid">
  <div class="studio-visual">
    <canvas id="gl"></canvas>
    <div id="presetbar" class="studio-presetbar">
      <label id="algolabel" class="studio-hide">Algorithm</label>
      <select id="algorithm" class="studio-hide" aria-label="Algorithm"></select>
      <label id="presetlabel">Preset</label>
      <select id="version" aria-label="Preset"></select>
    </div>
    <div id="topctl" class="studio-topctl"><button id="p3-restart">RESTART</button><button id="p3-rand">RANDOMISE</button></div>
    <div id="fps" class="studio-fps"></div>
    <div id="fatal" class="studio-fatal"></div>
  </div>
  <aside class="studio-side">
    <button id="ctrltoggle" class="studio-ctrltoggle" aria-label="Toggle controls">⚙ Controls</button>
    <div id="guihost" class="studio-controls"></div>
  </aside>
</div>
<section id="insight" class="studio-about" aria-label="About the Jones agent model">
  <button id="paneltoggle" class="studio-paneltoggle"><span>About · The Jones model</span><span class="caret">▾</span></button>
  <div id="panelbody" class="studio-panelbody">
    <p id="blurb" class="studio-hide"></p>
    <div id="p3desc" class="studio-about-body">
      <p class="studio-about-lead">The <b>Jones Agent Model</b> (Jeff Jones, 2010) is a bio-inspired multi-agent algorithm that simulates the foraging and network-forming behaviour of the slime mould <i>Physarum polycephalum</i> through <b>stigmergy</b>: indirect coordination via the environment.</p>
      <div class="studio-about-cols">
        <div>
          <h4>How it works</h4>
          <ul>
            <li><b>Agent layer</b> — thousands of agents move through the grid, each sensing three points ahead (left, centre, right).</li>
            <li><b>Trail map</b> — agents deposit a chemical trail and steer toward the highest concentration.</li>
            <li><b>Diffuse &amp; decay</b> — the trail blurs and fades, so pathways adapt, merge or collapse.</li>
          </ul>
        </div>
        <div>
          <h4>Emergent properties</h4>
          <ul>
            <li><b>Network minimisation</b> — inefficient branches are pruned, leaving efficient transport networks.</li>
            <li><b>Adaptation</b> — blocked paths reroute; decentralised resilience.</li>
            <li><b>Pattern formation</b> — labyrinths, reticulated networks and fanning search fronts.</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</section>
`;

// V1 is the original engine; V2 is its fork with ten more presets and an offline
// MP4 render with soundtrack; V3 adds the stage, the seed, the metronome and saved
// presets; V4 adds a camera over the stage. Same forks as the Futures Atlas copy.
// Module-level so StudioShell's effect sees a stable `load` per version.
const LOAD = {
  v1: async () => { const m = await import("./engine/playground3"); return () => m.mount(); },
  v2: async () => { const m = await import("./v2/playground"); return () => m.mount(); },
  v3: async () => { const m = await import("./v3/playground"); return () => m.mount(); },
  v4: async () => { const m = await import("./v4/playground"); return () => m.mount(); },
};

export type SmaVersion = keyof typeof LOAD;

const HREF: Record<SmaVersion, string> = {
  v1: "/projects/sma-config",
  v2: "/projects/sma-config/v2",
  v3: "/projects/sma-config/v3",
  v4: "/projects/sma-config/v4",
};

const TITLE: Record<SmaVersion, string> = { v1: "SMA Config", v2: "SMA Config V2", v3: "SMA Config V3", v4: "SMA Config V4" };

const INTRO: Record<SmaVersion, string> = {
  v1: "An advanced real-time GPU studio for the Jones (2010) agent-based Physarum slime-mould model. Sculpt sensing, deposition, diffusion and colour live. RANDOMISE rolls a fresh configuration, RESTART reseeds the field.",
  v2: "The same real-time GPU studio for the Jones (2010) agent-based Physarum slime-mould model, with fifteen presets: the original five and ten bred from them. Sculpt sensing, deposition, diffusion and colour live. RANDOMISE rolls a fresh configuration, RESTART reseeds the field.",
  v3: "The same studio, with a stage: choose the shape the slime mould grows in (square, rectangle, circle or exact pixel dimensions) and whether its edges wrap or wall it in. Every run has a seed, so it can be replayed exactly, and any setup, sound and render settings included, can be saved as a preset.",
  v4: "V3 with a camera: rotate, zoom, dolly, pan, tilt and skew the whole stage, each at its own speed, while the slime mould grows underneath. The motion runs on the same clock as the simulation, so a video export replays it frame for frame.",
};

/** Version switcher + the controls V2–V4 add to the studio (export note, ⓘ tips, 🎲/♩ flags, beat). */
const SMA_CSS = `
.studio-versions { display: flex; gap: 6px; margin-bottom: clamp(16px,2vw,24px); }
.studio-versions a { font: 500 11px var(--font-mono); letter-spacing: 0.14em; color: var(--fg-dim); border: 1px solid var(--line); border-radius: 999px; padding: 6px 13px; text-decoration: none; transition: color .2s ease, border-color .2s ease; }
.studio-versions a:hover { color: var(--fg); border-color: var(--accent); }
.studio-versions a[aria-current="page"] { color: var(--fg); border-color: var(--fg); }

.studio-exportnote { padding: 6px 8px 8px; color: rgba(255,255,255,0.55); font: 10px/1.45 ui-monospace, monospace; }

/* V3+: the whole stage is shown (contain, not cover), so its shape reads */
.studio-root[data-version="v3"] .studio-visual canvas, .studio-root[data-version="v4"] .studio-visual canvas { object-fit: contain; }

/* V3+: an ⓘ on every control and its tooltip */
.studio-root .lil-gui .controller.has-tip { position: relative; padding-right: 26px; }
.studio-root .studio-info { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 15px; height: 15px; padding: 0; border-radius: 50%; border: 1px solid rgba(255,255,255,0.35); background: transparent; color: rgba(255,255,255,0.7); font: italic 600 9px/13px var(--font-display), serif; text-align: center; cursor: help; }
.studio-root .lil-gui button.studio-info { width: 15px; height: 15px; min-width: 15px; min-height: 15px; max-height: 15px; flex: none; aspect-ratio: 1; border-radius: 50%; line-height: 13px; }
.studio-root .studio-info:hover, .studio-root .studio-info:focus-visible { border-color: #fff; color: #fff; outline: none; }
.studio-root .studio-tip { position: fixed; z-index: 60; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.22); background: rgba(0,0,0,0.92); color: rgba(255,255,255,0.92); font: 11.5px/1.5 var(--font-body), sans-serif; box-shadow: 0 8px 28px rgba(0,0,0,0.5); pointer-events: none; }
.studio-root .studio-tip[hidden] { display: none; }

/* V3+: per-row toggles, 🎲 (RANDOMISE may change it) and ♩ (the metronome remixes it) */
.studio-root .lil-gui .controller.has-flags { position: relative; padding-right: 72px; }
.studio-root .studio-flags { position: absolute; right: 26px; top: 50%; transform: translateY(-50%); display: flex; gap: 3px; }
.studio-root .studio-flag, .studio-root .studio-flag-gap { width: 19px; height: 16px; }
.studio-root .studio-flag { padding: 0; border-radius: 4px; border: 1px solid rgba(255,255,255,0.22); background: transparent; color: rgba(255,255,255,0.45); font: 10px/14px ui-monospace, monospace; text-align: center; cursor: pointer; filter: grayscale(1); opacity: 0.55; }
.studio-root .studio-flag[aria-pressed="true"] { opacity: 1; color: #fff; border-color: rgba(255,255,255,0.6); background: rgba(255,255,255,0.14); }
.studio-root .studio-flag:hover, .studio-root .studio-flag:focus-visible { opacity: 1; outline: none; border-color: #fff; }
.studio-root .studio-beat { position: absolute; left: 14px; bottom: 32px; z-index: 11; display: flex; align-items: center; gap: 10px; padding: 5px 10px; border-radius: 999px; background: rgba(0,0,0,0.6); border: 1px solid rgba(255,255,255,0.18); color: rgba(255,255,255,0.75); font: 10px ui-monospace, monospace; letter-spacing: 0.08em; pointer-events: none; }
.studio-root .studio-beat[hidden] { display: none; }
.studio-root .studio-beat .dots { display: flex; gap: 4px; }
.studio-root .studio-beat i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.22); }
.studio-root .studio-beat i.down { outline: 1px solid rgba(255,255,255,0.4); }
.studio-root .studio-beat i.now { background: #fff; }

/* V3+ panel: a static CONTROLS heading, and folder headers that read as sections */
.studio-root[data-version="v3"] .lil-gui.root > .title, .studio-root[data-version="v4"] .lil-gui.root > .title { pointer-events: none; cursor: default; font-size: 13px; letter-spacing: 0.14em; text-transform: uppercase; padding: 12px 10px; }
.studio-root[data-version="v3"] .lil-gui.root > .title::before, .studio-root[data-version="v4"] .lil-gui.root > .title::before { display: none; }
.studio-root[data-version="v3"] .lil-gui .lil-gui > .title, .studio-root[data-version="v4"] .lil-gui .lil-gui > .title { font-size: 12.5px; font-weight: 600; letter-spacing: 0.04em; height: auto; padding-top: 9px; padding-bottom: 9px; line-height: 1.3; }
.studio-root[data-version="v3"] .lil-gui .lil-gui:not(:first-child), .studio-root[data-version="v4"] .lil-gui .lil-gui:not(:first-child) { margin-top: 10px; }
`;

export default function SmaConfig({ version = "v1" }: { version?: SmaVersion }) {
  const nav = (
    <nav className="studio-versions" aria-label="Version">
      {(Object.keys(HREF) as SmaVersion[]).map((v) => (
        <Link key={v} href={HREF[v]} aria-current={v === version ? "page" : undefined}>{v.toUpperCase()}</Link>
      ))}
    </nav>
  );
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: SMA_CSS }} />
      <StudioShell
        title={TITLE[version]}
        intro={INTRO[version]}
        scaffold={SCAFFOLD}
        load={LOAD[version]}
        nav={nav}
        variant={version}
      />
    </>
  );
}
