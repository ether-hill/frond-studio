// The air from the original Heads in Harmony page ("fall": glitter, bokeh and
// soft shafts of light), copied unchanged from HeadsInHarmony.tsx.

// What floats in the air (experiment). Pick with ?air=.
export const AIRS = [
  { id: "snow", label: "Snow" },
  { id: "glitter", label: "Glitter" },
  { id: "bokeh", label: "Glitter + bokeh" },
  { id: "bokeh-page", label: "Bokeh in the page" },
  { id: "breeze", label: "Bokeh on a breeze" },
  { id: "fall", label: "Falling, light breeze" },
  { id: "plume", label: "Glitter plume" },
  { id: "gold", label: "Gold dust" },
] as const;
export type AirId = (typeof AIRS)[number]["id"];

/** The sun's angle from the vertical: shafts slant down to the right. */
const SUN_SLOPE = Math.tan((22 * Math.PI) / 180);

/** One speck of glitter: depth z (0 far, 1 near) sets size, speed and focus. */
export type Mote = { x: number; y: number; z: number; vx: number; vy: number; ph: number; tw: number; soft: boolean; age: number };

function newMote(w: number, h: number, air: AirId, anywhere: boolean): Mote {
  const z = Math.random();
  const soft = air === "bokeh" || air === "bokeh-page" || air === "breeze" || air === "fall" ? Math.random() < 0.12 : air === "plume" ? Math.random() < 0.06 : false;
  // The plume rises in a loose column through the middle of the window.
  const y = anywhere ? Math.random() * h : air === "plume" ? h + 10 : -10;
  // With sunlight, about a third of the dust gathers in the main shaft, as in
  // a sunbeam through trees; the rest is spread about and mostly unlit.
  const sunny = air === "bokeh" || air === "bokeh-page" || air === "breeze" || air === "fall";
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  const x =
    air === "plume"
      ? w * (0.5 + (Math.random() + Math.random() + Math.random() - 1.5) * 0.28)
      : sunny && Math.random() < 0.2
        ? w * (0.36 + gauss() * 0.075) + y * SUN_SLOPE
        : Math.random() * w;
  return {
    x,
    y,
    z,
    vx: (Math.random() - 0.5) * 0.08,
    vy: air === "plume" ? -(0.08 + z * 0.25) : air === "gold" ? 0.03 + z * 0.08 : 0.05 + z * 0.18,
    ph: Math.random() * 6.28,
    tw: 0.02 + Math.random() * 0.06,
    soft,
    age: 0,
  };
}

/** Glitter: fine specks that drift and twinkle, a few near ones out of focus. */
/**
 * The breeze: a slow, smooth wind that changes across the stage and over
 * time, so specks drift sideways, eddy and sometimes rise before settling.
 */
function breeze(x: number, y: number, t: number) {
  const u = Math.sin(y * 0.0045 + t * 0.00021) * 0.3 + Math.sin((x + y) * 0.0021 - t * 0.00013) * 0.18;
  const v = Math.cos(x * 0.0038 - t * 0.00017) * 0.22 + Math.sin((x - y) * 0.0027 + t * 0.00011) * 0.12 - 0.04;
  return [u, v];
}

