"use client";

import { useEffect, useRef } from "react";
import { drawAir, type Mote } from "./air";
import s from "./HolidayCard.module.css";

/**
 * The air from the original page: glitter and bokeh falling on a light
 * breeze, with soft shafts of light. The specks belong to the page, so the
 * layer is cut into window-high canvases stacked down the page that scroll
 * with it like any other content (no catching up with the scroll, so no
 * jitter on phones). Only the canvases in or near view are drawn, and the
 * others give their memory back. Motion is timed, so a slow frame never
 * slows it.
 */
export default function AirCanvas({ front = false }: { front?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = ref.current;
    if (!layer) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motes: Mote[] = [];
    const tiles: { cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D; top: number; on: boolean }[] = [];
    // Tile height: one 100vh, measured, so it stays put while a phone's address bar moves.
    const measureVh = () => {
      const d = document.createElement("div");
      d.style.cssText = "position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none";
      document.body.append(d);
      const v = d.offsetHeight;
      d.remove();
      return v || window.innerHeight;
    };
    let T = measureVh();
    const onResize = () => (T = measureVh());
    window.addEventListener("resize", onResize);
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const W = layer.clientWidth;
      const H = layer.clientHeight;
      if (!W || !H) return;
      const n = Math.ceil(H / T);
      while (tiles.length < n) {
        const cv = document.createElement("canvas");
        cv.className = s.airCanvas;
        layer.append(cv);
        tiles.push({ cv, ctx: cv.getContext("2d")!, top: 0, on: false });
      }
      while (tiles.length > n) tiles.pop()!.cv.remove();
      // The part of the page in view (with a margin), in the layer's own coordinates.
      const y0 = -layer.getBoundingClientRect().top - 200;
      const y1 = y0 + window.innerHeight + 400;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const step = last ? Math.min(3, (now - last) / (1000 / 60)) : 1;
      last = now;
      let moved = false;
      tiles.forEach((t, i) => {
        const top = i * T;
        const h = Math.min(T, H - top);
        if (t.top !== top || t.cv.style.height !== `${h}px`) {
          t.top = top;
          t.cv.style.top = `${top}px`;
          t.cv.style.height = `${h}px`;
        }
        const show = top < y1 && top + h > y0;
        if (!show) {
          if (t.on) {
            t.cv.width = 0;
            t.cv.height = 0;
            t.on = false;
          }
          return;
        }
        t.on = true;
        if (t.cv.width !== Math.round(W * dpr) || t.cv.height !== Math.round(h * dpr)) {
          t.cv.width = Math.round(W * dpr);
          t.cv.height = Math.round(h * dpr);
        }
        const ctx = t.ctx;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, h);
        ctx.translate(0, -top);
        // The specks move once a frame, with the first canvas drawn.
        drawAir(ctx, motes, "fall", W, H, 0, reduce, 1, !moved, moved ? 0 : step, [top, top + h]);
        moved = true;
        ctx.globalAlpha = 1;
      });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      tiles.forEach((t) => t.cv.remove());
    };
  }, []);
  return <div ref={ref} className={front ? `${s.airLayer} ${s.airFront}` : s.airLayer} aria-hidden />;
}
