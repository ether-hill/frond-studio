"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Cormorant_Garamond } from "next/font/google";
import AirCanvas from "./AirCanvas";
import WishTree from "./WishTree";
import LetterTuner, { useTune } from "./LetterTuner";
import EmbassyNav from "./EmbassyNav";
import s from "./HolidayCard.module.css";

const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal", "italic"],
  variable: "--hc-serif",
});

/** The Embassy's season's greeting, as sent by the client. */
function Letter() {
  return (
    <>
      {/* Letterhead: the Embassy's sun and wordmark (from embassyofthefreemind.com). */}
      <header className={s.head}>
        <span className={s.sun} aria-hidden />
        <span className={s.wordmark} role="img" aria-label="Embassy of the Free Mind" />
        <span className={s.address}>Keizersgracht 123, Amsterdam</span>
      </header>
      <p className={s.date}>December 2026</p>
      <p className={s.dear}>Dear Friend of the Embassy of the Free Mind,</p>
      <p>
        As 2026 comes to a close, we wish to extend our most heartfelt gratitude to each and every one of you. The
        presence, generosity, and unwavering support from our international community has meant a great deal to us this
        year. As we enter a time of celebration, we wish you and your loved ones a peaceful holiday season. We look
        forward to what we will build together in 2027 and beyond.
      </p>
      <p className={s.signoff}>
        With love,
        <br />
        The Embassy of the Free Mind
      </p>
    </>
  );
}

/** Ways the letter can arrive (preview choice; ?open= keeps it in the link). */
const OPENS = [
  { id: "fold", label: "Three folds" },
  { id: "quick", label: "Two folds, quicker" },
  { id: "half", label: "Folded in half" },
  { id: "scroll", label: "Unrolling scroll" },
  { id: "drift", label: "Drifting down" },
  { id: "write", label: "Words appear" },
] as const;
type OpenId = (typeof OPENS)[number]["id"];

export default function HolidayCard() {
  // The letter opens in two quick folds; ?open= still shows the other ways.
  const [openId, setOpenId] = useState<OpenId>("quick");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("open");
    if (q && OPENS.some((x) => x.id === q)) setOpenId(q as OpenId);
  }, []);
  // Letter look (local preview panel): see-through, frost, size, position.
  const { tune, setTune, style, attrs } = useTune();

  // Loading: the street fades in once it has arrived; the letter waits until
  // the street, paper, letterhead and font are in (at most 3 s), so it never
  // opens blank or jumps. See the loading rules at the top of the CSS.
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const load = (src: string) =>
      new Promise<void>((done) => {
        const i = new Image();
        i.onload = i.onerror = () => done();
        i.src = src;
      });
    const street = load("/heads-in-harmony/street-night.webp").then(() => el.setAttribute("data-street", ""));
    const rest = [load("/heads-in-harmony/paper.webp"), load("/heads-in-harmony/efm-sun.webp"), load("/heads-in-harmony/efm-wordmark.webp"), document.fonts.ready];
    const go = () => el.setAttribute("data-loaded", "");
    const t = setTimeout(() => {
      el.setAttribute("data-street", "");
      go();
    }, 3000);
    Promise.all([street, ...rest]).then(() => {
      clearTimeout(t);
      go();
    });
    return () => clearTimeout(t);
  }, []);

  // The whole page is night blue.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--bg-0", "#13233b");
    return () => {
      root.style.removeProperty("--bg-0");
    };
  }, []);

  const panels: ReactNode[] = [0, 1, 2].map((i) => (
    <div key={i} className={s.panel} data-i={i} aria-hidden>
      <div className={s.face}>
        <div className={s.text}>
          <Letter />
        </div>
      </div>
      {i !== 1 && <div className={s.back} />}
    </div>
  ));

  return (
    <div ref={wrapRef} className={`${s.wrap} ${serif.variable}`} data-open={openId} style={{ ...style, "--hc-nav": "96px" } as React.CSSProperties} {...attrs}>
      {/* Preview only: the Embassy's own menu, as on Webflow. */}
      <EmbassyNav />
      <section className={s.stage} aria-label="Happy Holidays from the Embassy of the Free Mind">
        {/* No greeting on screen: the letter speaks for itself. Kept for screen readers and search. */}
        <h1 className={s.srOnly}>Happy Holidays from the Embassy of the Free Mind</h1>
        <div className={s.pop}>
          <article className={s.letter}>
            <div className={`${s.text} ${s.flow}`}>
              <Letter />
            </div>
            {panels}
            <span className={s.roller} aria-hidden />
          </article>
        </div>
      </section>
      <WishTree />
      {/* One air for the whole card: glitter, bokeh and light run on from the
          street to the tree, and fall over the letter too. */}
      <AirCanvas front />
      {/* Preview only: try the letter's look. */}
      <LetterTuner tune={tune} setTune={setTune} />
    </div>
  );
}
