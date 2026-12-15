"use client";

import { useEffect, useRef } from "react";
import s from "./HolidayCard.module.css";

/**
 * The street's reflection in the canal, under the letter's section: the same
 * drawing upside down and softened, moved like water. Ripple crests are thin
 * and close together near the bank and widen towards the viewer, and they
 * shift the reflection up and down (as real water does), so it breaks into
 * horizontal bands rather than swaying. Several versions (?water=) for now.
 */

export const WATERS = [
  { id: "calm", label: "Still water" },
  { id: "breeze", label: "Breeze" },
  { id: "glints", label: "Glints" },
  { id: "drops", label: "Raindrops" },
] as const;
export type WaterId = (typeof WATERS)[number]["id"];

const SRC = "/heads-in-harmony/street-engraving.webp";
const IMG_W = 2688;
const IMG_H = 1215;
// The clear strip under the canal edge in the drawing (as a share of its height).
const STRIP = 44 / IMG_H;
// On desktop the quay wall (rows 1079 to 1171) sits below the fold, at the top
// of the section under the letter (as a share of the drawing's width).
const WALL = 92 / IMG_W;
// The reflection has faded out by here (see the mask in the CSS).
const MAX_H = 420;
// Distance offset of the bank: keeps the crests near it fine but not a blur.
const U0 = 22;

const CFG: Record<WaterId, { amp: number; shear: number; seg: number }> = {
  calm: { amp: 1.6, shear: 1.3, seg: 0 },
  breeze: { amp: 2, shear: 0.6, seg: 2.6 },
  glints: { amp: 1.4, shear: 1, seg: 0 },
  drops: { amp: 0.8, shear: 0.6, seg: 0 },
};

/** Wave slope at distance u from the bank: crests every ~5px at the bank, ~80px out. */
function slope(u: number, t: number) {
  const L = Math.log(u) * 30;
  return Math.sin(L - t * 1.1) * 0.55 + Math.sin(L * 1.73 - t * 1.6 + 1.3) * 0.3 + Math.sin(L * 0.53 - t * 0.7 + 4) * 0.15;
}

type Ring = { x: number; y: number; born: number };

