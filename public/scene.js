// The living start photo of SIN & SPEED (kit/backdrop.js): the supercar in the neon alley.
// Headlights look at the pointer, lanterns light up along its way, puddles ripple, maple leaves blow aside. A tap revs the engine.
const PINK = [255, 80, 175], CYAN = [60, 200, 255], WARM = [255, 176, 90];
const L = (w, h, r, c, kind, list) => list.map(([x, y]) => ({ x: x / w, y: y / h, r, c, kind }));
const LEAF = [[0, -1], [0.22, -0.35], [0.95, -0.4], [0.42, 0.08], [0.6, 0.85], [0, 0.42], [-0.6, 0.85], [-0.42, 0.08], [-0.95, -0.4], [-0.22, -0.35]];
let rev = 0, wait = 0;

function leaf(s, x, y, vy = s.rnd(5, 9)) {
  s.add({ x, y, vx: s.rnd(-5, 2), vy, life: s.rnd(6, 10), size: s.rnd(0.8, 1.5), rot: s.rnd(0, 6), vr: s.rnd(-1.6, 1.6), c: s.pick(["#ff4f9e", "#d92b78", "#ff86bd"]), w: s.rnd(0, 6),
    step(p, dt) { // the pointer is wind
      p.vy += (7 - p.vy) * dt * 0.8; p.vx += (Math.sin(p.age * 1.6 + p.w) * 7 - 3 - p.vx) * dt * 0.9;
      const [mx, my] = s.at(s.ptr.x, s.ptr.y), dx = (p.x - mx) / s.unit, dy = (p.y - my) / s.unit, d = Math.hypot(dx, dy) || 1; if (d < 15 && s.ptr.on > 0.3) { const k = (1 - d / 15) * 150 * dt; p.vx += (dx / d) * k + s.ptr.vx * 60 * dt; p.vy += (dy / d) * k; }
    },
    draw(g, p, f, u) { const r = p.size * u; g.rotate(p.rot); g.scale(1, 0.3 + 0.7 * Math.abs(Math.cos(p.age * 1.7 + p.w))); g.globalAlpha = Math.min(1, f * 4, p.age * 3) * 0.95; g.fillStyle = p.c; g.beginPath(); for (const [a, b] of LEAF) g.lineTo(a * r, b * r); g.fill(); } });
}

const racer = { img: null, snapped: false };

