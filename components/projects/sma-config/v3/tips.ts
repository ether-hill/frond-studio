/**
 * SMA Config V3: an ⓘ beside every control, with what it does. The text is
 * written against the engine (./physarum.ts, ./shaders.ts), not guessed from
 * the labels: distances are in simulation pixels, rates are per step, and so
 * on. Keys are "Folder/property", falling back to the bare property.
 */
import type GUI from "lil-gui";

const AUTO = (what: string) =>
  `Lets the ${what} settings that are ticked 🎲 wander on their own, slowly and smoothly, so the pattern keeps changing. Untick 🎲 on a parameter to hold it still. The drift restarts with the run, so an export replays exactly what you saw.`;
const AUTO_SPEED = "How fast the auto-random drift wanders. Low is a slow evolution over minutes; high changes visibly every few seconds.";

export const TIPS: Record<string, string> = {
  // ---- Stage
  "Stage/shape": "The area the slime mould grows in. Square, a rectangle at a chosen aspect ratio, a circle (a round dish inside the frame), or custom pixel dimensions. Changing it rebuilds the stage and restarts the run.",
  "Stage/aspect": "The rectangle's proportions, width to height. 16:9 is landscape video, 9:16 is a phone screen, 4:5 a portrait post.",
  "Stage/width": "Custom stage width in pixels. This is also the exported video's width. The simulation runs at up to 6000 px (less if the GPU cannot), and is scaled beyond that.",
  "Stage/height": "Custom stage height in pixels. This is also the exported video's height. The simulation runs at up to 6000 px (less if the GPU cannot), and is scaled beyond that.",
  "Stage/padding": "An empty margin around the shape, in pixels of the exported video, filled with the surround colour. The slime never grows into it.",
  "Stage/detail": "The simulation's resolution (long edge, px), up to 6000. Sensor distance and step size are measured in these pixels, so a higher detail makes the same settings draw a finer, more intricate network; raise sensor distance and the agent count with it to keep the same look. Above about 2048 it is heavy: the live view slows down a lot, and a GPU that runs out of memory drops back to 2048. Exports above 4096 px are scaled down, which keeps the extra detail as smoother lines.",
  "Stage/edges": "What happens at the edge. Wrap: agents leaving one side come back on the other (not for a circle). Walls: agents bounce off, and trails run along the edge. Open: agents that cross the edge are gone for good, so the network thins from the outside in.",
  "Stage/surround": "The colour outside a circular stage and of the padding.",
  "Stage/seed": "The number every run is generated from: starting positions and each step's random turns. The same seed with the same settings replays the same run. Type one in to go back to it.",
  "Stage/lockSeed": "Keep the seed when you press RESTART or change preset, so the run replays identically. Off, every restart rolls a new seed.",

  // ---- GPU
  gpu: "How much of the GPU the studio may use. After each frame it waits for the GPU to finish, then leaves it idle for the rest of its share, so other apps stay responsive. Auto takes everything for small stages and less as detail rises (60% around 2048, 40% around 3000, 30% at 6000). Lower shares make the live view and exports slower, not different. Saved for this browser, not in presets.",

  // ---- Metronome
  "Metronome/on": "Start the metronome. Every bar, the parameters ticked ♩ jump to a new random mix, drawn around your own settings. Turning it off puts your settings back.",
  bpm: "Beats per minute. With the bar length, this sets how often a remix lands: a bar lasts bar length × 60 / bpm seconds.",
  beats: "How many beats make a bar, and so how many beats between remixes. 4 at 120 bpm remixes every 2 seconds; 16 at 120 bpm every 8.",
  amount: "How far each remix strays from your settings. 0 changes nothing; 0.3 nudges; 1 can land anywhere in each parameter's range (the same ranges as RANDOMISE).",
  glide: "0 cuts to the new mix on the downbeat. Higher values ease into it over that fraction of the bar, so 1 morphs continuously from one mix to the next.",
  keep: "Make the mix on screen your own settings. The metronome then remixes around these instead.",
  all: "Tick every remixable parameter, colours included.",
  none: "Untick every parameter; they go back to your settings.",
  // (each parameter row also carries 🎲: RANDOMISE may change it, and ♩: the metronome remixes it)

  // ---- 🎲 per folder
  "Stage/dice": "Pick a random shape (square, rectangle or circle), aspect ratio and edge behaviour. Restarts the run. Custom pixel sizes are left alone.",
  "Metronome/dice": "Pick a random tempo, bar length, remix amount and glide.",
  "Sensing/dice": "Randomise this folder's parameters that are ticked 🎲 (sensor angle, distance, turn speed, step size, species avoid).",
  "Trail/dice": "Randomise this folder's parameters that are ticked 🎲 (deposit, decay, diffuse).",
  "Look/dice": "Randomise the colour mode, intensity, gamma and colours that are ticked 🎲.",
  "Agents/dice": "Pick a random spawn (if ticked 🎲) and species count. Restarts the run.",

  // ---- auto-random jump (Sensing, Trail, Look)
  jump: "Instead of wandering smoothly, jump: every interval below, the ticked 🎲 parameters in this folder snap to a new random value. Ticking it turns auto-random on. The jumps come from the seed and the run's clock, so an export has the same jumps at the same moments.",
  ms: "How often to jump, in milliseconds (1000 = once a second). The shortest is 16 ms, about one frame; anything faster than the live frame rate just jumps every frame.",

  // ---- Sensing
  "Sensing/on": AUTO("sensing"),
  "Sensing/speed": AUTO_SPEED,
  sensorAngle: "The angle between an agent's centre sensor and its left and right sensors. Narrow angles give long, straight veins; wide angles give tight, curly cells.",
  sensorDist: "How far ahead each agent sniffs for trail, in simulation pixels. Longer reach gives bigger cells and a coarser network; short reach gives a fine mesh.",
  turnSpeed: "How far an agent turns in one step toward the stronger scent. Low turns give smooth, sweeping paths; high turns give a jittery, dense mesh.",
  stepSize: "How far an agent moves each step, in simulation pixels. Bigger steps spread the network faster and leave thinner, more broken trails.",
  avoid: "With two or three species: how strongly an agent is repelled by other species' trails. 0 ignores them; 1 avoids them hard, so the species split the stage into territories.",

  // ---- Trail
  "Trail/on": AUTO("trail"),
  "Trail/speed": AUTO_SPEED,
  deposit: "How much trail each agent lays down every step. More makes brighter, thicker paths that saturate quickly; less makes faint, delicate ones.",
  decay: "How much of the trail survives each step (0.90 keeps 90%). High values leave long-lasting paths the network keeps reinforcing; low values keep only the paths in use right now.",
  diffuse: "How much the trail blurs into neighbouring pixels each step. 0 keeps lines crisp and thin; 1 spreads them into soft, wide halos.",
  stepsPerFrame: "How many simulation steps run per displayed frame. Higher grows the pattern faster but costs more GPU time; the live frame rate drops, exports are just slower to render.",

  // ---- Look
  "Look/on": AUTO("colour"),
  "Look/speed": AUTO_SPEED,
  displayMode: "Palette: trail density is coloured from background, through low, to high (first species only). RGB: each species is drawn in its own colour, added over the background.",
  "Look/bg": "The colour where there is no trail.",
  "Look/lo": "Palette mode: the colour of faint to medium trail.",
  "Look/hi": "Palette mode: the colour of the densest trail.",
  colR: "RGB mode: the colour of species 1.",
  colG: "RGB mode: the colour of species 2.",
  colB: "RGB mode: the colour of species 3.",
  "Look/intensity": "Multiplies the trail before it is coloured. Higher brightens everything and pushes more of the network into the high colour.",
  gamma: "The brightness curve. Below 1 lifts faint trails, so the fine wisps show; above 1 hides them, leaving only the strong veins.",

  // ---- Touch
  mouseFood: "Press and drag on the stage to lay an invisible scent the agents are drawn to. This sets how strong it is; 0 turns touch off. It is not part of an export.",
  foodRadius: "How wide the cursor's scent spreads, in simulation pixels.",

  // ---- Agents
  count: "How many agents there are. More gives a denser, smoother network and costs more GPU time. Changing it restarts the run.",
  species: "One to three populations, each laying its own trail and following mostly its own. Use with species avoid and RGB colour. Changing it restarts the run.",
  spawn: "Where the agents start. Center: a small disc in the middle. Ring: a circle, facing inward. Random: scattered over the whole stage. Changing it restarts the run.",

  // ---- Soundscape
  sound: "Start or stop the generative soundscape: layered tones, drones and pulses with reverb. When it is on, the export includes it, rendered from its exact current settings.",
  randomise: "Roll a new soundscape: a new chord, voices and mix.",
  "Soundscape/soundEveryBar": "With the metronome on, roll a new soundscape on every bar as well, crossfading over a second and a half. Bar 0 is the one you chose; the rest come from the seed, so an export has the same changes at the same moments.",
  grow: "Lets the soundscape evolve on its own: voices fade in, fade out and drift every few seconds.",
  volume: "The soundscape's loudness, live and in exports.",

  // ---- Export video
  size: "The video's long edge in pixels; the other side follows the stage's shape. Custom stages use their own width and height instead. Kept within 4096 a side and 8.9 megapixels so the file plays everywhere.",
  fps: "Frames per second of the video. The simulation runs at the same speed whatever you pick, so 24, 30 and 60 show the same growth in the same time, just more or fewer frames of it.",
  seconds: "The length of the clip, from the first frame of the run.",
  quality: "Compression. Higher keeps fine filaments crisp and makes bigger files; the line underneath estimates the size.",
  rec: "Render the clip: the current run is replayed from its first frame (same seed) and each frame is drawn and encoded to an H.264 MP4. Nothing is recorded from the screen. The controls lock until it finishes.",

  // ---- Save preset
  save: "Save everything (behaviour, look, auto drift, stage, seed, soundscape, export settings) under a name. It appears under Saved in the preset menu, in this browser.",
  update: "Overwrite the selected saved preset with the current settings.",
  remove: "Delete the selected saved preset from this browser.",
  copy: "Copy a link that carries every setting. Anyone opening it gets this exact setup.",
  download: "Download the settings as a .json file, to keep or share.",
  load: "Load a .json preset file. It is applied and added to your saved presets.",

  // ---- Controls (top level)
  undo: "Undo the last change to a setting, a preset pick or RANDOMISE (⌘Z / Ctrl+Z). The run carries on with the old value; it does not rewind.",
  redo: "Redo what you undid (⇧⌘Z / Ctrl+Y).",
  pause: "Stop or resume the simulation (space bar). Same as the STOP / PLAY button.",
  savePNG: "Save the current frame as a PNG at the stage's simulation size (key: S).",
};