export function drawAir(ctx: CanvasRenderingContext2D, motes: Mote[], air: AirId, w: number, h: number, lift: number, reduce: boolean, alpha = 1, move = true, step = 1, view?: [number, number]) {
  // view: the band of the area (top, bottom) that is on screen; specks
  // outside it still move but are not drawn.
  // step: frames of motion this draw stands for (1 at 60 fps), so the speed is
  // the same whatever the frame rate.
  const now = performance.now();
  // A steady amount for the area: glitter is already everywhere when the page
  // opens, and any speck added later appears in place, fading in, never in a batch.
  const inPage = air === "bokeh-page" || air === "breeze" || air === "fall";
  // The holiday card ("fall") spreads its glitter over the whole page, a
  // little denser than the original.
  const target = reduce
    ? 0
    : Math.round(Math.min(air === "plume" ? 260 : air === "fall" ? 4000 : inPage ? 900 : 340, (w * h) / (air === "fall" ? 1400 : inPage ? 1700 : 4200)));
  const first = motes.length === 0;
  while (motes.length < target) {
    const m = newMote(w, h, air, true);
    if (first) m.age = 999;
    motes.push(m);
  }
  if (motes.length > target + 40) motes.length = target;
  const warm = air === "gold";
  // Sunlight: a few soft shafts slanting down from the upper left, drifting
  // slowly; glitter inside a shaft catches the light.
  const sunny = air === "bokeh" || air === "bokeh-page" || air === "breeze" || air === "fall";
  const slope = SUN_SLOPE;
  const shafts = sunny
    ? [
        // One broad main shaft and two thin ones, as through trees.
        { c: 0.36, wd: 0.075, a: 1 },
        { c: 0.6, wd: 0.03, a: 0.55 },
        { c: 0.14, wd: 0.025, a: 0.4 },
      ].map((sh, k) => ({ ...sh, c: sh.c + Math.sin(now * 0.00005 + k * 1.7) * 0.025, a: sh.a * (0.75 + 0.25 * Math.sin(now * 0.0002 + k)) }))
    : [];
  // Where a point sits across the shafts: 0 in shade, up to about 1 in the light.
  const sunAt = (x: number, y: number) => {
    if (!sunny) return 0;
    const u = (x - y * slope) / w;
    let v = 0;
    for (const sh of shafts) v += sh.a * Math.exp(-(((u - sh.c) / sh.wd) ** 2));
    return Math.min(1, v) * (1 - (y / h) * 0.5);
  };
  if (sunny) {
    ctx.save();
    for (const sh of shafts) {
      const x0 = (sh.c - sh.wd * 1.8) * w;
      const x1 = (sh.c + sh.wd * 1.8) * w;
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, "rgba(255,236,196,0)");
      // The shaft itself is barely there; the dust in it shows the light.
      g.addColorStop(0.5, `rgba(255,236,196,${0.06 * sh.a})`);
      g.addColorStop(1, "rgba(255,236,196,0)");
      // Slant the shaft and fade it towards the floor.
      const t = ctx.getTransform();
      ctx.setTransform(t.a, 0, t.a * slope, t.d, t.e, t.f);
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, x1 - x0, h);
    }
    ctx.restore();
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  for (let i = motes.length - 1; i >= 0; i--) {
    const m = motes[i];
    if (move) m.ph += m.tw * (1 + lift) * step;
    if (!move) {
      // drawn a second time this frame (during the cross-fade): no motion
    } else if (air === "breeze") {
      // Drift with the wind, which near specks feel more; gravity is faint, so they hang about.
      const [u, v] = breeze(m.x, m.y, now);
      const k = 0.4 + m.z * 0.6;
      m.x += (m.vx + u * k) * step;
      m.y += (m.vy * 0.35 + v * k) * step;
    } else if (air === "fall") {
      // Falling as it should, with a light breeze nudging it sideways and
      // now and then holding a speck up for a moment.
      const [u, v] = breeze(m.x, m.y, now);
      const k = 0.4 + m.z * 0.6;
      m.x += (m.vx + u * k * 0.45) * step;
      m.y += (m.vy * 0.8 + Math.min(0, v) * k * 0.3) * step;
    } else {
      m.x += (m.vx + Math.sin(m.ph * 0.3) * 0.12 * (0.3 + m.z)) * step;
      m.y += m.vy * step;
    }
    // Off one edge, back in at the opposite one, so the spread stays even.
    if (!move) {
      // positions already updated this frame
    } else if (air !== "plume") {
      if (m.y > h + 12) m.y -= h + 22;
      else if (m.y < -12) m.y += h + 22;
      if (m.x > w + 12) m.x -= w + 22;
      else if (m.x < -12) m.x += w + 22;
    } else if (m.y < -12 || m.x < -12 || m.x > w + 12) {
      motes[i] = newMote(w, h, air, false);
      continue;
    }
    if (move) m.age += step;
    if (view && (m.y < view[0] - 30 || m.y > view[1] + 30)) continue;
    const fade = Math.min(1, m.age / 90);
    // Twinkle: mostly dim, a sharp flash now and then.
    const s = (Math.sin(m.ph) + 1) / 2;
    const flash = Math.pow(s, 6);
    if (m.soft) {
      const lit = sunAt(m.x, m.y);
      const r = 4 + m.z * 9 + (sunny ? lit * 4 : 0);
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
      // In the sun the bokeh glows; in the shade it nearly disappears.
      const a = (sunny ? 0.09 + 0.06 * s + 0.3 * lit : 0.1 + 0.12 * s) * fade;
      g.addColorStop(0, `rgba(235,240,255,${a})`);
      g.addColorStop(0.6, `rgba(235,240,255,${a * 0.6})`);
      g.addColorStop(1, "rgba(235,240,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    // Just circles: size from depth, a little larger as it flashes.
    const r = 0.35 + m.z * (warm ? 1.1 : 0.9) + flash * 0.5;
    const lit = sunAt(m.x, m.y);
    const base = 0.18 + 0.25 * m.z + flash * 0.6;
    const a = (sunny ? base * (0.7 + 0.9 * lit) : base) * fade;
    ctx.fillStyle = warm ? `rgba(255,214,140,${a})` : `rgba(240,245,255,${a})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}
