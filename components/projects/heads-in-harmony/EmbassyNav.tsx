"use client";

import { useEffect } from "react";
import { Open_Sans } from "next/font/google";
import s from "./HolidayCard.module.css";

/**
 * Local preview only: a stand-in for the Embassy of the Free Mind's own site
 * menu (as on embassyofthefreemind.com), so the card is seen as it will be on
 * Webflow. The Frond menu is hidden while it is shown. On Webflow the real
 * menu is there, so none of this goes into the build.
 */

const sans = Open_Sans({ subsets: ["latin"], weight: ["400"] });

const LOGO = "https://cdn.prod.website-files.com/6999d8d6bb16f5d2d237528d/6999d8d6bb16f5d2d23752ea_Embassy%20of%20the%20Free%20Mind%20Logo%20White.avif";
const LINKS = ["Visit", "Events", "Collection", "News & Articles", "About", "Support"];

const Chevron = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
    <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export default function EmbassyNav() {
  // Hide the Frond menu on this page.
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>(".nav-bar, .m-menu")];
    els.forEach((e) => (e.style.display = "none"));
    return () => els.forEach((e) => (e.style.display = ""));
  }, []);

  return (
    <header className={`${s.embassyNav} ${sans.className}`}>
      <a href="https://embassyofthefreemind.com" className={s.enLogo} aria-label="Embassy of the Free Mind">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} alt="" />
      </a>
      <div className={s.enRight}>
        <div className={s.enTop}>
          <span className={s.enLang}>
            <span className={s.enActive}>EN</span> / NL
          </span>
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
            <circle cx="6.5" cy="6.5" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10.3 10.3 15 15" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          <span>Shop</span>
          <svg width="18" height="24" viewBox="0 0 18 24" aria-hidden>
            <path d="M5.5 8V5.5a3.5 3.5 0 0 1 7 0V8" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <rect x="1" y="8" width="16" height="15" rx="1.5" fill="currentColor" />
          </svg>
        </div>
        <nav className={s.enLinks} aria-label="Embassy menu (preview)">
          {LINKS.map((l) => (
            <span key={l}>
              {l} <Chevron />
            </span>
          ))}
          <span className={s.enTickets}>
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
              <path d="M1 5h14v2a1.5 1.5 0 0 0 0 3v2H1v-2a1.5 1.5 0 0 0 0-3z" fill="currentColor" />
            </svg>
            Tickets
          </span>
        </nav>
        <span className={s.enBurger} aria-hidden>
          <i />
          <i />
          <i />
        </span>
      </div>
    </header>
  );
}
