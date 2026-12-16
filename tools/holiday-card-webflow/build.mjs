// Builds the Webflow embed for the holiday card from the site's own CSS module
// and card.js: dist/head.html (fonts + styles) and dist/footer.html (script),
// plus dist/test.html, a local stand-in for the Webflow page.
// Run: node tools/holiday-card-webflow/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const comp = join(here, "../../components/projects/heads-in-harmony");
const CDN = "https://cdn.prod.website-files.com/6999d8d6bb16f5d2d237528d/";
const IMG = {
  street: CDN + "6b211da9a46755ab6c5fa445_holiday-street-night.webp",
  paper: CDN + "6b1b879d0b8d7e67e2f1d3be_holiday-paper.webp",
  sun: CDN + "6b211da9a46755ab6c5fa468_holiday-efm-sun.webp",
  wordmark: CDN + "6b211da9a46755ab6c5fa498_holiday-efm-wordmark.webp",
  tree: CDN + "6b1b879dcca12c22b087ae35_holiday-tree-mattioli-oak.webp",
};

// ---- CSS: the module's rules, with every class prefixed hc- ----
let css = readFileSync(join(comp, "HolidayCard.module.css"), "utf8");
css = css.replace(/\/\*[\s\S]*?\*\//g, "");
const urls = [];
css = css.replace(/url\("([^"]+)"\)/g, (_, u) => {
  const map = { "/heads-in-harmony/street-night.webp": IMG.street, "/heads-in-harmony/paper.webp": IMG.paper, "/heads-in-harmony/efm-sun.webp": IMG.sun, "/heads-in-harmony/efm-wordmark.webp": IMG.wordmark };
  if (!map[u]) throw new Error("unknown url " + u);
  urls.push(map[u]);
  return `url(@@${urls.length - 1}@@)`;
});
css = css.replace(/(^|[^\w\d-])\.([a-zA-Z][\w-]*)/g, (m, pre, name) => `${pre}.hc-${name}`);
css = css.replace(/@@(\d+)@@/g, (_, i) => `"${urls[+i]}"`);
css = css.replace(/var\(--font-body\), system-ui, sans-serif/g, "inherit");
css = css.replace(/var\(--hc-serif\), /g, "");
// Keyframes get the prefix too, so they never meet the site's own.
for (const k of new Set([...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]))) {
  css = css.replace(new RegExp(`(@keyframes |animation:[^;]*?\\b|animation-name:\\s*)${k}\\b`, "g"), (m) => m.slice(0, -k.length) + "hc-" + k);
  css = css.replace(new RegExp(`(animation:[^;]*,\\s*)${k}\\b`, "g"), (m) => m.slice(0, -k.length) + "hc-" + k);
}
css = css.replace(/--hc-/g, "--");
// Preview-only controls are not part of the card.
css = css.replace(/\.hc-(soundPick|treeSwitch|tuner\w*)[^{]*\{[^}]*\}/g, "");
css += `
body{background:#13233b}.hc-wrap{--nav:96px}
#hc-card{display:block;width:100%}
.hc-wrap *,.hc-wrap *::before,.hc-wrap *::after{box-sizing:border-box}
.hc-wrap{font-size:16px;line-height:1.5;color:#f1e8d4}
.hc-wrap h1,.hc-wrap h2,.hc-wrap p{letter-spacing:normal;text-transform:none}
.hc-wrap .hc-text{color:var(--ink)}
.hc-wrap .hc-text p{font-family:inherit;font-size:inherit;line-height:inherit;color:inherit;max-width:none}
.hc-wrap button{-webkit-appearance:none;appearance:none}
.hc-holder,#hc-card~.w-dyn-list{display:none!important}
#hc-card[data-mode="home"][data-ready]{min-height:0!important}
`;
let cssMin = transformSync(css, { loader: "css", minify: true }).code;
// The card opens one way (two quick folds), so the other openings and the
// preview-only bits are left out of what goes to Webflow.
cssMin = cssMin
  .replace(/[^{}@]*(data-open=(half|scroll|drift|write|fold)|hc-roller|hc-openTabs|hc-title|hc-snow|hc-treeCredit|data-tune|data-ink|data-place|data-shape|hc-embassyNav|hc-en[A-Z]\w*)[^{}]*\{[^{}]*\}/g, "")
  .replace(/@keyframes hc-(unfoldHalf|unroll|roll|rollGone|drift|write)\{(?:[^{}]*\{[^{}]*\})*\}/g, "");

const FONT = "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&display=swap";
// ---- JS ----
const trees = readFileSync(join(comp, "trees.ts"), "utf8");
const kermes = trees.slice(trees.indexOf('id: "kermes"'), trees.indexOf('id: "fuchs"'));
const spots = [...kermes.matchAll(/\[(0\.\d+), (0\.\d+)\]/g)].map((m) => [+m[1], +m[2]]);
let js = readFileSync(join(here, "card.js"), "utf8");
js = js.replace("var IMG = __IMG__", "var IMG = " + JSON.stringify(IMG)).replace("var SPOTS = __SPOTS__", "var SPOTS = " + JSON.stringify(spots));
// The styles and the font come in with the script, so the page needs one code block.
const jsMin = transformSync(js, { loader: "js", minify: true, target: "es2018" }).code;

