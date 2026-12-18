// SIN & SPEED logo: an original 80s chrome movie-title look. Heavy italic caps (Russo One) with a mirrored
// chrome fill (sky above a sharp horizon, sunset pink below), a deep extruded edge, speed streaks from the left
// and a hand-painted neon tagline (Kaushan Script). Text outlines come from scripts/logo/text-paths.json
// (python3 scripts/logo/text-paths.py).
import { readFileSync, writeFileSync } from "node:fs";
const T = JSON.parse(readFileSync(new URL("./logo/text-paths.json", import.meta.url)));

const W = 900, H = 330;
const gap = 20;
const titleW = T.sin.advance + gap + T.amp.advance + gap + T.speed.advance;
const x0 = (W - titleW) / 2 - 10, base = 168, top = base - 92;
const ampX = x0 + T.sin.advance + gap, speedX = ampX + T.amp.advance + gap;
const word = (p, x, y = base) => `<path transform="translate(${x.toFixed(1)} ${y})" d="${p.d}"/>`;
const title = `${word(T.sin, x0)}${word(T.amp, ampX, base - 6)}${word(T.speed, speedX)}`;
const DEPTH = 10;
const extrude = Array.from({ length: DEPTH }, (_, i) => `<use href="#ss-title" transform="translate(${(i + 1) * 0.9} ${(i + 1) * 1.15})"/>`).join("");
const tx = (W - T.tag.advance) / 2 + 30, ty = 262;
// Speed streaks in front of the S: thin chrome bars of different lengths.
const streaks = [[top + 14, 120, 3], [top + 34, 190, 5], [top + 56, 150, 4], [top + 76, 90, 3]]
  .map(([y, len, hgt]) => `<rect x="${(x0 - len - 14).toFixed(1)}" y="${y}" width="${len}" height="${hgt}" rx="${hgt / 2}" fill="url(#ss-streak)"/>`).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="SIN &amp; SPEED · the ultimate category race">
  <defs>
    <g id="ss-title">${title}</g>
    <linearGradient id="ss-chrome" gradientUnits="userSpaceOnUse" x1="0" y1="-92" x2="0" y2="0">
      <stop offset="0" stop-color="#f4fbff"/><stop offset="0.2" stop-color="#bfe9ff"/><stop offset="0.47" stop-color="#4fb9f0"/>
      <stop offset="0.5" stop-color="#ffffff"/><stop offset="0.53" stop-color="#2a0f2e"/>
      <stop offset="0.72" stop-color="#8a1f6a"/><stop offset="0.9" stop-color="#fc048c"/><stop offset="1" stop-color="#ffc2e4"/>
    </linearGradient>
    <linearGradient id="ss-edge" gradientUnits="userSpaceOnUse" x1="0" y1="-92" x2="0" y2="14">
      <stop offset="0" stop-color="#3b0a3a"/><stop offset="1" stop-color="#12030f"/>
    </linearGradient>
    <linearGradient id="ss-streak" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#00e0ff" stop-opacity="0"/><stop offset="0.7" stop-color="#bfe9ff"/><stop offset="1" stop-color="#ffffff"/>
    </linearGradient>
    <linearGradient id="ss-line" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fc048c" stop-opacity="0"/><stop offset="0.5" stop-color="#fc048c"/><stop offset="1" stop-color="#fc048c" stop-opacity="0"/>
    </linearGradient>
    <filter id="ss-glow" x="-10%" y="-40%" width="120%" height="180%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="9" result="b"/>
      <feFlood flood-color="#fc048c" flood-opacity="0.75"/><feComposite in2="b" operator="in" result="g"/>
      <feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="ss-neon" x="-10%" y="-60%" width="120%" height="220%">
      <feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <g transform="skewX(-13) translate(${(base * 0.231).toFixed(1)} 0)">
    ${streaks}
    <g filter="url(#ss-glow)">
      <g fill="url(#ss-edge)">${extrude}</g>
      <use href="#ss-title" fill="url(#ss-chrome)" stroke="#12030f" stroke-width="2.2" paint-order="stroke"/>
    </g>
    <use href="#ss-title" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="0.9"/>
  </g>
  <path d="M${x0 + 30} ${base + 34} L${x0 + titleW + 40} ${base + 34}" stroke="url(#ss-line)" stroke-width="2"/>
  <g transform="translate(${tx.toFixed(1)} ${ty}) rotate(-4)" filter="url(#ss-neon)">
    <path d="${T.tag.d}" fill="#ff5fb8"/>
    <path d="${T.tag.d}" fill="#ffe3f2" transform="translate(-0.6 -0.6)" opacity="0.65"/>
  </g>
  <g fill="#ffffff" filter="url(#ss-neon)">
    <path transform="translate(${speedX + T.speed.advance - 2} ${top - 2})" d="M0 -14 L3 -3 L14 0 L3 3 L0 14 L-3 3 L-14 0 L-3 -3Z"/>
  </g>
</svg>
`;
writeFileSync(new URL("../public/img/sinspeed-logo.svg", import.meta.url), svg);
console.log("public/img/sinspeed-logo.svg", svg.length, "bytes");
