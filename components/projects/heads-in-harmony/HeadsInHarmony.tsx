"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Cormorant_Garamond } from "next/font/google";
import { Choir, PART_IDS, type PartId } from "./choir";
import { HEADS, type Head } from "./heads";
import { MANIFESTS, loadManifest, preloadVoices, type NarrationInfo, type TakeInfo, type VoiceSet } from "./voices";
import s from "./HeadsInHarmony.module.css";

const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--hh-serif",
});

// ---------------------------------------------------------------------------
// Sunburst: fixed, seeded rays so server and client markup match
// ---------------------------------------------------------------------------

// Rounded so server and browser print identical attributes.
const round = (v: number) => Math.round(v * 100) / 100;

const RAYS = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out: { x1: number; y1: number; x2: number; y2: number; w: number }[] = [];
  const n = 150;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.02;
    const r0 = 150 + rnd() * 60;
    const r1 = 520 + rnd() * 460;
    out.push({
      x1: round(Math.cos(a) * r0),
      y1: round(Math.sin(a) * r0),
      x2: round(Math.cos(a) * r1),
      y2: round(Math.sin(a) * r1),
      w: rnd() < 0.18 ? 1.6 : 0.9,
    });
  }
  return out;
})();

// The season's wreath is a photo (public/heads-in-harmony/wreath.webp): a
// slim ring whose open centre (x 24–76%, y 22–65% above the bow) holds the greeting.


type Extra = "bells" | "horns";
const EXTRAS: Extra[] = ["bells", "horns"];
/** Everything the play controls can turn on: six heads and two extras. */
type Item = PartId | Extra;
const ITEMS: Item[] = [...PART_IDS, ...EXTRAS];
const isExtra = (i: Item): i is Extra => i === "bells" || i === "horns";
/** Auto-mix makes one change every two bars (80 BPM). */
const AUTO_TICK_MS = 6000;

/** A falling flake: a soft dot, or now and then a small six-armed crystal. */
type Flake = { x: number; y: number; r: number; vy: number; ph: number; crystal: boolean; spin: number; alpha: number };

