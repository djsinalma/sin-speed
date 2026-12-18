// SIN & SPEED logo: wide, hard-slanted lowercase "sin & speed" with torn, brush-flicked edges (Russo One outlines
// stretched wide, then torn sideways by a turbulence displacement), white with a hot-pink offset shadow, and a
// hand-painted neon tagline (Kaushan Script). Text outlines come from scripts/logo/text-paths.json
// (python3 scripts/logo/text-paths.py > scripts/logo/text-paths.json).
//
// The torn edge is an SVG filter, which browsers render with different speed and quality, so the script bakes it:
//   node scripts/logo.mjs   ->  public/img/sinspeed-logo.svg (source) + public/img/sinspeed-logo.webp (used by the app)
// Needs Playwright (Chromium) and python3 with Pillow for the webp step.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const T = JSON.parse(readFileSync(new URL("./logo/text-paths.json", import.meta.url)));

const W = 1360, H = 300;
const SX = 1.55, SY = 0.82, SKEW = -22;
const titleW = T.brush.advance * SX;
const base = 150;
// skewX shifts the top of the letters left; centre the visual box.
const x0 = (W - titleW - 40) / 2;
const tagX = (W - T.tag.advance * 1.2) / 2 + 60, tagY = 246;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="sin &amp; speed · the ultimate category race">
  <defs>
    <path id="ss-t" d="${T.brush.d}"/>
    <filter id="ss-tear" x="-6%" y="-30%" width="112%" height="160%">
      <feTurbulence type="turbulence" baseFrequency="0.0008 0.045" numOctaves="1" seed="7" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="38" xChannelSelector="R" yChannelSelector="A"/>
    </filter>
    <linearGradient id="ss-fill" gradientUnits="userSpaceOnUse" x1="0" y1="-96" x2="0" y2="4">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="#f3f6ff"/><stop offset="0.6" stop-color="#c9d6ec"/><stop offset="1" stop-color="#ffffff"/>
    </linearGradient>
    <filter id="ss-glow" x="-10%" y="-40%" width="120%" height="180%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="10" result="b"/>
      <feFlood flood-color="#fc048c" flood-opacity="0.55"/><feComposite in2="b" operator="in" result="g"/>
      <feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="ss-neon" x="-10%" y="-60%" width="120%" height="220%">
      <feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <g filter="url(#ss-glow)">
    <g filter="url(#ss-tear)">
      <g transform="translate(${x0.toFixed(1)} ${base}) skewX(${SKEW}) scale(${SX} ${SY})">
        <use href="#ss-t" fill="#fc048c" transform="translate(7 11)"/>
        <use href="#ss-t" fill="#12030f" stroke="#12030f" stroke-width="5" stroke-linejoin="round" transform="translate(2.5 3.5)"/>
        <use href="#ss-t" fill="url(#ss-fill)"/>
      </g>
    </g>
  </g>
  <g transform="translate(${tagX.toFixed(1)} ${tagY}) rotate(-3) scale(1.2)" filter="url(#ss-neon)">
    <path d="${T.tag.d}" fill="#ff5fb8"/>
    <path d="${T.tag.d}" fill="#ffe3f2" transform="translate(-0.6 -0.6)" opacity="0.65"/>
  </g>
</svg>
`;
const svgUrl = new URL("../public/img/sinspeed-logo.svg", import.meta.url);
writeFileSync(svgUrl, svg);
console.log("public/img/sinspeed-logo.svg", svg.length, "bytes");

// Bake to a transparent webp at 1.5x, trimmed to the artwork.
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
const png = new URL("../public/img/sinspeed-logo.png", import.meta.url).pathname;
await page.locator("svg").screenshot({ path: png, omitBackground: true });
await browser.close();
const webp = new URL("../public/img/sinspeed-logo.webp", import.meta.url).pathname;
execFileSync("python3", ["-c", "import sys;from PIL import Image;im=Image.open(sys.argv[1]);b=im.getbbox();im.crop((max(0,b[0]-24),max(0,b[1]-24),min(im.width,b[2]+24),min(im.height,b[3]+24))).save(sys.argv[2],quality=90,method=6)", png, webp]);
execFileSync("rm", [png]);
console.log("public/img/sinspeed-logo.webp");
