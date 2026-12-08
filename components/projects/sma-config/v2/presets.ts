import { DEFAULTS, type Params } from "../engine/physarum";
import type { Version } from "../engine/versions";

/**
 * SMA Config V2 — ten presets bred from the five on V1 (Aurora Veil,
 * Monochrome Drift, Blue Field, Starseed, Bubble Gum). Each starts from its
 * parent's parameters, written out in full below so it is reproducible on its
 * own, and changes only what the label says: the palette, the motion, or the
 * species mix. `parent` is documentation for whoever edits these next.
 */
type V2Preset = Version & { parent: string };

const p = (over: Partial<Params>): Params => ({ ...DEFAULTS, ...over });

// The parents, as V1 defines them (versions.ts v6/v7, playground3 EXTRA_PRESETS).
const AURORA: Partial<Params> = {
  agentTexW: 512, sensorAngle: 13, sensorDist: 22, turnSpeed: 15, stepSize: 1,
  deposit: 0.04, decay: 0.832, diffuse: 0, stepsPerFrame: 6, intensity: 3.15, gamma: 0.3,
  bg: "#060410", lo: "#2a1457", hi: "#9d7bff", spawn: "ring", species: 1, avoid: 1,
  mouseFood: 0, foodRadius: 36, displayMode: "rgb", colR: "#ffffff", colG: "#22e0c8", colB: "#ffd23d",
};
const MONO: Partial<Params> = {
  agentTexW: 256, sensorAngle: 20, sensorDist: 14, turnSpeed: 32, stepSize: 1.7,
  deposit: 0.09, decay: 0.89, diffuse: 0, stepsPerFrame: 3, intensity: 3, gamma: 0.3,
  bg: "#000000", lo: "#3a3a3a", hi: "#ffffff", spawn: "random", species: 1, avoid: 0,
  mouseFood: 0, foodRadius: 36, displayMode: "palette",
};
const BLUE: Partial<Params> = {
  agentTexW: 256, sensorAngle: 6.341, sensorDist: 8.739, turnSpeed: 26.023, stepSize: 1.7,
  deposit: 0.09, decay: 0.9052, diffuse: 0.0353, stepsPerFrame: 3, spawn: "random",
  bg: "#04060a", lo: "#0b3a6b", hi: "#7df3ff", intensity: 3, gamma: 0.3,
  displayMode: "palette", species: 1, avoid: 0,
};
const STARSEED: Partial<Params> = {
  agentTexW: 512, sensorAngle: 10, sensorDist: 7, turnSpeed: 23, stepSize: 1.5,
  deposit: 0.04, decay: 0.815, diffuse: 0, stepsPerFrame: 3, intensity: 3.15, gamma: 0.3,
  bg: "#1a1438", lo: "#2a1457", hi: "#a8963e", spawn: "ring", species: 2, avoid: 0,
  mouseFood: 0, foodRadius: 36, displayMode: "rgb", colR: "#e1c45b", colG: "#937a34", colB: "#ffd23d",
};
const BUBBLE: Partial<Params> = {
  agentTexW: 256, sensorAngle: 26, sensorDist: 24, turnSpeed: 45.383, stepSize: 2.6,
  deposit: 0.5888, decay: 0.899, diffuse: 0.1, stepsPerFrame: 3, intensity: 0.865, gamma: 0.4859,
  bg: "#2b1226", lo: "#5a2490", hi: "#f0a8ec", spawn: "center", species: 3, avoid: 0.28,
  mouseFood: 0, foodRadius: 36, displayMode: "rgb", colR: "#b65e77", colG: "#c7527b", colB: "#f47c94",
};

export const V2_PRESETS: V2Preset[] = [
  {
    id: "dusk", parent: "Aurora Veil", label: "Aurora Dusk", blurb: "",
    params: p({ ...AURORA, bg: "#120509", lo: "#5a1a3a", hi: "#ff9a6b", colR: "#ffc49a" }),
  },
  {
    id: "twinveil", parent: "Aurora Veil", label: "Twin Veil", blurb: "",
    params: p({ ...AURORA, species: 2, avoid: 1, colR: "#f4efe4", colG: "#9d7bff" }),
  },
  {
    id: "graphite", parent: "Monochrome Drift", label: "Graphite", blurb: "",
    params: p({ ...MONO, sensorDist: 22, turnSpeed: 19, stepSize: 1.3, decay: 0.9, intensity: 2.4, lo: "#262626", hi: "#cfcfcf" }),
  },
  {
    id: "negative", parent: "Monochrome Drift", label: "Negative Drift", blurb: "",
    params: p({ ...MONO, bg: "#f2efe8", lo: "#9a958c", hi: "#0d0d0d" }),
  },
  {
    id: "deepfield", parent: "Blue Field", label: "Deep Field", blurb: "",
    params: p({ ...BLUE, sensorAngle: 8, bg: "#020a06", lo: "#0b4d3a", hi: "#7dffc4" }),
  },
  {
    id: "uvfield", parent: "Blue Field", label: "Ultraviolet Field", blurb: "",
    params: p({ ...BLUE, sensorAngle: 7.5, deposit: 0.07, intensity: 2.6, bg: "#06020c", lo: "#3b0b6b", hi: "#e07dff" }),
  },
  {
    id: "solarseed", parent: "Starseed", label: "Solar Seed", blurb: "",
    params: p({ ...STARSEED, turnSpeed: 27, intensity: 2.2, decay: 0.8, bg: "#140603", lo: "#4a1606", hi: "#ff9a3d", colR: "#ff9a3d", colG: "#b5401c", colB: "#ffd23d" }),
  },
  {
    id: "iceseed", parent: "Starseed", label: "Ice Seed", blurb: "",
    params: p({ ...STARSEED, bg: "#07111f", lo: "#123a5c", hi: "#cfe8ff", colR: "#cfe8ff", colG: "#6f9fd6", colB: "#ffffff" }),
  },
  {
    id: "mint", parent: "Bubble Gum", label: "Mint Gum", blurb: "",
    params: p({ ...BUBBLE, bg: "#071c18", lo: "#0f5246", hi: "#a8f0d8", colR: "#5eb69a", colG: "#3fa58a", colB: "#9cf4d4" }),
  },
  {
    id: "lava", parent: "Bubble Gum", label: "Lava Gum", blurb: "",
    params: p({ ...BUBBLE, sensorDist: 30, turnSpeed: 55, avoid: 0.4, bg: "#1c0705", lo: "#7a1a00", hi: "#ffb04a", colR: "#d9482b", colG: "#ff7a2f", colB: "#ffc04a" }),
  },
];