export default function HeadsInHarmony() {
  const choirRef = useRef<Choir | null>(null);

  const [on, setOn] = useState<Record<PartId, boolean>>(
    () => Object.fromEntries(PART_IDS.map((id) => [id, false])) as Record<PartId, boolean>,
  );
  const count = PART_IDS.filter((id) => on[id]).length;

  // Takes per head (back / next arrows), listed by each head's manifest.
  const [takes, setTakes] = useState<Record<PartId, string[]>>(
    () => Object.fromEntries(PART_IDS.map((id) => [id, ["Take 1"]])) as Record<PartId, string[]>,
  );
  const [take, setTake] = useState<Record<PartId, number>>(
    () => Object.fromEntries(PART_IDS.map((id) => [id, 0])) as Record<PartId, number>,
  );
  const [loadingTake, setLoadingTake] = useState<PartId | null>(null);
  const takeRef = useRef(take);
  takeRef.current = take;

  // Start loading every voice as soon as the page opens, and list the takes.
  useEffect(() => {
    void preloadVoices().catch(() => {});
    loadManifest<TakeInfo[]>(MANIFESTS.mercury)
      .then((list) => setTakes((prev) => ({ ...prev, mercury: list.map((l) => l.label ?? `Loop ${l.take}`) })))
      .catch(() => {});
    loadManifest<TakeInfo[]>(MANIFESTS.apollo)
      .then((list) => setTakes((prev) => ({ ...prev, apollo: list.map((l) => `Choir ${l.take}`) })))
      .catch(() => {});
    loadManifest<TakeInfo[]>(MANIFESTS.bacchus)
      .then((list) => setTakes((prev) => ({ ...prev, bacchus: list.map((l) => l.label ?? `Tenor ${l.take}`) })))
      .catch(() => {});
    loadManifest<VoiceSet[]>(MANIFESTS.ceres)
      .then((list) => setTakes((prev) => ({ ...prev, ceres: list.map((l) => l.label) })))
      .catch(() => {});
    loadManifest<NarrationInfo[]>(MANIFESTS.diana)
      .then((list) => setTakes((prev) => ({ ...prev, diana: list.map((l) => l.label) })))
      .catch(() => {});
  }, []);

  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headRefs = useRef<Partial<Record<PartId, HTMLButtonElement>>>({});
  const countRef = useRef(0);
  countRef.current = count;

  const getChoir = useCallback(() => {
    if (!choirRef.current) {
      choirRef.current = new Choir(takeRef.current);
    }
    return choirRef.current;
  }, []);

  const toggle = useCallback(
    (id: PartId, force?: boolean) => {
      const choir = getChoir();
      const next = force ?? !choir.isOn(id);
      void choir.set(id, next);
      setOn((prev) => ({ ...prev, [id]: next }));
    },
    [getChoir],
  );

  const chooseTake = useCallback(
    async (id: PartId, next: number) => {
      setTake((prev) => ({ ...prev, [id]: next }));
      const choir = getChoir();
      setLoadingTake(id);
      try {
        await choir.setTake(id, next);
      } finally {
        setLoadingTake((cur) => (cur === id ? null : cur));
      }
    },
    [getChoir],
  );

  const cycle = useCallback(
    async (id: PartId, dir: 1 | -1) => {
      const n = takes[id].length;
      await chooseTake(id, (((takeRef.current[id] + dir) % n) + n) % n);
      // Hearing it is the point: wake the head if it is silent.
      if (!getChoir().isOn(id)) toggle(id, true);
    },
    [takes, chooseTake, getChoir, toggle],
  );

  // The extras, outside the six voices: the wreath's sleigh bells and the heavenly horns.
  const [extras, setExtras] = useState({ bells: false, horns: false });
  const toggleExtra = useCallback(
    (id: "bells" | "horns", force?: boolean) => {
      const choir = getChoir();
      const next = force ?? !choir.isExtraOn(id);
      void choir.setExtra(id, next);
      setExtras((prev) => ({ ...prev, [id]: next }));
    },
    [getChoir],
  );

  const setItem = useCallback(
    (item: Item, value: boolean) => (isExtra(item) ? toggleExtra(item, value) : toggle(item, value)),
    [toggle, toggleExtra],
  );
  const isItemOn = (item: Item) => {
    const choir = choirRef.current;
    if (!choir) return false;
    return isExtra(item) ? choir.isExtraOn(item) : choir.isOn(item);
  };

  // Auto-mix: a random play mode that builds the mix up and thins it out over time.
  const [autoMix, setAutoMix] = useState(false);

  /** Play all: every head, the bells and the horns. */
  const playAll = useCallback(() => {
    setAutoMix(false);
    ITEMS.forEach((i) => setItem(i, true));
  }, [setItem]);

  /** Stop: everything quiet, auto-mix off. */
  const stopAll = useCallback(() => {
    setAutoMix(false);
    if (!choirRef.current) return;
    ITEMS.forEach((i) => setItem(i, false));
  }, [setItem]);

  /** Randomise: a fresh take for every head and a random handful of voices (sometimes bells or horns). */
  const randomise = useCallback(() => {
    setAutoMix(false);
    for (const id of PART_IDS) {
      const n = takes[id].length;
      if (n > 1) void chooseTake(id, Math.floor(Math.random() * n));
    }
    const heads = [...PART_IDS].sort(() => Math.random() - 0.5);
    const k = 2 + Math.floor(Math.random() * 4);
    heads.forEach((id, i) => toggle(id, i < k));
    EXTRAS.forEach((e) => toggleExtra(e, Math.random() < 0.35));
  }, [takes, chooseTake, toggle, toggleExtra]);

  // The auto-mix walk: a target size that climbs to a peak, holds, falls to a
  // lull and climbs again; each tick adds, drops or swaps one part (or changes
  // a take) to move toward it.
  const takesRef = useRef(takes);
  takesRef.current = takes;
  useEffect(() => {
    if (!autoMix) return;
    const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
    const walk = { target: 2, dir: 1 as 1 | -1, hold: 0, peak: 6, lull: 2 };
    const step = () => {
      const playing = ITEMS.filter(isItemOn);
      const silent = ITEMS.filter((i) => !isItemOn(i));
      // Heads come in before the extras; bells and horns wait for a fuller mix.
      const addable = silent.filter((i) => !isExtra(i) || playing.length >= 4);
      if (playing.length < walk.target && addable.length) setItem(pick(addable), true);
      else if (playing.length > walk.target) {
        // Thin out the extras first, and keep at least one voice going.
        const extras = playing.filter(isExtra);
        setItem(extras.length && Math.random() < 0.6 ? pick(extras) : pick(playing), false);
      } else if (Math.random() < 0.5) {
        const changeable = playing.filter((i): i is PartId => !isExtra(i) && takesRef.current[i].length > 1);
        if (changeable.length) {
          const id = pick(changeable);
          const n = takesRef.current[id].length;
          void chooseTake(id, (takeRef.current[id] + 1 + Math.floor(Math.random() * (n - 1))) % n);
        }
      } else if (playing.length && addable.length) {
        setItem(pick(playing), false);
        setItem(pick(addable), true);
      }
      // Move the target.
      if (walk.hold > 0) walk.hold--;
      else if (walk.dir === 1 && walk.target >= walk.peak) {
        walk.dir = -1;
        walk.hold = 2 + Math.floor(Math.random() * 3);
        walk.lull = 1 + Math.floor(Math.random() * 3);
      } else if (walk.dir === -1 && walk.target <= walk.lull) {
        walk.dir = 1;
        walk.hold = 1 + Math.floor(Math.random() * 3);
        walk.peak = 5 + Math.floor(Math.random() * 4);
      } else walk.target += walk.dir;
    };
    step();
    const timer = window.setInterval(step, AUTO_TICK_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoMix, setItem, chooseTake]);

  const toggleAutoMix = useCallback(() => {
    getChoir();
    setAutoMix((v) => !v);
  }, [getChoir]);

  // Keys 1–6 wake or quiet a head.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const head = HEADS.find((h) => h.key === e.key);
      if (head) toggle(head.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  // One animation loop: head pulses, playhead, rays, and snow across the window.
  useEffect(() => {
    let raf = 0;
    const buf = new Float32Array(512);
    const amps: Record<string, number> = {};
    const flakes: Flake[] = [];
    let pulse = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion: Partial<Record<PartId, { bob: number; sway: number }>> = {};

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const choir = choirRef.current;
      const stage = stageRef.current;
      if (!stage) return;
      let total = 0;

      if (choir) {
        // Where we are in the song: the loop is 8 bars of 4 beats.
        const p = choir.progress();
        const beats = p < 0 ? 0 : p * 32;
        for (const h of HEADS) {
          const raw = choir.isOn(h.id) || (amps[h.id] ?? 0) > 0.01 ? choir.level(h.id, buf) : 0;
          const prev = amps[h.id] ?? 0;
          const v = raw > prev ? prev + (raw - prev) * 0.6 : prev + (raw - prev) * 0.18;
          amps[h.id] = v;
          total += v;
          const el = headRefs.current[h.id];
          if (!el) continue;
          el.style.setProperty("--amp", v.toFixed(3));
          // Each head moves to the music its own way: a bob on the beat
          // (Mercury on every half beat), and a sway across two beats
          // (Minerva breathes slowly over two bars).
          const m = (motion[h.id] ??= { bob: 0, sway: 0 });
          const singing = !reduce && choir.isOn(h.id) && p >= 0;
          const sub = h.id === "mercury" ? 2 : 1;
          const phase = (beats * sub) % 1;
          const bobTarget = singing ? Math.pow(1 - phase, 2.5) * Math.min(1, 0.45 + v * 2.5) * (h.id === "minerva" ? 0.3 : 1) : 0;
          const swayTarget = singing ? Math.sin((beats / (h.id === "minerva" ? 8 : 2)) * Math.PI * 2 + (h.drop > 0 ? Math.PI : 0)) : 0;
          m.bob += (bobTarget - m.bob) * (bobTarget > m.bob ? 0.7 : 0.25);
          m.sway += (swayTarget - m.sway) * 0.15;
          el.style.setProperty("--bob", m.bob.toFixed(3));
          el.style.setProperty("--sway", m.sway.toFixed(3));
        }
      }

      pulse += (Math.min(1, total / 2.2) - pulse) * 0.12;
      stage.style.setProperty("--pulse", pulse.toFixed(3));

      // Snow falls softly across the whole window, a little thicker as voices join.
      const cv = canvasRef.current;
      if (!cv) return;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const target = reduce ? 0 : Math.round(Math.min(90, (w * h) / 26000) + countRef.current * 6);
      while (flakes.length < target) {
        const crystal = Math.random() < 0.28;
        const r = crystal ? 2.6 + Math.random() * 3.4 : 0.8 + Math.random() * 1.8;
        flakes.push({
          x: Math.random() * w,
          y: flakes.length < 4 ? Math.random() * h : -10 - Math.random() * h,
          r,
          vy: 0.15 + r * 0.07 + Math.random() * 0.15,
          ph: Math.random() * 6.28,
          crystal,
          spin: Math.random() * 6.28,
          alpha: 0.35 + Math.random() * 0.4,
        });
      }
      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i];
        f.y += f.vy;
        f.ph += 0.01;
        f.spin += 0.004;
        const x = f.x + Math.sin(f.ph) * 16;
        if (f.y > h + 10) {
          if (flakes.length > target) {
            flakes.splice(i, 1);
            continue;
          }
          f.y = -10;
          f.x = Math.random() * w;
        }
        ctx.globalAlpha = f.alpha;
        if (f.crystal) {
          // Six arms with little side barbs, a faint blue edge so they read on parchment.
          ctx.save();
          ctx.translate(x, f.y);
          ctx.rotate(f.spin);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            const cx = Math.cos(a);
            const sy = Math.sin(a);
            ctx.moveTo(0, 0);
            ctx.lineTo(cx * f.r, sy * f.r);
            const bx = cx * f.r * 0.55;
            const by = sy * f.r * 0.55;
            for (const side of [-1, 1]) {
              const b = a + side * 0.7;
              ctx.moveTo(bx, by);
              ctx.lineTo(bx + Math.cos(b) * f.r * 0.32, by + Math.sin(b) * f.r * 0.32);
            }
          }
          ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(140,160,185,0.45)";
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.strokeStyle = "rgba(255,255,255,0.95)";
          ctx.lineWidth = 0.9;
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.fill();
          ctx.strokeStyle = "rgba(140,160,185,0.35)";
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => () => choirRef.current?.dispose(), []);


  const head = (h: Head) => (
    <HeadButton
      key={h.id}
      head={h}
      on={on[h.id]}
      onToggle={toggle}
      headRefs={headRefs}
      takes={takes[h.id]}
      take={take[h.id]}
      loading={loadingTake === h.id}
      onCycle={cycle}
    />
  );
  const extrasOn = EXTRAS.filter((e) => extras[e]).length;

  const panel = (
    <div className={s.panelWrap}>
      <svg className={s.rays} viewBox="-1000 -1000 2000 2000" aria-hidden>
        {RAYS.map((r, i) => (
          <line key={i} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} strokeWidth={r.w} />
        ))}
      </svg>
      <div className={s.panel}>
        <div className={s.oval}>
          {/* The celestial orb: an engraved all-seeing eye behind the horns and their cloud. It blinks. */}
          <span className={s.celestial} data-on={extras.horns || undefined} aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={s.orbOpen} src="/heads-in-harmony/orb-open.webp" alt="" draggable={false} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={s.orbClosed} src="/heads-in-harmony/orb-closed.webp" alt="" draggable={false} />
          </span>
          <HeavenlyHorns on={extras.horns} onToggle={() => toggleExtra("horns")} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={s.wreathImg} src="/heads-in-harmony/wreath.webp" alt="" draggable={false} />
          <div className={s.ovalText}>
            <span className={s.ovalTitle}>Create harmony this holiday season</span>
            <span className={s.ovalHint}>Click elements to play music</span>
          </div>
          <SleighBells on={extras.bells} onToggle={() => toggleExtra("bells")} />
        </div>
      </div>
    </div>
  );

  const message = (
    <div className={s.message}>
      <p className={s.messageLine}>Happy Holidays from the Embassy of the Free Mind.</p>
      <p className={s.messageSub}>This season let&rsquo;s unite in multi-part harmony and give thanks for the wisdom of ancient books.</p>
    </div>
  );

  const controls = (
    <PlayControls
      allOn={count === 6 && extrasOn === 2}
      anyOn={count > 0 || extrasOn > 0}
      autoMix={autoMix}
      onPlayAll={playAll}
      onStop={stopAll}
      onRandomise={randomise}
      onAutoMix={toggleAutoMix}
    />
  );

  return (
    <div className={`${s.wrap} ${serif.variable}`}>
      <canvas ref={canvasRef} className={s.snow} aria-hidden />
      <header className={s.pageHead} data-rv>
        <div>
          <div className={s.kicker}>SEASON&rsquo;S GREETINGS · A CHOIR OF SIX · LIVE IN BROWSER</div>
          <h1 className={s.pageTitle}>Heads in Harmony</h1>
        </div>
      </header>

      <section
        ref={stageRef}
        className={s.stage}
        data-full={count === 6 || undefined}
        style={{ "--harm": count / 6 } as CSSProperties}
        aria-label="The choir. Each head is a button that starts or stops its part."
      >
        <div className={s.row}>
          <div className={s.cluster}>{HEADS.slice(0, 3).map(head)}</div>
          {panel}
          <div className={s.cluster}>{HEADS.slice(3).map(head)}</div>
        </div>
        {message}
        {controls}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------

/** The play controls: an engraved icon set for play all, stop, randomise and auto-mix. */
function PlayControls({
  allOn,
  anyOn,
  autoMix,
  onPlayAll,
  onStop,
  onRandomise,
  onAutoMix,
}: {
  allOn: boolean;
  anyOn: boolean;
  autoMix: boolean;
  onPlayAll: () => void;
  onStop: () => void;
  onRandomise: () => void;
  onAutoMix: () => void;
}) {
  return (
    <div className={s.controls}>
      <div className={s.iconSet} role="group" aria-label="Play controls">
        <button type="button" className={s.iconBtn} onClick={onPlayAll} disabled={allOn} title="Play all: every head, the bells and the horns">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M8 5.5v13l10.5-6.5z" className={s.iconSolid} />
          </svg>
          <span>Play all</span>
        </button>
        <button type="button" className={s.iconBtn} onClick={onStop} disabled={!anyOn && !autoMix} title="Stop everything">
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x={6.5} y={6.5} width={11} height={11} rx={1.5} className={s.iconSolid} />
          </svg>
          <span>Stop</span>
        </button>
        <button type="button" className={s.iconBtn} onClick={onRandomise} title="Randomise: new takes and a random mix">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M3.5 7.5h3.2c4.6 0 6 9 10.6 9h2.7M3.5 16.5h3.2c1.9 0 3.1-1.5 4.2-3.3M13.1 10.8c1.1-1.8 2.3-3.3 4.2-3.3h2.7" />
            <path d="M17.8 5.2l2.4 2.3-2.4 2.3M17.8 14.2l2.4 2.3-2.4 2.3" />
          </svg>
          <span>Randomise</span>
        </button>
        <button
          type="button"
          className={s.iconBtn}
          onClick={onAutoMix}
          aria-pressed={autoMix}
          data-on={autoMix || undefined}
          title={autoMix ? "Auto-mix is on: tap to stop changing" : "Auto-mix: let the mix build and fall on its own"}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M5 4.5v15M12 4.5v15M19 4.5v15" />
            <rect x={3} y={13} width={4} height={2.6} rx={0.8} className={`${s.iconSolid} ${s.fader1}`} />
            <rect x={10} y={8} width={4} height={2.6} rx={0.8} className={`${s.iconSolid} ${s.fader2}`} />
            <rect x={17} y={11} width={4} height={2.6} rx={0.8} className={`${s.iconSolid} ${s.fader3}`} />
          </svg>
          <span>Auto-mix</span>
        </button>
      </div>
      <ShareThis />
    </div>
  );
}

/** The greeting that goes with every WhatsApp share (the email's is built on the server). */
const SHARE_MESSAGE =
  "Happy Holidays from the Embassy of the Free Mind.\n\nThis season let\u2019s unite in multi-part harmony and give thanks for the wisdom of ancient books.";

/** Share the page: an email sent from the site (to an address, with an optional note), or WhatsApp. */
function ShareThis() {
  const [url, setUrl] = useState("https://frond-studio.com/projects/heads-in-harmony");
  useEffect(() => setUrl(window.location.origin + window.location.pathname), []);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [to, setTo] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot: left empty by people
  const [status, setStatus] = useState<{ state: "idle" | "sending" | "sent" | "error"; message?: string }>({ state: "idle" });
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${SHARE_MESSAGE}\n\n${url}`)}`;

  const open = () => {
    if (status.state !== "sending") setStatus({ state: "idle" });
    dialogRef.current?.showModal();
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus({ state: "sending" });
    try {
      const res = await fetch("/api/heads-in-harmony/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, name, note, website }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; sent?: number };
      if (!res.ok) throw new Error(data.error || "The greeting couldn't be sent. Please try again.");
      setStatus({ state: "sent", message: data.sent && data.sent > 1 ? `Your greeting is on its way to ${data.sent} people.` : "Your greeting is on its way." });
      setTo("");
      setNote("");
    } catch (err) {
      setStatus({ state: "error", message: err instanceof Error ? err.message : "The greeting couldn't be sent." });
    }
  };

  return (
    <div className={s.share}>
      <span>Share this</span>
      <button type="button" aria-label="Share by email" title="Share by email" onClick={open}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <rect x={3.5} y={5.5} width={17} height={13} rx={2} />
          <path d="m4.5 7 7.5 6 7.5-6" />
        </svg>
      </button>
      <a href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label="Share on WhatsApp" title="Share on WhatsApp">
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M4.2 19.8l1.1-3.9A8.3 8.3 0 1 1 8.4 19z" />
          <path d="M9.2 8.2c.3-.6.6-.6.9-.6h.6c.2 0 .4 0 .5.4l.7 1.7c.1.2 0 .4-.1.6l-.5.6c-.1.1-.2.3 0 .5.4.8 1 1.5 1.7 2 .5.4 1 .6 1.4.8.2.1.4 0 .5-.1l.7-.8c.2-.2.3-.2.5-.1l1.6.8c.2.1.4.2.4.4 0 .3 0 1-.5 1.5-.5.4-1.3.8-2.3.6-1.2-.3-2.6-1-3.9-2.2-1.4-1.3-2.2-2.8-2.4-3.8-.2-.9.1-1.6.4-2.3z" className={s.iconSolid} />
        </svg>
      </a>

      <dialog
        ref={dialogRef}
        className={s.shareDialog}
        aria-labelledby="hh-share-title"
        onClick={(e) => {
          // A click on the backdrop closes it.
          if (e.target === dialogRef.current) dialogRef.current?.close();
        }}
      >
        {status.state === "sent" ? (
          <div className={s.shareForm} role="status">
            <h2 id="hh-share-title">Sent</h2>
            <p className={s.shareDone}>{status.message}</p>
            <div className={s.shareActions}>
              <button type="button" onClick={() => setStatus({ state: "idle" })}>
                Send another
              </button>
              <button type="button" data-primary onClick={() => dialogRef.current?.close()}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className={s.shareForm} onSubmit={send}>
            <h2 id="hh-share-title">Share by email</h2>
            <label>
              <span>Send to</span>
              <input type="email" multiple required placeholder="name@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <label>
              <span>
                Your name <em>(optional)</em>
              </span>
              <input type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
            <label>
              <span>
                Add a personal message <em>(optional)</em>
              </span>
              <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Thinking of you this season…" />
            </label>
            <label className={s.honeypot} aria-hidden>
              Website
              <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
            <div className={s.sharePreview}>
              <span>Your message will include</span>
              <p>Happy Holidays from the Embassy of the Free Mind.</p>
              <p>This season let&rsquo;s unite in multi-part harmony and give thanks for the wisdom of ancient books.</p>
              <p className={s.shareLink}>{url}</p>
            </div>
            {status.state === "error" && (
              <p className={s.shareError} role="alert">
                {status.message}
              </p>
            )}
            <div className={s.shareActions}>
              <button type="button" onClick={() => dialogRef.current?.close()}>
                Cancel
              </button>
              <button type="submit" data-primary disabled={status.state === "sending"}>
                {status.state === "sending" ? "Sending…" : "Send"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}

function HeadButton({
  head: h,
  on,
  onToggle,
  headRefs,
  takes,
  take,
  loading,
  onCycle,
}: {
  head: Head;
  on: boolean;
  onToggle: (id: PartId) => void;
  takes: string[];
  take: number;
  loading: boolean;
  onCycle: (id: PartId, dir: 1 | -1) => void;
  headRefs: React.MutableRefObject<Partial<Record<PartId, HTMLButtonElement>>>;
}) {
  const style = {
    "--disc": h.disc,
    "--ink": h.ink,
    "--drop": h.drop,
    "--aspect": h.aspect,
    "--mx": h.mouth.x,
    "--my": h.mouth.y,
    "--mw": h.mouth.w,
  } as CSSProperties;
  return (
    <div className={s.slot} style={{ "--drop": h.drop } as CSSProperties}>
    <button
      type="button"
      ref={(el) => {
        if (el) headRefs.current[h.id] = el;
      }}
      className={s.head}
      data-head={h.id}
      data-on={on || undefined}
      aria-pressed={on}
      aria-label={`${h.name}, ${h.part}. ${on ? "Singing" : "Silent"}. Key ${h.key}.`}
      onClick={() => onToggle(h.id)}
      style={style}
    >
      <span className={s.disc} aria-hidden />
      <span className={s.bust} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.bustImg} src={h.img} alt="" draggable={false} />
      </span>
      <span className={s.label}>
        <span className={s.labelName}>{h.name}</span>
        <span className={s.labelPart}>{h.part}</span>
      </span>
      <span className={s.key} aria-hidden>
        <svg viewBox="0 0 12 12">{on ? <rect x={3.2} y={3.2} width={5.6} height={5.6} rx={0.8} /> : <path d="M4 2.6v6.8L9.4 6z" />}</svg>
      </span>
    </button>
    {takes.length > 1 && (
      <div className={s.takes} style={{ "--ink": h.ink } as CSSProperties}>
        <button type="button" className={s.takeBtn} aria-label={`${h.name}: previous take`} onClick={() => onCycle(h.id, -1)}>
          <svg viewBox="0 0 12 12" aria-hidden>
            <path d="M7.5 2.5 4 6l3.5 3.5" />
          </svg>
        </button>
        <span className={s.takeLabel} aria-live="polite">
          {loading ? "Loading…" : takes[take]}
          <small>
            {take + 1}/{takes.length}
          </small>
        </span>
        <button type="button" className={s.takeBtn} aria-label={`${h.name}: next take`} onClick={() => onCycle(h.id, 1)}>
          <svg viewBox="0 0 12 12" aria-hidden>
            <path d="M4.5 2.5 8 6l-3.5 3.5" />
          </svg>
        </button>
      </div>
    )}
    </div>
  );
}

/** Three sleigh bells tied under the wreath's velvet bow; they ring a soft jingle track. */
function SleighBells({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const bells: [number, number, number][] = [
    [45, 56, 8.5],
    [60, 67, 9.5],
    [75, 56, 8.5],
  ];
  return (
    <button
      type="button"
      className={s.bells}
      data-on={on || undefined}
      aria-pressed={on}
      aria-label={on ? "Sleigh bells ringing. Tap to still them." : "Ring the sleigh bells"}
      title={on ? "Still the bells" : "Ring the bells"}
      onClick={onToggle}
    >
      <svg viewBox="0 0 120 84" aria-hidden>
        <defs>
          <radialGradient id="hh-bell-gold" cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#fbeab3" />
            <stop offset="0.45" stopColor="#d9a943" />
            <stop offset="1" stopColor="#8a5c16" />
          </radialGradient>
        </defs>
        {bells.map(([x, y, r], i) => (
          <g key={i} className={s.bell} style={{ "--i": i } as CSSProperties}>
            <line x1={60} y1={16} x2={x} y2={y - r - 1.5} className={s.bellCord} />
            <circle cx={x} cy={y - r - 0.6} r={1.6} className={s.bellLoop} />
            <circle cx={x} cy={y} r={r} fill="url(#hh-bell-gold)" />
            <path d={`M${x - r * 0.72} ${y + r * 0.18}Q${x} ${y + r * 0.42} ${x + r * 0.72} ${y + r * 0.18}`} className={s.bellSlot} />
            <circle cx={x} cy={y + r * 0.34} r={r * 0.16} className={s.bellHole} />
          </g>
        ))}
      </svg>
    </button>
  );
}

/** Four engraved herald horns rising from a cloud behind the wreath (an engraving, cut from its paper); they sound one long chord. */
function HeavenlyHorns({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={s.horns}
      data-on={on || undefined}
      aria-pressed={on}
      aria-label={on ? "Heavenly horns sounding. Tap to quiet them." : "Sound the heavenly horns"}
      title={on ? "Quiet the horns" : "Sound the horns"}
      onClick={onToggle}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/heads-in-harmony/horns.webp" alt="" draggable={false} />
    </button>
  );
}
