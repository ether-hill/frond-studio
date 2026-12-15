"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { TREES } from "./trees";
import CanalReflection from "./CanalReflection";
import s from "./HolidayCard.module.css";

/**
 * Below the letter: readers leave a holiday wish. The Embassy reads each one
 * first; the wishes it publishes hang as small lights on a grand tree etching
 * in white ink (pick one with ?tree=, see trees.ts).
 */

const API = "/api/heads-in-harmony/wishes";
const MAX_WISH = 200;
const MAX_FROM = 40;

type PublicWish = { id: string; text: string; from: string };

// ---------------------------------------------------------------------------

export default function WishTree() {
  const [wishes, setWishes] = useState<PublicWish[]>([]);
  const [mine] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [keepPrivate, setKeepPrivate] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
  const [status, setStatus] = useState<{ state: "idle" | "sending" | "sent" | "error"; message?: string }>({ state: "idle" });
  const treeRef = useRef<HTMLDivElement>(null);
  // Which engraving (preview choice; ?tree= keeps it in the link).
  const [treeId, setTreeId] = useState(TREES[0].id);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tree");
    if (q && TREES.some((x) => x.id === q)) setTreeId(q);
  }, []);
  const tree = TREES.find((x) => x.id === treeId) ?? TREES[0];
  useEffect(() => {
    fetch(API)
      .then((r) => r.json())
      .then((d: { wishes?: PublicWish[] }) => setWishes(d.wishes ?? []))
      .catch(() => {});
  }, []);

  // A tap outside the tree closes an open wish.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!treeRef.current?.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    // The button is always there to press; an empty message gets a word, not a dead button.
    if (text.trim().length < 2) {
      setStatus({ state: "error", message: "Write your message first." });
      return;
    }
    setStatus({ state: "sending" });
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, from, website, private: keepPrivate }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Your message couldn't be sent. Please try again.");
      // Nothing appears on the tree yet: a message hangs there only once the
      // Embassy has published it.
      setText("");
      setStatus({ state: "sent" });
    } catch (err) {
      setStatus({ state: "error", message: err instanceof Error ? err.message : "Your message couldn't be sent." });
    }
  };

  // Lights: the published wishes, plus the reader's own (waiting to be read).
  const lights = useMemo(() => {
    const shown = wishes.slice(0, tree.spots.length - 1);
    const out = shown.map((w, i) => ({ key: w.id, spot: tree.spots[i], text: w.text, from: w.from, mine: false }));
    if (mine) out.push({ key: "mine", spot: tree.spots[shown.length], text: mine, from: "", mine: true });
    return out;
  }, [wishes, mine, tree]);

  return (
    <section className={s.wishes} aria-labelledby="hc-wish-title">
      <CanalReflection mode="breeze" />
      <div className={s.wishForm}>
        <h2 id="hc-wish-title" className={s.wishTitle}>
          Leave a holiday message
        </h2>
        <p className={s.wishIntro}>Feel free to leave a holiday message, and we&rsquo;ll hang it on the tree!</p>
        {status.state === "sent" ? (
          <div className={s.wishDone} role="status">
            <p>Thank you. Your message is on its way to the Embassy.</p>
            <button type="button" className={s.wishGhost} onClick={() => setStatus({ state: "idle" })}>
              Write another
            </button>
          </div>
        ) : (
          <form onSubmit={send} noValidate>
            <label className={s.wishField}>
              <span>Your message</span>
              <textarea
                rows={3}
                maxLength={MAX_WISH}
                required
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (status.state === "error") setStatus({ state: "idle" });
                }}
              />
              <small aria-live="polite">{MAX_WISH - text.length}</small>
            </label>
            <label className={s.wishField}>
              <span>
                Your name <em>(optional)</em>
              </span>
              <input type="text" maxLength={MAX_FROM} value={from} onChange={(e) => setFrom(e.target.value)} autoComplete="name" />
            </label>
            <label className={s.wishCheck}>
              <input type="checkbox" checked={keepPrivate} onChange={(e) => setKeepPrivate(e.target.checked)} />
              <span>
                Keep my message private
                <small>Only the Embassy will read it. It won&rsquo;t hang on the tree.</small>
              </span>
            </label>
            <label className={s.honeypot} aria-hidden>
              Website
              <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
            {status.state === "error" && (
              <p className={s.wishError} role="alert">
                {status.message}
              </p>
            )}
            <button type="submit" className={s.wishSend} disabled={status.state === "sending"}>
              {status.state === "sending" ? "Sending…" : "Send your message"}
            </button>
          </form>
        )}
      </div>

      <div className={s.treeCol}>
      <div ref={treeRef} className={s.tree} style={{ aspectRatio: `${tree.w} / ${tree.h}`, "--tree-ar": tree.w / tree.h } as CSSProperties}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={tree.src} alt="" className={s.treeImg} draggable={false} loading="lazy" decoding="async" />
        <ul className={s.lights} aria-label="Messages on the tree">
          {lights.map((l, i) => {
            const isOpen = open === l.key;
            const style = {
              left: `${l.spot[0] * 100}%`,
              top: `${l.spot[1] * 100}%`,
              "--tw": `${2.4 + ((i * 7) % 11) * 0.37}s`,
              "--tw-delay": `${-((i * 13) % 17) * 0.29}s`,
            } as CSSProperties;
            return (
              <li key={l.key} className={s.light} style={style} data-tone={i % 3} data-mine={l.mine || undefined} data-open={isOpen || undefined} data-side={l.spot[0] > 0.62 ? "left" : l.spot[0] < 0.38 ? "right" : undefined}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={l.mine ? `Your message, waiting to be read: ${l.text}` : `${l.text}${l.from ? `, from ${l.from}` : ""}`}
                  onClick={() => setOpen(isOpen ? null : l.key)}
                />
                {isOpen && (
                  <div className={s.tag} role="note">
                    <p>{l.text}</p>
                    {l.mine ? <small>Your message, waiting to be read</small> : l.from && <small>{l.from}</small>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      </div>
    </section>
  );
}