/** Put an ⓘ on every controller that has a tip, with one shared tooltip. */
export function attachTips(gui: GUI, host: HTMLElement): () => void {
  const tip = document.createElement("div");
  tip.className = "studio-tip";
  tip.id = "studio-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  host.appendChild(tip);
  let owner: HTMLElement | null = null;

  const show = (btn: HTMLElement, text: string) => {
    owner = btn;
    tip.textContent = text;
    tip.hidden = false;
    btn.setAttribute("aria-describedby", tip.id);
    // to the left of the icon (the panel is on the right), clamped to the window
    const r = btn.getBoundingClientRect();
    const w = Math.min(300, window.innerWidth - 24);
    tip.style.width = `${w}px`;
    let left = r.left - w - 10;
    if (left < 12) left = Math.min(window.innerWidth - w - 12, r.right + 10);
    if (left < 12) left = 12;
    tip.style.left = `${left}px`;
    const h = tip.offsetHeight;
    tip.style.top = `${Math.max(12, Math.min(window.innerHeight - h - 12, r.top + r.height / 2 - h / 2))}px`;
  };
  const hide = () => {
    owner?.removeAttribute("aria-describedby");
    owner = null;
    tip.hidden = true;
  };

  for (const c of gui.controllersRecursive()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const folder = (c.parent as any)._title as string;
    const text = TIPS[`${folder}/${c.property}`] ?? TIPS[c.property];
    if (!text) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "studio-info";
    btn.textContent = "i";
    // the visible label can change (button states), so read it when needed
    btn.setAttribute("aria-label", "What this does");
    btn.addEventListener("mouseenter", () => show(btn, text));
    btn.addEventListener("mouseleave", hide);
    btn.addEventListener("focus", () => show(btn, text));
    btn.addEventListener("blur", hide);
    btn.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); hide(); } });
    btn.addEventListener("click", (e) => { e.stopPropagation(); if (owner === btn) hide(); else show(btn, text); });
    c.domElement.classList.add("has-tip");
    c.domElement.appendChild(btn);
  }
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
  const onScroll = () => hide();
  window.addEventListener("keydown", onKey, true); // capture: other handlers may swallow Escape
  window.addEventListener("scroll", onScroll, true);
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("scroll", onScroll, true);
    tip.remove();
  };
}
