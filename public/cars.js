// SIN & SPEED hypercars: four original photoreal designs (two 80s retro, two futuristic), side view facing right,
// each painted in the colors of the driver's avatar (public/img/cars/<avatar>.webp, made from Canva AI renders).

// Paint per avatar: body color and glow (underglow, nitro flame, avatar ring).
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

// Which body each avatar drives: wedge + coupe are 80s retro, cyber + ev are futuristic.
export const DESIGN = {
  "sin-alma": "wedge",
  "fur-fifi": "ev",
  "tracksuit-tobi": "coupe",
  "kinky-karo": "cyber",
  "latex-lana": "cyber",
  "afterhours-andy": "wedge",
  "wodka-willy": "ev",
  "hinge-heidi": "coupe",
  "poly-pascal": "cyber",
  "horny-hannah": "wedge",
  "sidequest-simon": "coupe",
  "promiscuous-phil": "ev",
  "acrobatic-anna": "cyber",
  "rambling-rosalie": "coupe",
  ursa: "ev",
  vesper: "wedge",
};

// The car as HTML: underglow, nitro flame, the photo, and a hidden explosion that fires on a throw-out.
export function carSvg(avatar, { cls = "" } = {}) {
  const id = PAINT[avatar] ? avatar : "sin-alma";
  return `<span class="car car--${DESIGN[id] ?? "wedge"} ${cls}" aria-hidden="true">
  <span class="car__under"></span><span class="car__flame"></span>
  <img class="car__img" src="/img/cars/${id}.webp?v=2026-12-18.2" alt="" draggable="false">
  <span class="car__boom"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
</span>`;
}
