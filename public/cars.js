// SIN & SPEED hypercars: one original wedge-shaped design, painted in the colors of the driver's avatar.
// Side view, facing right. Pure SVG strings so the same car works on phones, the TV and in the logo previews.

// Paint per avatar: body color, glow (wheel rings, light strip, nitro) and a darker shade for the lower body.
export const PAINT = {
  "sin-alma": { body: "#fc048c", glow: "#00e0ff" },
  "fur-fifi": { body: "#ff8fc8", glow: "#ffffff" },
  "tracksuit-tobi": { body: "#3346ff", glow: "#3cf2c8" },
  "kinky-karo": { body: "#5d5f6b", glow: "#ff2a3c" },
  "latex-lana": { body: "#17151c", glow: "#ff3cac" },
  "afterhours-andy": { body: "#ffd21a", glow: "#2a6bff" },
  "wodka-willy": { body: "#bfe6ff", glow: "#00e0ff" },
  "hinge-heidi": { body: "#d9a53a", glow: "#fff0b0" },
  "poly-pascal": { body: "#0aa3ff", glow: "#ffffff" },
  "horny-hannah": { body: "#ff3b1f", glow: "#ffe600" },
  "sidequest-simon": { body: "#0f6b45", glow: "#ffb000" },
  "promiscuous-phil": { body: "#b8643a", glow: "#fc048c" },
  "acrobatic-anna": { body: "#4dffc3", glow: "#fc048c" },
  "rambling-rosalie": { body: "#b8b8c4", glow: "#fc048c" },
  ursa: { body: "#8a5a3c", glow: "#ff5fa8" },
  vesper: { body: "#8a3cff", glow: "#d36bff" },
};
export const paintOf = (avatar) => PAINT[avatar] ?? PAINT["sin-alma"];

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1)))));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

let uid = 0;
// The car. `glow` paints the wheel rings, the side light strip and the nitro flame.
export function carSvg(avatar, { cls = "" } = {}) {
  const { body, glow } = paintOf(avatar);
  const id = "c" + (++uid).toString(36);
  const hi = shade(body, 1.55), lo = shade(body, 0.42), mid = shade(body, 0.8);
  const wheel = (cx) => `
    <g class="car__wheel" style="transform-origin:${cx}px 51px">
      <circle cx="${cx}" cy="51" r="13.5" fill="#0b0b0e"/>
      <circle cx="${cx}" cy="51" r="10.5" fill="none" stroke="${glow}" stroke-width="2.6" stroke-dasharray="3.2 1.6" filter="url(#${id}g)"/>
      <circle cx="${cx}" cy="51" r="6.5" fill="#1d1d24" stroke="${shade(glow, 0.7)}" stroke-width="1"/>
      <path d="M${cx - 5} ${51}h10M${cx} ${46}v10" stroke="#3a3a44" stroke-width="1.6"/>
    </g>`;
  return `<svg class="car ${cls}" viewBox="0 0 252 70" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${hi}"/><stop offset="0.3" stop-color="${body}"/><stop offset="0.62" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/>
    </linearGradient>
    <linearGradient id="${id}w" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#34405e"/><stop offset="0.5" stop-color="#07080d"/><stop offset="1" stop-color="#1a1030"/>
    </linearGradient>
    <linearGradient id="${id}f" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.25" stop-color="${glow}"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/>
    </linearGradient>
    <filter id="${id}g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <ellipse class="car__under" cx="126" cy="63" rx="106" ry="4.5" fill="${glow}" opacity="0.5" filter="url(#${id}g)"/>
  <path class="car__flame" d="M8 44 L-40 41 L-24 46 L-46 50 L8 51 Z" fill="url(#${id}f)"/>
  <!-- rear wing on two struts -->
  <path d="M22 30 L26 22 L30 22 L28 30 Z M40 29 L43 21 L47 21 L45 29 Z" fill="#0b0b0e"/>
  <path d="M2 19 L54 16 L55 21 L4 24 Z" fill="${lo}"/>
  <path d="M4 19.5 L54 16.5" stroke="${hi}" stroke-width="0.9" opacity="0.8"/>
  <!-- body: long low wedge, cab forward, high rear haunch -->
  <path d="M10 57 L6 40 L14 31 L58 27 L92 25 L122 15 L146 16 L180 30 L230 41 L246 47 L244 53 L236 57 Z" fill="url(#${id}b)"/>
  <!-- haunch intake, side blade, crease -->
  <path d="M30 38 L84 31 L70 45 L36 46 Z" fill="#0b0b0e" opacity="0.85"/>
  <path d="M100 47 L156 35 L166 49 Z" fill="#0b0b0e" opacity="0.8"/>
  <path d="M14 33 L92 27 L180 31 L244 48" fill="none" stroke="${hi}" stroke-opacity="0.6" stroke-width="1"/>
  <path d="M106 46 L154 37" stroke="${glow}" stroke-width="1.3" filter="url(#${id}g)"/>
  <!-- canopy -->
  <path d="M94 27 L124 18 L145 19 L174 31 L100 31 Z" fill="url(#${id}w)"/>
  <path d="M110 25 L126 19.5 L138 20 L118 29 Z" fill="#ffffff" opacity="0.14"/>
  <!-- wheel arches + wheels -->
  <path d="M36 58 A23 23 0 0 1 82 58 Z" fill="#050507"/>
  <path d="M168 58 A23 23 0 0 1 214 58 Z" fill="#050507"/>
  ${wheel(59)}${wheel(191)}
  <!-- lights -->
  <path d="M218 41 L246 47 L245 49.5 L220 44.5 Z" fill="#ffffff" filter="url(#${id}g)"/>
  <path d="M6 40 L12 33 L14 34 L9 41 Z" fill="${glow}" filter="url(#${id}g)"/>
  <path d="M84 55 L166 55" stroke="${glow}" stroke-width="1.8" stroke-linecap="round" filter="url(#${id}g)"/>
</svg>`;
}