export default function CanalReflection({ mode = "calm" }: { mode?: WaterId }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const box = cv?.parentElement;
    if (!cv || !box) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const cfg = CFG[mode];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const img = new Image();
    img.src = SRC;

    // The flipped, softened drawing at the size it is shown, made once per size.
    let flat: HTMLCanvasElement | null = null;
    let geo = { x: 0, w: 0, h: 0, top: 0, cw: 0, ch: 0, dpr: 1 };
    // Bright spots in the reflection (lit windows) where glints can catch.
    let spots: { x: number; y: number; ph: number }[] = [];
    // The CSS sizes the street in vh, which stays put while a phone's address
    // bar comes and goes; window.innerHeight does not, so measure a 100vh box.
    const measureVh = () => {
      const d = document.createElement("div");
      d.style.cssText = "position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none";
      document.body.append(d);
      const v = d.offsetHeight;
      d.remove();
      return v || window.innerHeight;
    };
    let vh100 = measureVh();
    const layout = () => {
      if (!img.complete || !img.naturalWidth) return false;
      const cw = box.clientWidth;
      const ch = box.clientHeight;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      // Same size and place as the street in the section above.
      let w = cw;
      let h = (cw * IMG_H) / IMG_W;
      let x = 0;
      let wall = 0;
      if (window.innerWidth >= 1200) {
        // Desktop: same size and place as the street (see HolidayCard.module.css).
        const vw = window.innerWidth / 100;
        w = Math.min(150 * vw, Math.max(100 * vw, (vh100 - 116) * 2.49));
        h = (w * IMG_H) / IMG_W;
        x = Math.max(24 * vw - w * 0.47, 100 * vw - w);
        // The quay wall hangs into this section, so the water starts below it.
        wall = w * WALL;
      } else if (window.innerWidth <= 980) {
        h = Math.min(vh100 * 0.4, window.innerWidth);
        w = (h * IMG_W) / IMG_H;
        x = (cw - w) * 0.47;
      }
      cv.style.top = `${wall}px`;
      if (geo.cw === cw && geo.ch === ch && geo.w === w && flat) return true;
      geo = { x, w, h, top: -h * STRIP, cw, ch, dpr };
      const vh = Math.min(ch, h, MAX_H);
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(vh * dpr);
      cv.style.height = `${vh}px`;
      flat = document.createElement("canvas");
      flat.width = Math.round(w * dpr);
      flat.height = Math.round(h * dpr);
      const f = flat.getContext("2d", { willReadFrequently: mode === "glints" })!;
      f.filter = "blur(1.2px)";
      f.translate(0, flat.height);
      f.scale(1, -1);
      f.drawImage(img, 0, 0, flat.width, flat.height);
      spots = [];
      if (mode === "glints") {
        const sy0 = Math.max(0, Math.round(-geo.top * dpr));
        const sh = Math.min(flat.height - sy0, Math.round(vh * dpr));
        if (sh > 0) {
          const data = f.getImageData(0, sy0, flat.width, sh).data;
          const grid = Math.round(5 * dpr);
          for (let py = 0; py < sh; py += grid)
            for (let px = 0; px < flat.width; px += grid) {
              const i = (py * flat.width + px) * 4;
              const lum = data[i] * 0.3 + data[i + 1] * 0.55 + data[i + 2] * 0.15;
              const cx = x + px / dpr;
              if (lum > 120 && cx > -10 && cx < cw + 10) spots.push({ x: cx, y: (py + sy0) / dpr + geo.top, ph: Math.random() * 6.28 });
            }
          // Keep it light: a few hundred at most.
          while (spots.length > 400) spots.splice((Math.random() * spots.length) | 0, 1);
        }
      }
      return true;
    };

    const rings: Ring[] = [];
    let nextDrop = 0.6;

    let raf = 0;
    let last = 0;
    let visible = true;
    const draw = (now: number) => {
      if (!flat || !layout()) return;
      const { x, w, top, dpr, cw } = geo;
      const t = now / 1000;
      // A gentler breeze on phones, where the reflection is small.
      const calm = window.innerWidth <= 700 ? 0.6 : 1;
      const H = cv.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, cv.width, H);
      const step = Math.max(1, Math.round(2 * dpr));
      const segW = 36;
      for (let y = 0; y < H; y += step) {
        const yy = y / dpr;
        const u = yy + U0;
        const L = Math.log(u) * 30;
        // Crests tilt the water, so each row shows a slightly higher or lower bit of the street.
        const amp = cfg.amp * calm * (0.3 + u / 90);
        const sy = (yy - top + slope(u, t) * amp) * dpr;
        if (sy < 0 || sy >= flat.height) continue;
        // Each crest also nudges its row sideways a touch, so upright lines go softly zigzag.
        const dx = cfg.shear * slope(u * 1.13, t * 0.9 + 2) * (0.3 + u / 110) * dpr;
        if (!cfg.seg) {
          ctx.drawImage(flat, 0, sy, flat.width, step, x * dpr + dx, y, w * dpr, step);
          continue;
        }
        // Breeze: short stretches of each row slide sideways on their own, so the
        // reflection breaks into dashes, more so further out.
        const hamp = cfg.seg * calm * (0.15 + u / 160);
        for (let cx = 0; cx < cw; cx += segW) {
          const sdx = hamp * Math.sin(cx * 0.031 + L * 0.8 - t * 1.3) * Math.sin(cx * 0.011 - t * 0.4 + L * 0.3);
          const fx = (cx - x) * dpr;
          ctx.drawImage(flat, fx, sy, (segW + 2) * dpr, step, (cx + sdx) * dpr, y, (segW + 2) * dpr, step);
        }
      }

      if (mode === "glints" && spots.length) {
        // Small sparks where a wave faces the light of a window.
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "#fff1d6";
        for (const p of spots) {
          const u = p.y + U0;
          const sp = Math.sin(Math.log(u) * 30 - t * 1.1 + p.x * 0.045 + p.ph);
          if (sp < 0.9) continue;
          const a = Math.pow((sp - 0.9) / 0.1, 2);
          const len = 2 + u * 0.035;
          ctx.globalAlpha = a;
          ctx.fillRect((p.x - len / 2) * dpr, p.y * dpr, len * dpr, Math.max(1, dpr));
        }
      }

      if (mode === "drops") {
        // Now and then a drop lands: a ring spreads out flat on the water and fades.
        if (!reduce && t > nextDrop) {
          rings.push({ x: Math.random() * cw, y: 14 + Math.pow(Math.random(), 0.8) * 300, born: t });
          nextDrop = t + 0.4 + Math.random() * 1.4;
        }
        const LIFE = 3.4;
        for (let i = rings.length - 1; i >= 0; i--) {
          const r = rings[i];
          const age = t - r.born;
          if (age > LIFE || age < 0) {
            rings.splice(i, 1);
            continue;
          }
          const scale = 0.4 + (r.y + U0) / 160; // smaller near the bank, further away
          const fade = Math.pow(1 - age / LIFE, 1.6);
          // Each ring is a bright crest with a dark trough just inside it, so it
          // reads over both the lit and the dark parts of the reflection; a
          // fainter second ring follows.
          for (let k = 0; k < 2; k++) {
            const rad = (3 + (age - k * 0.45) * 24) * scale;
            if (rad <= 3) continue;
            const a = fade * (k ? 0.55 : 1);
            ctx.lineWidth = 1.5 * dpr;
            ctx.globalAlpha = a;
            ctx.strokeStyle = "#fff4e0";
            ctx.beginPath();
            ctx.ellipse(r.x * dpr, r.y * dpr, rad * dpr, rad * 0.24 * dpr, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = a * 0.9;
            ctx.strokeStyle = "#07101e";
            ctx.lineWidth = 2.2 * dpr;
            ctx.beginPath();
            ctx.ellipse(r.x * dpr, r.y * dpr, (rad - 2.2) * dpr, (rad - 2.2) * 0.24 * dpr, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || now - last < 30) return; // about 30 frames a second is plenty for water
      last = now;
      draw(now);
    };
    const start = () => {
      if (!layout()) return;
      if (reduce) draw(0);
      else raf = requestAnimationFrame(frame);
    };
    if (img.complete) start();
    else img.onload = start;

    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cv);
    // Only a real change of size redraws (scrolling on a phone fires resize too).
    const onResize = () => {
      vh100 = measureVh();
      if (layout() && reduce) draw(0);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [mode]);

  return <canvas ref={ref} className={s.reflection} aria-hidden />;
}