// (fonts and styles are added by the script)
const unused = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&display=swap" rel="stylesheet">`;
// The head carries the styles and the font, so the card's space and colour are
// there from the first paint, and preloads the images the opening waits for.
const head =
  `<style>body{background:#13233b}#hc-card{display:block;min-height:100vh;min-height:100svh;background:#13233b}</style>` +
  `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
  `<link rel="stylesheet" href="${FONT}">` +
  `<link rel="preload" as="image" href="${IMG.street}" fetchpriority="high">` +
  `<link rel="preload" as="image" href="${IMG.paper}"><link rel="preload" as="image" href="${IMG.sun}"><link rel="preload" as="image" href="${IMG.wordmark}">` +
  `<style id="hc-style">${cssMin}</style>`;
const footer = `<script>${jsMin}</script>`;
// The homepage teaser: the same script and styles, without what only suits
// the card's own page (a night-blue page, hidden Collection Lists, preloads).
const homeCss = cssMin
  .replace("body{background:#13233b}", "")
  .replace(".hc-holder,#hc-card~.w-dyn-list{display:none!important}", ".hc-holder{display:none!important}");
if (homeCss.includes("body{") || homeCss.includes("w-dyn-list")) throw new Error("home css still has page-only rules");
const homeHead =
  `<style>#hc-card{display:block;background:#13233b}</style>` +
  `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
  `<link rel="stylesheet" href="${FONT}">` +
  `<style id="hc-style">${homeCss}</style>`;
mkdirSync(join(here, "dist"), { recursive: true });
writeFileSync(join(here, "dist/head.html"), head);
writeFileSync(join(here, "dist/footer.html"), footer);
writeFileSync(join(here, "dist/home-head.html"), homeHead);
// card.css is shared by the card page and the homepage, so it carries no
// page-wide rules; those go inline in the card page's head below.
writeFileSync(join(here, "dist/card.css"), homeCss);
writeFileSync(join(here, "dist/card.min.js"), jsMin);

// A local stand-in for the Webflow page: the root, a few published wishes.
const sample = (process.env.WISHES || "").split("|").filter(Boolean);
writeFileSync(
  join(here, "dist/test.html"),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Holiday card test</title><style>body{margin:0;font-family:Arial,sans-serif}</style>${head}</head><body>
<div id="hc-card" data-api="${process.env.API || ""}"></div>
<div class="hc-holder">${sample.map((w, i) => `<div data-hc-key="wish-${(1765400000000 - i * 60000).toString(36)}" data-hc-wish="${w.replace(/"/g, "&quot;")}" data-hc-from="${["Anna", "", "Pieter", "Sam", ""][i % 5]}"></div>`).join("")}</div>
${footer}</body></html>`,
);
console.log("head", head.length, "footer", footer.length, "spots", spots.length);

// ---- the Webflow snippets: styles and script served from this repo through
// jsDelivr, pinned to a commit (HC_SHA) and checked by their hash, so each page
// carries a few lines instead of 30 KB of pasted code. Commit and push dist
// first, then: HC_SHA=<that commit> node tools/holiday-card-webflow/build.mjs
if (process.env.HC_SHA) {
  const base = `https://cdn.jsdelivr.net/gh/ether-hill/frond-studio@${process.env.HC_SHA}/tools/holiday-card-webflow/dist/`;
  const sri = (f) => "sha384-" + createHash("sha384").update(readFileSync(join(here, "dist", f))).digest("base64");
  const css = `<link rel="stylesheet" href="${base}card.css" integrity="${sri("card.css")}" crossorigin="anonymous">`;
  const fonts = `<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONT}">`;
  writeFileSync(
    join(here, "dist/webflow-card-head.html"),
    `<style>body{background:#13233b}#hc-card{display:block;min-height:100vh;min-height:100svh;background:#13233b}#hc-card~.w-dyn-list{display:none!important}</style>` +
      fonts +
      `<link rel="preload" as="image" href="${IMG.street}" fetchpriority="high"><link rel="preload" as="image" href="${IMG.paper}"><link rel="preload" as="image" href="${IMG.sun}"><link rel="preload" as="image" href="${IMG.wordmark}">` +
      css,
  );
  writeFileSync(join(here, "dist/webflow-home-head.html"), `<style>#hc-card{display:block;background:#13233b}</style>` + fonts + css);
  writeFileSync(join(here, "dist/webflow-footer.html"), `<script src="${base}card.min.js" integrity="${sri("card.min.js")}" crossorigin="anonymous"></script>`);
  console.log("webflow snippets for", process.env.HC_SHA);
}