export default {
  torch: { color: [255, 110, 190], size: 0.25, power: 0.8 },
  photos: {
    home: { eggs: [[0.22, 0.455, 0.055]], // the warm lamp on the left wall
      heads: [[0.39, 0.69], [0.518, 0.7]], tail: [0.845, 0.72], tree: (x, y) => (x > 0.6 && y < 0.24) || (x < 0.18 && y < 0.2),
      lamps: [...L(1280, 720, 0.032, PINK, "lantern", [[292, 60], [370, 86], [443, 108], [510, 128], [574, 144], [634, 157], [690, 167], [742, 176], [791, 181], [832, 183], [869, 182], [903, 183]]),
        ...L(1280, 720, 0.016, PINK, "lantern", [[420, 222], [456, 234], [489, 247], [520, 256], [550, 264], [578, 270], [604, 276], [629, 279], [652, 284], [675, 286], [697, 287], [717, 287]]),
        ...L(1280, 720, 0.06, CYAN, "neon", [[152, 225], [447, 328]]), ...L(1280, 720, 0.035, WARM, "lamp", [[281, 327], [401, 388], [1216, 306]]), ...L(1280, 720, 0.11, PINK, "neon", [[900, 230], [1070, 212]])],
    },
    "home-small": { eggs: [[0.66, 0.045, 0.045]], // up in the maple tree
      heads: [[0.296, 0.7]], tail: [0.98, 0.72], tree: (x, y) => x > 0.55 && y < 0.25,
      lamps: [...L(405, 720, 0.026, PINK, "lantern", [[36, 143], [91, 157], [141, 167], [189, 176], [232, 180], [271, 183], [303, 183], [334, 183]]),
        ...L(405, 720, 0.013, PINK, "lantern", [[14, 264], [40, 271], [64, 278], [87, 282], [107, 284], [128, 285], [148, 286], [166, 286]]), ...L(405, 720, 0.08, PINK, "neon", [[330, 232]])],
    },
  },
  sounds: { flyby: (t, k) => { k.blip("sawtooth", 150, t, 0.7, 0.16, 330); k.blip("sawtooth", 320, t + 0.7, 1, 0.16, 90); k.noise(t + 0.4, 0.9, 0.25, 500, 3500, 0.8); }, snap: (t, k) => { k.noise(t, 0.06, 0.4, 6000, 2000, 1); k.blip("square", 1900, t + 0.05, 0.05, 0.06); }, rev: (t, k) => { k.blip("sawtooth", 62, t, 0.45, 0.22, 190); k.blip("sawtooth", 93, t, 0.45, 0.12, 285); k.blip("sawtooth", 170, t + 0.42, 0.6, 0.2, 58); k.noise(t, 0.9, 0.16, 300, 1100, 0.8); }, buzz: (t, k) => { for (let i = 0; i < 4; i++) k.blip("sawtooth", 100, t + i * 0.09 + Math.random() * 0.03, 0.05, 0.12); } },
  tick(s, dt) {
    const p = s.ptr; rev = Math.max(0, rev - dt * 0.8);
    for (const [x, y] of s.spec.heads) {
      const shake = s.calm ? 0 : Math.sin(s.t * 70) * rev * 0.002, dx = (p.x - x) * p.on, reach = 0.24 + rev * 0.14, a = Math.PI / 2 + 0.25 - Math.max(-1, Math.min(1, dx * 2.2)) * 0.75;
      s.beam(x, y + shake, x + Math.cos(a) * reach * 0.8, y + Math.sin(a) * reach, 7 + rev * 5, [255, 150, 215], 0.2 + p.on * 0.18 + rev * 0.5);
      s.glow(...s.at(x, y + shake), s.unit * (5 + rev * 9), [255, 120, 200], 0.25 + p.on * 0.2 + rev * 0.7);
    }
    if (rev > 0.35 && !s.calm) { const [x, y] = s.at(...s.spec.tail); s.add({ x, y, vx: s.rnd(12, 34), vy: s.rnd(-6, 1), drag: 1.4, size: s.rnd(1.6, 3.6), life: s.rnd(0.6, 1.2), c: [105, 60, 95] }); }
    if (!s.calm && (wait -= dt) < 0) { wait = s.rnd(0.4, 1); leaf(s, s.rnd(0.35, 1.05) * s.width, -2 * s.unit); }
  },
  // Easter egg: rest the pointer on the warm lamp on the left wall. Sin Alma races past and the speed camera catches the number of the beast.
  egg: {
    life: 4.6, sound: "flyby",
    start() { racer.snapped = false; racer.img ||= Object.assign(new Image(), { src: "/img/cars/sin-alma.webp" }); },
    draw(s, k) {
      const { g } = s, u = s.unit, [l, r] = s.span, w = r - l, wide = s.width > s.height, q = Math.min(1, k / 0.42), x = l + w * (-0.25 + q * 1.6), y = 0.93, [px, py] = s.at(x, y, 0.6), im = racer.img, cw = u * (wide ? 40 : 30), ch = im.width ? (cw * im.height) / im.width : 0;
      if (q < 1) {
        const tr = g.createLinearGradient(px - u * 90, 0, px, 0); tr.addColorStop(0, "rgba(252,4,140,0)"); tr.addColorStop(1, "rgba(252,4,140,.75)"); g.globalCompositeOperation = "lighter"; g.fillStyle = tr; for (const d of [0.32, 0.45, 0.58]) g.fillRect(px - u * 90, py - ch * d, u * 90, u * 0.45);
        s.glow(px + cw * 0.45, py - ch * 0.4, u * 12, [255, 190, 230], 0.8); g.globalCompositeOperation = "source-over"; if (ch) g.drawImage(im, px - cw / 2, py - ch, cw, ch);
        s.ring(x, y, 0.5); s.pulse("light", x, y - 0.1, { r: 0.25, v: 0.2, life: 0.25 }); s.add({ x: px - cw * 0.4, y: py, vx: s.rnd(-20, -5), vy: s.rnd(-26, -8), g: 70, size: s.rnd(0.4, 1), life: 0.5, c: s.pick([PINK, [190, 220, 255]]) });
      }
      if (k > 0.24 && !racer.snapped) { racer.snapped = true; s.flash([255, 255, 255], 0.7); s.sfx("snap"); }
      if (k > 0.26) { // the ticket
        const a = Math.min(1, (k - 0.26) * 14, (1 - k) * 8), [tx, ty] = [s.width * (wide ? 0.86 : 0.34), s.height * (wide ? 0.72 : 0.065)], h = u * (wide ? 5.4 : 3.4); g.globalAlpha = a; g.globalCompositeOperation = "source-over"; g.translate(tx, ty); g.rotate(-0.06); g.scale(1.25 - a * 0.25, 1.25 - a * 0.25);
        g.fillStyle = "rgba(12,8,20,.88)"; g.strokeStyle = "#fc048c"; g.lineWidth = u * 0.35; g.beginPath(); g.roundRect(-h * 2.5, -h * 1.05, h * 5, h * 2.1, h * 0.25); g.fill(); g.stroke();
        g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.font = `${h * 0.68}px "SA Pixel", "Press Start 2P", monospace`; g.fillText("666 km/h", 0, -h * 0.25, h * 4.6); g.fillStyle = "#00e0ff"; g.font = `${h * 0.27}px "SA Pixel", "Press Start 2P", monospace`; g.fillText("SPEEDING IS A SIN", 0, h * 0.55, h * 4.6);
      }
    },
  },
  click(s, x, y) {
    if (s.spec.tree(x, y)) { const [px, py] = s.at(x, y); for (let i = 0; i < (s.calm ? 5 : 26); i++) leaf(s, px + s.rnd(-9, 9) * s.unit, py + s.rnd(-5, 5) * s.unit, s.rnd(-8, 12)); return "whoosh"; }
    const l = s.lampAt(x, y, 1.2);
    if (l && l.kind === "neon") { const near = s.spec.lamps.filter((q) => q.kind === "neon" && s.dist(q.x, q.y, l.x, l.y) < 0.35); for (const q of near) [0.07, 0.07, 0.12].reduce((t, d) => { setTimeout(() => { q.off = d; }, t); return t + 190; }, 0); return "buzz"; }
    if (l) { for (const q of s.spec.lamps) if (q.kind === "lantern") setTimeout(() => { q.hit = 1.2; }, s.dist(q.x, q.y, l.x, l.y) * 900); return "select"; }
    rev = 1; s.flash([255, 110, 190], 0.18); s.pulse("light", ...s.spec.heads[0], { r: 0.4, v: 0.8, life: 1 }); return "rev";
  },
};
