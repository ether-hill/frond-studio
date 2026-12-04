"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Cormorant_Garamond } from "next/font/google";
import { Choir, PART_IDS, type PartId } from "./choir";
import { ENSEMBLE, HEADS, type Head } from "./heads";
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

// The oval's dotted border doubles as the playhead: one dot per eighth note.
const OVAL = { rx: 92, ry: 128 };
const DOTS = Array.from({ length: 64 }, (_, i) => {
  const a = -Math.PI / 2 + (i / 64) * Math.PI * 2;
  return { x: round(Math.cos(a) * OVAL.rx), y: round(Math.sin(a) * OVAL.ry), bar: i % 8 === 0 };
});

// ---------------------------------------------------------------------------

type Flake = { x: number; y: number; r: number; vy: number; ph: number };

export default function HeadsInHarmony() {
  const choirRef = useRef<Choir | null>(null);
  const [on, setOn] = useState<Record<PartId, boolean>>(
    () => Object.fromEntries(PART_IDS.map((id) => [id, false])) as Record<PartId, boolean>,
  );
  const count = PART_IDS.filter((id) => on[id]).length;

  // Takes per head (back / next arrows). Mercury's loops are listed by the
  // manifest; the one-shot kit is always the last take.
  const [takes, setTakes] = useState<Record<PartId, string[]>>(
    () => Object.fromEntries(PART_IDS.map((id) => [id, ["Take 1"]])) as Record<PartId, string[]>,
  );
  const [take, setTake] = useState<Record<PartId, number>>(
    () => Object.fromEntries(PART_IDS.map((id) => [id, 0])) as Record<PartId, number>,
  );
  const [loadingTake, setLoadingTake] = useState<PartId | null>(null);
  const takeRef = useRef(take);
  takeRef.current = take;

  useEffect(() => {
    fetch("/heads-in-harmony/voices/mercury/loops.json")
      .then((r) => r.json())
      .then((list: { take: number }[]) =>
        setTakes((prev) => ({ ...prev, mercury: [...list.map((l) => `Loop ${l.take}`), "Kit"] })),
      )
      .catch(() => {});
    fetch("/heads-in-harmony/voices/apollo/choirs.json")
      .then((r) => r.json())
      .then((list: { take: number }[]) => setTakes((prev) => ({ ...prev, apollo: list.map((l) => `Choir ${l.take}`) })))
      .catch(() => {});
  }, []);

  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headRefs = useRef<Partial<Record<PartId, HTMLButtonElement>>>({});
  const sylRefs = useRef<Partial<Record<PartId, HTMLSpanElement>>>({});
  const playheadRef = useRef<SVGCircleElement>(null);
  const countRef = useRef(0);
  countRef.current = count;

  const getChoir = useCallback(() => {
    if (!choirRef.current) {
      const choir = new Choir();
      choirRef.current = choir;
      for (const id of PART_IDS) if (takeRef.current[id]) void choir.setTake(id, takeRef.current[id]);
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

  const cycle = useCallback(
    async (id: PartId, dir: 1 | -1) => {
      const n = takes[id].length;
      const next = (((takeRef.current[id] + dir) % n) + n) % n;
      setTake((prev) => ({ ...prev, [id]: next }));
      const choir = getChoir();
      setLoadingTake(id);
      try {
        await choir.setTake(id, next);
      } finally {
        setLoadingTake((cur) => (cur === id ? null : cur));
      }
      // Hearing it is the point: wake the head if it is silent.
      if (!choir.isOn(id)) toggle(id, true);
    },
    [takes, getChoir, toggle],
  );

  const all = useCallback(
    (value: boolean) => {
      if (!value && !choirRef.current) return;
      PART_IDS.forEach((id) => toggle(id, value));
    },
    [toggle],
  );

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

  // One animation loop: jaws, playhead, rays, syllables and snow.
  useEffect(() => {
    let raf = 0;
    const buf = new Float32Array(512);
    const amps: Record<string, number> = {};
    const flakes: Flake[] = [];
    let pulse = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const choir = choirRef.current;
      const stage = stageRef.current;
      if (!stage) return;
      let total = 0;

      if (choir) {
        for (const h of HEADS) {
          const raw = choir.isOn(h.id) || (amps[h.id] ?? 0) > 0.01 ? choir.level(h.id, buf) : 0;
          const prev = amps[h.id] ?? 0;
          const v = raw > prev ? prev + (raw - prev) * 0.6 : prev + (raw - prev) * 0.18;
          amps[h.id] = v;
          total += v;
          headRefs.current[h.id]?.style.setProperty("--amp", v.toFixed(3));
        }
        // Playhead
        const p = choir.progress();
        const dot = playheadRef.current;
        if (dot) {
          if (p < 0) dot.setAttribute("opacity", "0");
          else {
            const a = -Math.PI / 2 + p * Math.PI * 2;
            dot.setAttribute("cx", (Math.cos(a) * OVAL.rx).toFixed(2));
            dot.setAttribute("cy", (Math.sin(a) * OVAL.ry).toFixed(2));
            dot.setAttribute("opacity", "1");
          }
        }
        // Syllables, released on the beat they are sung
        const now = choir.ctx.currentTime;
        const q = choir.syllables;
        while (q.length && q[0].time <= now) {
          const syl = q.shift()!;
          if (now - syl.time > 0.25 || reduce) continue;
          const layer = sylRefs.current[syl.part];
          if (!layer || layer.childElementCount > 6) continue;
          const el = document.createElement("span");
          el.className = s.syl;
          el.textContent = syl.text;
          el.style.setProperty("--dx", `${(Math.random() * 2 - 1) * 26}px`);
          el.addEventListener("animationend", () => el.remove());
          layer.appendChild(el);
        }
      }

      pulse += (Math.min(1, total / 2.2) - pulse) * 0.12;
      stage.style.setProperty("--pulse", pulse.toFixed(3));

      // Snow drifts in as voices join.
      const cv = canvasRef.current;
      if (!cv) return;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const target = reduce ? 0 : countRef.current * 14;
      while (flakes.length < target)
        flakes.push({ x: Math.random() * w, y: -10 - Math.random() * h * 0.5, r: 1 + Math.random() * 2.4, vy: 0.25 + Math.random() * 0.5, ph: Math.random() * 6.28 });
      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i];
        f.y += f.vy;
        f.ph += 0.012;
        const x = f.x + Math.sin(f.ph) * 14;
        if (f.y > h + 10) {
          if (flakes.length > target) {
            flakes.splice(i, 1);
            continue;
          }
          f.y = -10;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fill();
        ctx.strokeStyle = "rgba(140,160,185,0.35)";
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => () => choirRef.current?.dispose(), []);

  // Warm the cache with the voice samples so the first tap sings with them.
  useEffect(() => {
    const base = "/heads-in-harmony/voices/";
    fetch(base + "voices.json")
      .then((r) => r.json())
      .then((man: Record<string, { file?: string }>) =>
        Object.values(man).forEach((v) => typeof v === "object" && v.file && void fetch(base + v.file)),
      )
      .catch(() => {});
  }, []);

  const left = HEADS.slice(0, 3);
  const right = HEADS.slice(3);

  return (
    <div className={`${s.wrap} ${serif.variable}`}>
      <header className={s.pageHead} data-rv>
        <div>
          <div className={s.kicker}>SEASON&rsquo;S GREETINGS · A CHOIR OF SIX · LIVE IN BROWSER</div>
          <h1 className={s.pageTitle}>Heads in Harmony</h1>
        </div>
        <p className={s.pageIntro}>
          Six stone heads have looked down on Keizersgracht 123 in Amsterdam since 1622: Apollo, Ceres, Mercury, Minerva,
          Bacchus and Diana. This season they sing. Each head carries one part of the same song, and every part fits with
          every other. Wake them one at a time and hear the harmony build.
        </p>
      </header>

      <section
        ref={stageRef}
        className={s.stage}
        data-full={count === 6 || undefined}
        style={{ "--harm": count / 6 } as CSSProperties}
        aria-label="The choir. Each head is a button that starts or stops its part."
      >
        <canvas ref={canvasRef} className={s.snow} aria-hidden />

        <div className={s.row}>
          <div className={s.cluster}>
            {left.map((h) => (
              <HeadButton
                key={h.id}
                head={h}
                on={on[h.id]}
                onToggle={toggle}
                headRefs={headRefs}
                sylRefs={sylRefs}
                takes={takes[h.id]}
                take={take[h.id]}
                loading={loadingTake === h.id}
                onCycle={cycle}
              />
            ))}
          </div>

          <div className={s.panelWrap}>
            <svg className={s.rays} viewBox="-1000 -1000 2000 2000" aria-hidden>
              {RAYS.map((r, i) => (
                <line key={i} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} strokeWidth={r.w} />
              ))}
            </svg>
            <div className={s.panel}>
              <Sprigs className={s.sprigs} />
              <div className={s.oval}>
                <svg className={s.ovalDots} viewBox="-100 -136 200 272" aria-hidden>
                  <ellipse cx={0} cy={0} rx={OVAL.rx - 7} ry={OVAL.ry - 7} className={s.ovalLine} />
                  {DOTS.map((d, i) => (
                    <circle key={i} cx={d.x} cy={d.y} r={d.bar ? 1.9 : 1.1} className={s.ovalDot} />
                  ))}
                  <circle ref={playheadRef} r={4} className={s.playhead} opacity={0} />
                </svg>
                <div className={s.ovalText} aria-live="polite">
                  <span className={s.ovalEyebrow}>MMXXVI</span>
                  <span className={s.ovalTitle}>{ENSEMBLE[count]}</span>
                  <span className={s.pips} aria-label={`${count} of 6 voices`}>
                    {HEADS.map((h) => (
                      <i key={h.id} data-on={on[h.id] || undefined} style={{ "--disc": h.disc } as CSSProperties} />
                    ))}
                  </span>
                  <span className={s.ovalHint}>{count === 0 ? "Tap a head to wake it" : count === 6 ? "Every voice together" : `${count} of 6 voices`}</span>
                </div>
              </div>
              <span className={s.panelFoot} aria-hidden>
                FROM THE HOUSE
                <br />
                WITH THE HEADS
              </span>
            </div>
          </div>

          <div className={s.cluster}>
            {right.map((h) => (
              <HeadButton
                key={h.id}
                head={h}
                on={on[h.id]}
                onToggle={toggle}
                headRefs={headRefs}
                sylRefs={sylRefs}
                takes={takes[h.id]}
                take={take[h.id]}
                loading={loadingTake === h.id}
                onCycle={cycle}
              />
            ))}
          </div>
        </div>

        <div className={s.message}>
          <p className={s.messageLine}>Come together this season.</p>
          <p className={s.messageSub}>Six different voices, one song. Harmony for all.</p>
        </div>

        <div className={s.controls}>
          <button type="button" className={s.ctrl} onClick={() => all(true)} disabled={count === 6}>
            All together
          </button>
          <button type="button" className={s.ctrl} onClick={() => all(false)} disabled={count === 0}>
            Hush
          </button>
          <span className={s.keysHint}>
            <span className={s.keysOnly}>Keys 1–6 · </span>Sound on
          </span>
        </div>
      </section>

      <section className={s.notes}>
        <div className={s.notesHead}>
          <div className={s.kickerSm}>THE PARTS</div>
          <p>
            One song in D major at 80 beats a minute, eight bars round. Every voice is made live in your browser, no
            recordings: sung vowels are shaped from raw tone by three formant filters, the way a throat shapes them.
          </p>
        </div>
        <ul className={s.partList}>
          {HEADS.map((h) => (
            <li key={h.id} style={{ "--disc": h.disc, "--ink": h.ink } as CSSProperties}>
              <span className={s.partDot} />
              <strong>{h.name}</strong>
              <em>{h.part}</em>
              <span>God of {h.domain}.</span>
            </li>
          ))}
        </ul>
        <p className={s.credit}>
          The heads are porcelain-style photo cutouts from Frond&rsquo;s{" "}
          <a href="/lab/house-of-the-heads-webcam">House with the Heads webcam</a>. The house is home to the Embassy of
          the Free Mind.
        </p>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function HeadButton({
  head: h,
  on,
  onToggle,
  headRefs,
  sylRefs,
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
  sylRefs: React.MutableRefObject<Partial<Record<PartId, HTMLSpanElement>>>;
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
        <span className={s.mouth} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.jaw} src={h.img} alt="" draggable={false} />
        <span
          className={s.sylLayer}
          ref={(el) => {
            if (el) sylRefs.current[h.id] = el;
          }}
        />
      </span>
      <span className={s.label}>
        <span className={s.labelName}>{h.name}</span>
        <span className={s.labelPart}>{h.part}</span>
      </span>
      <span className={s.key} aria-hidden>
        {h.key}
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

/** Engraved snowflake sprigs for the panel's top corners. */
function Sprigs({ className }: { className: string }) {
  const flake = (x: number, y: number, r: number, k: number) => (
    <g key={k} transform={`translate(${x} ${y})`}>
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <line x1={-r} y1={0} x2={r} y2={0} />
          {[-1, 1].map((sgn) => (
            <g key={sgn}>
              <line x1={sgn * r * 0.55} y1={0} x2={sgn * r * 0.8} y2={r * 0.22} />
              <line x1={sgn * r * 0.55} y1={0} x2={sgn * r * 0.8} y2={-r * 0.22} />
            </g>
          ))}
        </g>
      ))}
      <circle r={r * 0.14} />
    </g>
  );
  const spots: [number, number, number][] = [
    [22, 24, 13], [52, 14, 7], [44, 46, 9], [16, 62, 6], [74, 36, 5],
    [178, 24, 13], [148, 14, 7], [156, 46, 9], [184, 62, 6], [126, 36, 5],
  ];
  return (
    <svg className={className} viewBox="0 0 200 90" aria-hidden>
      {spots.map(([x, y, r], i) => flake(x, y, r, i))}
    </svg>
  );
}
