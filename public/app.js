// SIN & SPEED client. Vanilla JS, no build step. All game logic lives on the server;
// this file only renders state and sends player actions.

// Must match src/build.ts. A different server build makes the page reload itself.
const BUILD = "2026-12-19.3";

import * as Fx from "/fx.js?v=2026-12-19.3";
import * as Stage from "/stage.js?v=2026-12-19.3";
import { carSvg, paintOf } from "/cars.js?v=2026-12-19.3";
// Sin Radio lives on sinlash (one playlist for all the games).
Fx.setRadio("https://sinlash.sinalma-official.workers.dev/audio/radio.json");

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");
const params = new URLSearchParams(location.search);
// When embedded in the shop, the theme passes the page URL so invite links point to the shop.
const SHARE_BASE = params.get("share") || location.origin + location.pathname;

let ws = null;
let state = null;
let session = null; // { code, pid, token, name }
let clockOffset = 0;
let screenKey = "";
let retry = 0;
let retryTimer = null;
let wantSocket = false;
let ui = { confettiGame: null };

// ---- helpers ------------------------------------------------------------------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v; // only ever used with static strings
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const pad2 = (n) => String(n).padStart(2, "0");
const me = () => state?.players.find((p) => p.id === state.me);
const isHost = () => state && state.hostId === state.me;
const avatar = (p, size) => p.avatar
  ? h("img", { class: `avatar avatar--img${size ? " avatar--" + size : ""}`, src: avSrc(p.avatar), alt: "", "aria-hidden": "true" })
  : h("span", { class: `avatar c${p.color % 8}`, "aria-hidden": "true" }, (p.name || "?")[0].toUpperCase());

// Avatar art URL, versioned so phones never keep showing an old drawing.
function avSrc(id) { return `/img/avatars/${id}.webp?v=${BUILD}`; }
const CROWN_SVG = '<svg viewBox="0 0 24 18" aria-hidden="true"><path d="M2 16 L1 4 L7 9 L12 1 L17 9 L23 4 L22 16Z" fill="#ffd84a" stroke="#121212" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="11" r="1.8" fill="#fc048c"/></svg>';
function crownIcon(cls = "") { const el = h("span", { class: `crown ${cls}` }); el.innerHTML = CROWN_SVG; return el; }
// Devil horns for the Biggest Sinner, a halo for the Saint.
const HORNS_SVG = '<svg viewBox="0 0 32 18" aria-hidden="true"><path d="M3 17 C2 9 4 3 9 1 C8 6 9 10 13 14Z" fill="#fc048c" stroke="#121212" stroke-width="1.6" stroke-linejoin="round"/><path d="M29 17 C30 9 28 3 23 1 C24 6 23 10 19 14Z" fill="#fc048c" stroke="#121212" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const HALO_SVG = '<svg viewBox="0 0 32 14" aria-hidden="true"><ellipse cx="16" cy="7" rx="13" ry="4.5" fill="none" stroke="#121212" stroke-width="5"/><ellipse cx="16" cy="7" rx="13" ry="4.5" fill="none" stroke="#ffd84a" stroke-width="2.6"/></svg>';
function hornsIcon(cls = "") { const el = h("span", { class: `crown horns ${cls}` }); el.innerHTML = HORNS_SVG; return el; }
function haloIcon(cls = "") { const el = h("span", { class: `crown halo ${cls}` }); el.innerHTML = HALO_SVG; return el; }

// Character-select roster (art in /img/avatars, film renders, see scripts/avatars.mjs for ids).
const ROSTER = [
  {
    "id": "sin-alma",
    "name": "Sin Alma",
    "tag": "your idol's favorite dj. born to sin!",
    "crown": "king"
  },
  {
    "id": "fur-fifi",
    "name": "SixSeven",
    "tag": "Arrived Friday, leaves Tuesday",
    "crown": "queen"
  },
  {
    "id": "tracksuit-tobi",
    "name": "Parasexx",
    "tag": "Whistle at every drop",
    "crown": "king"
  },
  {
    "id": "kinky-karo",
    "name": "Kinky K",
    "tag": "Knows every darkroom by name, position and taste.",
    "crown": "queen"
  },
  {
    "id": "latex-lana",
    "name": "Latex Lana",
    "tag": "Dress code is a lifestyle",
    "crown": "queen"
  },
  {
    "id": "afterhours-andy",
    "name": "Afterhours Arti",
    "tag": "Still going, somehow",
    "crown": "king"
  },
  {
    "id": "wodka-willy",
    "name": "Wodka Willy",
    "tag": "Just one more round",
    "crown": "king"
  },
  {
    "id": "hinge-heidi",
    "name": "Hinge Heidi",
    "tag": "Swiping between sets",
    "crown": "queen"
  },
  {
    "id": "poly-pascal",
    "name": "Poly Pascal",
    "tag": "Brought his partner, her partner and their partner",
    "crown": "king"
  },
  {
    "id": "horny-hannah",
    "name": "Horny Hannah",
    "tag": "Already flirting with the bouncer",
    "crown": "queen"
  },
  {
    "id": "sidequest-simon",
    "name": "Sidequest Simon",
    "tag": "Went for a lighter, came back with a band",
    "crown": "king"
  },
  {
    "id": "promiscuous-phil",
    "name": "Promiscuous P",
    "tag": "Shirt off by the second drop",
    "crown": "king"
  },
  {
    "id": "acrobatic-anna",
    "name": "Acrobatic Anna",
    "tag": "Best moves, right behind the decks",
    "crown": "queen"
  },
  {
    "id": "rambling-rosalie",
    "name": "Rambling Rosalie",
    "tag": "Long story short... it's not short",
    "crown": "queen"
  },
  {
    "id": "ursa",
    "name": "Kuma",
    "tag": "Free hugs, all night long",
    "crown": "queen"
  },
  {
    "id": "vesper",
    "name": "Vesper",
    "tag": "Only comes out after dark",
    "crown": "queen"
  }
];


function toast(msg, ms = 2600) {
  $toast.textContent = msg;
  $toast.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => ($toast.hidden = true), ms);
}

function saveSession() { if (session) localStorage.setItem("sspeed:" + session.code, JSON.stringify(session)); localStorage.setItem("sspeed:name", session?.name || ""); }
function loadSession(code) { try { return JSON.parse(localStorage.getItem("sspeed:" + code) || "null"); } catch { return null; } }

function send(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); else toast("Reconnecting…"); }

// ---- connection ---------------------------------------------------------------
function connect() {
  wantSocket = true;
  clearTimeout(retryTimer);
  if (ws && ws.readyState <= 1) { ws.onclose = null; ws.close(); }
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/api/rooms/${session.code}/ws`);
  ws.onopen = () => {
    retry = 0;
    ws.send(JSON.stringify(session.present ? { t: "present" } : { t: "join", name: session.name, pid: session.pid, token: session.token }));
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.build && msg.build !== BUILD) {
      // Old page open in a tab: reload once to get the current game.
      const key = "sspeed:reloaded:" + msg.build;
      if (!sessionStorage.getItem(key)) { sessionStorage.setItem(key, "1"); location.reload(); return; }
    }
    if (msg.t === "welcome" && msg.screen) { /* Presentation Mode: nothing to remember */ }
    else if (msg.t === "welcome") { session.pid = msg.pid; session.token = msg.token; saveSession(); }
    else if (msg.t === "state") {
      clockOffset = msg.serverNow - Date.now();
      const prev = state;
      state = msg;
      if (state.screen) stageOnState(prev, state);
      render(prev);
      fxOnState(prev, state);
    }
    else if (msg.t === "react") stageOnReact(msg);
    else if (msg.t === "error") {
      if (msg.code === "no_room" || msg.code === "full") { leave(); toast(msg.message, 4000); }
      else toast(msg.message);
    } else if (msg.t === "kicked") { leave(); toast("The host removed you from the room."); }
  };
  ws.onclose = (e) => {
    if (!wantSocket || e.code === 4404 || e.code === 4000 || e.code === 4410) return;
    retry++;
    retryTimer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry));
  };
}

function leave() {
  wantSocket = false;
  ws?.close();
  if (session && !session.present) localStorage.removeItem("sspeed:" + session.code);
  session = null; state = null; screenKey = "";
  Fx.radio(false); Fx.setRole("phone");
  document.body.classList.remove("is-present", "is-present-lobby");
  history.replaceState(null, "", location.pathname + (params.get("share") ? "?share=" + encodeURIComponent(params.get("share")) : ""));
  renderHome();
}

async function joinRoom(code, name) {
  code = code.toUpperCase().replace(/[^A-Z]/g, "");
  if (code.length !== 4) return toast("Room codes have 4 letters.");
  const res = await fetch(`/api/rooms/${code}`).then((r) => r.json()).catch(() => null);
  if (!res?.exists) return toast("Room not found. Check the code.");
  const prev = loadSession(code);
  session = prev && prev.pid ? { ...prev, name: name || prev.name } : { code, name };
  saveSession();
  const u = new URL(location.href); u.searchParams.set("room", code); history.replaceState(null, "", u);
  connect();
}

async function createRoom(name) {
  const res = await fetch("/api/rooms", { method: "POST" }).then((r) => r.json()).catch(() => null);
  if (!res?.code) return toast("Couldn't open a room. Try again.");
  await joinRoom(res.code, name);
}

// ---- timer loop -----------------------------------------------------------------
function tick() {
  requestAnimationFrame(tick);
  frame();
  if (!state?.phaseEndsAt) return;
  const left = Math.max(0, state.phaseEndsAt - (Date.now() + clockOffset));
  const total = tick.total || 1;
  document.querySelectorAll("[data-timer-bar]").forEach((b) => {
    b.style.transform = `scaleX(${Math.min(1, left / total)})`;
    b.classList.toggle("low", left < 10000);
  });
  document.querySelectorAll("[data-secs]").forEach((s) => {
    const n = Math.ceil(left / 1000);
    s.textContent = n;
    s.classList.toggle("low", n <= 10);
  });
  fxTick(Math.ceil(left / 1000));
  if (state.screen) Stage.tense(["race"].includes(state.phase) && left > 0 && left <= 5500);
}
requestAnimationFrame(tick);

function confetti() {
  const box = h("div", { class: "confetti", "aria-hidden": "true" });
  const colors = ["#fc048c", "#00e0ff", "#ffffff", "#fc048c"];
  for (let i = 0; i < 70; i++) {
    const s = h("i");
    s.style.left = Math.random() * 100 + "vw";
    s.style.background = colors[i % colors.length];
    s.style.animationDuration = 2.2 + Math.random() * 2.5 + "s";
    s.style.animationDelay = Math.random() * 0.8 + "s";
    box.append(s);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 6000);
}



// QR code with the invite link: friends scan it with their camera and land on the join screen.
function qrBox(url) {
  if (typeof qrcode !== "function") return null;
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount(), m = 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + m} ${y + m}h1v1h-1z`;
  const box = h("figure", { class: "qr", role: "button", tabindex: "0", title: "Show big", onclick: () => qrFull(box.querySelector("svg").outerHTML) });
  box.innerHTML = `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="QR code to join room ${state.code}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#121212"/></svg>`;
  box.append(h("figcaption", { class: "label" }, "scan to join · no typing"));
  return box;
}
function qrFull(svg) {
  const el = h("div", { class: "qr-full", onclick: () => el.remove() },
    h("span", { class: "eyebrow" }, "scan to join"), h("div", { class: "qr-full__code", html: svg }),
    h("span", { class: "code-box__code" }, state.code), h("span", { class: "muted" }, "Tap anywhere to close"));
  document.body.append(el);
}


// ---- Presentation Mode ------------------------------------------------------------------
// A big screen (TV, beamer, laptop on HDMI) that watches a room without playing: room code + QR,
// the start lights, the live race and the podium. Players keep using their phones.
const TV_SVG = '<svg viewBox="0 0 24 20" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M7 19h10M12 15v4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 6h4M6 9.5h7" stroke="#fc048c" stroke-width="2" stroke-linecap="round"/></svg>';
function tvIcon(cls = "") { const el = h("span", { class: `tv ${cls}` }); el.innerHTML = TV_SVG; return el; }
const presentUrl = (code) => `${location.origin}/?present=${code}${params.get("share") ? "&share=" + encodeURIComponent(params.get("share")) : ""}`;
const joinUrl = () => `${SHARE_BASE}${SHARE_BASE.includes("?") ? "&" : "?"}room=${state.code}`;
const shortUrl = (u) => { try { const x = new URL(u); return (x.host + x.pathname).replace(/\/$/, ""); } catch { return u; } };
function qrSvg(text) {
  if (typeof qrcode !== "function") return "";
  const qr = qrcode(0, "M"); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), q = 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + q * 2} ${n + q * 2}" shape-rendering="crispEdges" role="img" aria-label="QR code to join"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#121212"/></svg>`;
}

// Chip in the phone lobby: open the room on a TV, and see whether a screen is connected.
function presentChip() {
  const on = (state.screens || 0) > 0;
  return h("div", { class: `present-chip ${on ? "is-on" : ""}` },
    tvIcon(),
    h("span", { class: "present-chip__txt" }, h("b", {}, "Presentation Mode"), h("span", { class: "muted" }, on ? " · screen connected" : " · show the game on a TV or beamer")),
    h("a", { class: "btn btn--ghost btn--small", href: presentUrl(state.code), target: "_blank", rel: "noopener" }, on ? "Open again" : "Open"));
}

function renderPresentSetup() {
  $app.replaceChildren();
  document.body.classList.add("is-home");
  const codeIn = h("input", { class: "input input--code", maxlength: 4, placeholder: "CODE", autocapitalize: "characters", autocomplete: "off", value: (params.get("room") || "").toUpperCase() });
  const go = async (code) => {
    code = String(code || "").toUpperCase().replace(/[^A-Z]/g, "");
    if (code.length !== 4) return toast("Room codes have 4 letters.");
    const res = await fetch(`/api/rooms/${code}`).then((r) => r.json()).catch(() => null);
    if (!res?.exists) return toast("Room not found. Check the code.");
    startPresent(code);
  };
  const create = async () => {
    const res = await fetch("/api/rooms", { method: "POST" }).then((r) => r.json()).catch(() => null);
    if (!res?.code) return toast("Couldn't open a room. Try again.");
    startPresent(res.code);
  };
  $app.append(h("section", { class: "screen" },
    h("div", { class: "row", style: "justify-content:space-between" }, h("span", { class: "eyebrow" }, "presentation mode"), h("button", { class: "link", onclick: () => renderHome() }, "Back")),
    h("div", { class: "logo" }, h("h1", { class: "logo__mark" }, h("img", { src: LOGO(), alt: "SIN & SPEED", width: 900, height: 330 }))),
    h("div", { class: "card home-join" },
      h("div", { class: "row" }, tvIcon("tv--lg"), h("p", { style: "margin:0" }, "Put this screen on a TV or beamer. It doesn't play: it shows the room code, the start lights, the live race with every car and every term, and the podium. Everyone plays on their phone.")),
      h("button", { class: "btn", onclick: create }, "Open a new room on this screen"),
      h("div", { class: "divider pixel" }, "or show a room"),
      h("div", { class: "row" }, codeIn, h("button", { class: "btn btn--ghost", style: "width:auto;flex:none", onclick: () => go(codeIn.value) }, "Show")),
      h("p", { class: "muted", style: "font-size:13px;margin:0" }, "Tip: press F for fullscreen. The first player who joins becomes the host and starts the game."),
    ),
  ));
}

function startPresent(code) {
  session = { code, present: true };
  const u = new URL(location.href); u.searchParams.delete("room"); u.searchParams.set("present", code); history.replaceState(null, "", u);
  document.body.classList.add("is-present");
  Fx.setRole("screen");
  keepAwake();
  connect();
}

// Keep the TV from going to sleep while the game runs.
async function keepAwake() {
  try { keepAwake.lock = await navigator.wakeLock?.request("screen"); } catch { /* not supported */ }
}
document.addEventListener("visibilitychange", () => { if (session?.present && document.visibilityState === "visible") keepAwake(); });
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
document.addEventListener("keydown", (e) => { if (session?.present && (e.key === "f" || e.key === "F") && !e.target.closest?.("input,textarea")) toggleFullscreen(); });



// ---- SIN & SPEED screens ------------------------------------------------------------------
const byId = (id) => state.players.find((p) => p.id === id);
const nameOf = (id) => byId(id)?.name ?? "someone";
const sipLabel = (n) => `${n} sip${n === 1 ? "" : "s"}`;
const LOGO = () => `/img/sinspeed-logo.webp?v=${BUILD}`;
const race = () => state.race;
const DIFF = { 1: "easy", 2: "medium", 3: "hard" };
const LEVELS = [["easy", "Easy"], ["mixed", "Mixed"], ["hard", "Hard"]];
const packOf = (key) => key === "custom" ? { key, name: "House Rules", blurb: "Your own categories", color: "#ffffff" } : state.packs?.find((p) => p.key === key) ?? { key, name: key, color: "#fc048c" };
const ordinal = (n) => n + (["th", "st", "nd", "rd"][((n % 100) - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
const now = () => Date.now() + clockOffset;

// A car in its driver's paint, with the avatar riding along as a badge.
function carEl(p, { cls = "" } = {}) {
  const box = h("span", { class: `rig ${cls}`, "data-pid": p.id, style: `--glow:${paintOf(p.avatar).glow};--body:${paintOf(p.avatar).body}` });
  box.innerHTML = carSvg(p.avatar);
  box.append(h("img", { class: "rig__av", src: avSrc(p.avatar), alt: "" }));
  return box;
}

function hud(title = null) {
  const meP = me();
  return h("div", { class: "hud-wrap" },
    h("div", { class: "hud" },
      h("div", { class: "row hud__left" }, h("img", { class: "hud__logo", src: LOGO(), alt: "SIN & SPEED" }),
        title ? h("span", { class: "pixel muted hud__title" }, title) : null),
      h("div", { class: "row" },
        isHost() && state.phase !== "lobby" && state.phase !== "final" ? h("button", { class: "btn btn--ghost btn--small", onclick: () => send({ t: "skip" }), title: "Host: skip to the next step" }, "skip >") : null,
        state.phaseEndsAt ? h("span", { class: "secs", "data-secs": "" }, "") : null,
        h("span", { class: "score-chip" }, `${meP?.points ?? 0} pts`),
      ),
    ),
    state.phaseEndsAt ? h("div", { class: "timer" }, h("div", { class: "timer__bar", "data-timer-bar": "" })) : null,
  );
}

function renderHome() {
  $app.replaceChildren();
  setBg(null);
  document.body.classList.add("is-home");
  const name = localStorage.getItem("sspeed:name") || "";
  const presetCode = (params.get("room") || "").toUpperCase();
  const nameIn = h("input", { class: "input", id: "name", maxlength: 16, placeholder: "Your name", autocomplete: "nickname", value: name, enterkeyhint: "next" });
  const codeIn = h("input", { class: "input input--code", id: "code", maxlength: 4, placeholder: "CODE", autocapitalize: "characters", autocomplete: "off", value: presetCode, inputmode: "text" });
  const getName = () => {
    const n = nameIn.value.trim();
    if (!n) { toast("Pick a name first."); nameIn.focus(); return null; }
    return n;
  };
  $app.append(h("section", { class: "screen" },
    h("div", { class: "logo" },
      h("h1", { class: "logo__mark" }, h("img", { src: LOGO(), alt: "SIN & SPEED", width: 900, height: 330 })),
      h("p", { class: "logo__tag" }, "Think fast. Name first. ", h("b", {}, "Race ahead.")),
    ),
    h("div", { class: "card home-join" },
      h("label", { class: "label", for: "name" }, "Your name"),
      nameIn,
      presetCode
        ? h("button", { class: "btn", onclick: () => { const n = getName(); if (n) joinRoom(codeIn.value, n); } }, `Join room ${presetCode}`)
        : h("button", { class: "btn", onclick: () => { const n = getName(); if (n) createRoom(n); } }, "Start a room"),
      h("div", { class: "divider pixel" }, presetCode ? "or other code" : "or join one"),
      h("div", { class: "row" },
        codeIn,
        h("button", { class: "btn btn--ghost", style: "width:auto;flex:none", onclick: () => { const n = getName(); if (n) joinRoom(codeIn.value, n); } }, "Join"),
      ),
    ),
    h("details", { class: "card" },
      h("summary", { class: "row", style: "justify-content:space-between" }, h("span", { class: "eyebrow" }, "How to play"), h("span", { class: "pixel muted" }, "+")),
      h("ol", { class: "steps", style: "margin-top:10px" },
        h("li", {}, h("span", { class: "pixel" }, "01"), h("span", {}, "Pick your driver. Your hypercar gets their colors.")),
        h("li", {}, h("span", { class: "pixel" }, "02"), h("span", {}, "Lights out: a question with 16 answers. Tap every one you think is right, then lock in.")),
        h("li", {}, h("span", { class: "pixel" }, "03"), h("span", {}, "Every locked question is a nitro boost. Right picks score, wrong picks cost.")),
        h("li", {}, h("span", { class: "pixel" }, "04"), h("span", {}, "First across the line gets a speed bonus. The answers come out at the end: most points wins."))),
    ),
    h("button", { class: "card present-entry", onclick: () => renderPresentSetup() },
      tvIcon("tv--lg"),
      h("span", {}, h("span", { class: "eyebrow" }, "Presentation Mode"), h("span", { class: "present-entry__txt" }, "Put the race on a TV or beamer. Everyone picks on their phone, the big screen shows the cars.")),
      h("span", { class: "pixel muted" }, ">")),
    h("p", { class: "foot" }, h("a", { href: "https://sinalma.berlin", target: "_blank", rel: "noopener" }, "a sin alma game · sin in paradise")),
  ));
}

// ---- lobby -----------------------------------------------------------------------------

// Booster-pack motifs, bold-outline icons in the sinlash style (viewBox 0 0 64 64).
const MOTIFS = {
  berlinnight: `<line x1="32" y1="2" x2="32" y2="12" stroke="#121212" stroke-width="3"/><circle cx="32" cy="34" r="22" fill="#d9d9e6" stroke="#121212" stroke-width="3"/><g stroke="#121212" stroke-width="1.6" fill="none"><ellipse cx="32" cy="34" rx="22" ry="8"/><ellipse cx="32" cy="34" rx="22" ry="16"/><ellipse cx="32" cy="34" rx="8" ry="22"/><ellipse cx="32" cy="34" rx="16" ry="22"/></g><g fill="#00e0ff"><rect x="20" y="24" width="5" height="5"/><rect x="38" y="38" width="5" height="5"/></g><g fill="#fc048c"><rect x="34" y="20" width="5" height="5"/><rect x="22" y="40" width="5" height="5"/></g><path d="M52 10 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z" fill="#fff"/>`,
  berlintrivia: `<path d="M29 60 L31 36 L33 36 L35 60Z" fill="#d9d9e6" stroke="#121212" stroke-width="2.5" stroke-linejoin="round"/><circle cx="32" cy="24" r="11" fill="#d9d9e6" stroke="#121212" stroke-width="3"/><path d="M21.5 22 H42.5" stroke="#121212" stroke-width="2"/><g fill="#fc048c"><rect x="24" y="18" width="3" height="3"/><rect x="30" y="18" width="3" height="3"/><rect x="36" y="18" width="3" height="3"/></g><path d="M31 13 L31 6 M33 13 L33 6" stroke="#121212" stroke-width="2.5"/><line x1="32" y1="6" x2="32" y2="1" stroke="#fc048c" stroke-width="2.5" stroke-linecap="round"/><path d="M10 60 H54" stroke="#121212" stroke-width="3" stroke-linecap="round"/><path d="M50 8 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z" fill="#ffd84a"/>`,
  electronic: `<circle cx="30" cy="34" r="24" fill="#1d1d24" stroke="#121212" stroke-width="3"/><g fill="none" stroke="#3a3a48" stroke-width="1.4"><circle cx="30" cy="34" r="19"/><circle cx="30" cy="34" r="15"/></g><circle cx="30" cy="34" r="9" fill="#00e0ff" stroke="#121212" stroke-width="2.5"/><circle cx="30" cy="34" r="2" fill="#121212"/><path d="M14 22 C18 16 24 13 30 13" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.6"/><path d="M58 6 L52 8 L46 30 L42 32 L44 36 L49 34 L54 10Z" fill="#d9d9e6" stroke="#121212" stroke-width="2.5" stroke-linejoin="round"/><circle cx="57" cy="7" r="4" fill="#fc048c" stroke="#121212" stroke-width="2"/>`,
  popculture: `<path d="M12 26 L52 26 L46 60 L18 60Z" fill="#fff" stroke="#121212" stroke-width="3" stroke-linejoin="round"/><g fill="#fc048c"><path d="M17 26 L22 26 L24 60 L20 60Z"/><path d="M30 26 L35 26 L34 60 L30 60Z"/><path d="M43 26 L48 26 L44 60 L40 60Z"/></g><g fill="#fff3c4" stroke="#121212" stroke-width="2.5"><circle cx="18" cy="22" r="7"/><circle cx="28" cy="16" r="8"/><circle cx="40" cy="17" r="8"/><circle cx="48" cy="23" r="6"/><circle cx="33" cy="24" r="6"/></g><path d="M54 6 l2 -4 l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2z" fill="#ffd84a"/>`,
  partyanimals: `<path d="M8 12 H56 L32 38Z" fill="#00e0ff" stroke="#121212" stroke-width="3" stroke-linejoin="round"/><path d="M14 18 H50" stroke="#fff" stroke-width="2" opacity="0.6"/><path d="M32 38 V56 M20 58 H44" stroke="#121212" stroke-width="3.5" stroke-linecap="round"/><circle cx="44" cy="12" r="7" fill="#c6ff3d" stroke="#121212" stroke-width="2.5"/><path d="M40 8 L48 16" stroke="#121212" stroke-width="1.5"/><path d="M22 4 L30 22" stroke="#fc048c" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="24" r="4" fill="#fc048c" stroke="#121212" stroke-width="2"/>`,
  general: `<path d="M32 4 C44 4 52 13 52 24 C52 32 47 37 44 41 C42 44 42 46 42 49 H22 C22 46 22 44 20 41 C17 37 12 32 12 24 C12 13 20 4 32 4Z" fill="#ffd84a" stroke="#121212" stroke-width="3"/><path d="M26 49 V40 C26 34 22 30 22 26 C22 22 26 22 28 26 L32 32 L36 26 C38 22 42 22 42 26 C42 30 38 34 38 40 V49" fill="none" stroke="#121212" stroke-width="2"/><rect x="22" y="49" width="20" height="10" rx="3" fill="#d9d9e6" stroke="#121212" stroke-width="3"/><path d="M22 54 H42" stroke="#121212" stroke-width="2"/><path d="M20 14 C22 10 26 8 30 8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.8"/>`,
  custom: `<path d="M32 4 L40 24 L60 26 L44 40 L50 60 L32 48 L14 60 L20 40 L4 26 L24 24Z" fill="#ffd84a" stroke="#121212" stroke-width="3" stroke-linejoin="round"/>`,
};
// Keep the pack row's scroll position across re-renders.
function keepScroll(el) {
  requestAnimationFrame(() => { el.scrollLeft = ui.packScroll ?? 0; });
  el.addEventListener("scroll", () => { ui.packScroll = el.scrollLeft; }, { passive: true });
  return el;
}
function packCard(p, { on, host, count, onclick }) {
  return h("button", { class: `pack ${on ? "is-on" : ""}`, style: `--c1:${p.color}`, type: "button", "aria-pressed": String(on), "aria-label": `${p.name} booster pack`, onclick },
    h("span", { class: "pack__body" },
      h("img", { class: "pack__logo", src: LOGO(), alt: "" }),
      h("span", { class: "pack__art", html: `<svg viewBox="0 0 64 64" aria-hidden="true">${MOTIFS[p.key] ?? MOTIFS.custom}</svg>` }),
      h("span", { class: "pack__name" }, p.name),
      h("span", { class: "pack__count" }, count)),
    h("span", { class: "pack__shine", "aria-hidden": "true" }),
    on && host ? h("span", { class: "pack__check", "aria-hidden": "true" }, "✓") : null);
}

function setupCard() {
  const host = isHost();
  const st = state.setup;
  const all = state.packs.map((p) => p.key);
  const on = (k) => !st.packs || st.packs.includes(k);
  const togglePack = (k) => {
    const cur = st.packs ?? all;
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    if (!next.length) return toast("Keep at least one booster pack.");
    send({ t: "setup", packs: next.length >= all.length && all.every((x) => next.includes(x)) ? null : next });
  };
  const seg = (opts, cur, key) => h("div", { class: "seg", role: "radiogroup" }, opts.map(([v, label]) =>
    h("button", { class: `seg__b ${String(cur) === String(v) ? "is-on" : ""}`, role: "radio", "aria-checked": String(String(cur) === String(v)), disabled: !host, onclick: () => send({ t: "setup", [key]: v }) }, label)));
  return h("div", { class: "card" },
    h("div", { class: "row", style: "justify-content:space-between" }, h("span", { class: "eyebrow" }, "booster packs"), host ? null : h("span", { class: "label muted" }, "host picks")),
    keepScroll(h("div", { class: "packs" }, state.packs.map((p) =>
      packCard(p, { on: on(p.key), host, count: `${p.count ?? 0} questions`,
        onclick: () => { ui.infoPack = p.key; if (host) togglePack(p.key); else { screenKey = ""; render(); } } })))),
    (() => { const sp = ui.infoPack && state.packs.find((p) => p.key === ui.infoPack); return sp ? h("div", { class: "deckinfo", style: `--pc:${sp.color}` }, h("p", { class: "deckinfo__name" }, sp.name), h("p", { class: "muted" }, sp.blurb)) : null; })(),
    h("p", { class: "muted", style: "font-size:13px;margin:0" }, host ? "Tap packs to pick what you race on. All lit = every pack." : "The host picks the packs. Tap one to see what's inside."),
    h("div", { class: "setup-row" }, h("span", { class: "label" }, "Difficulty"), seg(LEVELS, st.level, "level")),
    h("div", { class: "setup-row" }, h("span", { class: "label" }, "Questions"), seg((st.counts ?? [5, 8, 10, 12]).map((n) => [n, String(n)]), st.count, "count")),
  );
}

function renderLobby() {
  const host = isHost();
  const players = state.players;
  const enough = players.filter((p) => p.connected).length >= 2;
  const shareUrl = joinUrl();
  const share = async () => {
    const data = { title: "SIN & SPEED", text: `Join my SIN & SPEED room ${state.code}. Think fast. Name first. Race ahead.`, url: shareUrl };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(shareUrl); toast("Invite link copied."); }
    } catch { /* cancelled */ }
  };
  const mine = me();
  const pick = ROSTER.find((a) => a.id === mine?.avatar) || ROSTER[0];
  return h("section", { class: "screen" },
    h("div", { class: "row", style: "justify-content:space-between" },
      h("span", { class: "eyebrow" }, state.gameNo ? "back in the pit lane" : "pit lane"),
      h("button", { class: "link", onclick: () => leave() }, "Leave"),
    ),
    h("div", { class: "code-box" },
      h("span", { class: "label" }, "Room code"),
      h("span", { class: "code-box__code" }, state.code),
      qrBox(shareUrl),
      h("button", { class: "btn btn--ghost btn--small", onclick: share }, "Invite friends"),
    ),
    presentChip(),
    h("div", { class: "card select" },
      h("span", { class: "eyebrow" }, "Choose your driver"),
      h("div", { class: "select__hero" },
        h("img", { class: "select__big", src: avSrc(pick.id), alt: pick.name }),
        h("div", {}, h("p", { class: "select__name" }, pick.name), h("p", { class: "muted" }, pick.tag), h("p", { class: "pixel select__you" }, `driver · ${mine?.name ?? ""}`))),
      mine ? h("div", { class: "select__car" }, carEl(mine, { cls: "rig--show" })) : null,
      h("div", { class: "select__grid" }, ROSTER.map((a) => {
        const others = players.filter((p) => p.avatar === a.id && p.id !== state.me);
        return h("button", { class: `select__opt ${a.id === pick.id ? "is-on" : ""}`, style: `--glow:${paintOf(a.id).body}`, "aria-label": a.name, "aria-pressed": String(a.id === pick.id), onclick: () => { Fx.fx("select"); send({ t: "avatar", id: a.id }); } },
          h("img", { src: avSrc(a.id), alt: "" }),
          others.length ? h("span", { class: "select__taken" }, others.map((o) => o.name[0].toUpperCase()).join("")) : null);
      })),
    ),
    h("div", { class: "card" },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("span", { class: "label" }, `Drivers · ${players.length}/12`),
        h("span", { class: "label" }, enough ? "ready" : "need 2+")),
      h("ul", { class: "players" }, players.map((p) =>
        h("li", { class: `player ${p.connected ? "" : "off"}` },
          avatar(p),
          h("span", { class: "player__name" }, p.name),
          h("span", { class: "player__car" }, carEl(p, { cls: "rig--mini" })),
          p.bot ? h("span", { class: "player__tag player__tag--bot" }, "bot") : p.id === state.hostId ? h("span", { class: "player__tag" }, "host") : p.id === state.me ? h("span", { class: "player__tag" }, "you") : null,
          host && p.id !== state.me ? h("button", { class: "player__x", "aria-label": `Remove ${p.name}`, onclick: () => send({ t: "kick", pid: p.id }) }, "×") : null,
        ))),
      host && players.length < 12 ? h("button", { class: "btn btn--ghost btn--small addbot", onclick: () => { Fx.fx("select"); send({ t: "bot_add" }); } }, "+ Add a bot driver") : null,
      host ? h("p", { class: "muted", style: "font-size:12px;margin:0" }, "Bots race at their own pace and sometimes fall for a wrong answer. Not enough friends? Fill the grid.") : null,
    ),
    setupCard(),
    h("div", { class: "card" },
      h("span", { class: "label" }, "The rules"),
      h("ol", { class: "steps" },
        h("li", {}, h("span", { class: "pixel" }, "01"), h("span", {}, "Lights out: everyone gets the same questions. Each one shows 16 answers, some right, some wrong.")),
        h("li", {}, h("span", { class: "pixel" }, "02"), h("span", {}, "Tap the ones you think are right and lock in. Every lock moves your car closer to the line.")),
        h("li", {}, h("span", { class: "pixel" }, "03"), h("span", {}, "Right pick +1, wrong pick −1 (never below 0). Nobody sees the answers until the reveal.")),
        h("li", {}, h("span", { class: "pixel" }, "04"), h("span", {}, "First three across the line get a speed bonus: +5, +3, +1. Once the first car is through, the rest have one last lap. Worst on each question drinks."))),
      h("p", { class: "muted", style: "font-size:13px" }, "Fast or careful, your call. Not drinking? Water counts."),
    ),
    h("div", { class: "sticky-cta" },
      host
        ? h("button", { class: "btn", disabled: !enough, onclick: () => send({ t: "start" }) }, enough ? "Start your engines" : "Waiting for drivers")
        : h("p", { class: "pixel center muted", style: "text-align:center" }, "Waiting for the host to start…"),
    ),
  );
}

// ---- the track ---------------------------------------------------------------------------
// One lane per driver. Cars sit at questions locked / questions of the way; every lock fires the nitro.
function racers() {
  return state.players.filter((p) => p.racing || p.connected);
}
function laneLabel(p) {
  const r = race();
  return p.place ? `${ordinal(p.place)} ✓` : `${p.at}/${r.n}`;
}
function trackEl({ tv = false } = {}) {
  const r = race();
  const ppl = racers();
  return h("div", { class: `track ${tv ? "track--tv" : ""}`, "data-dyn": "track", style: `--lanes:${ppl.length}` },
    h("div", { class: "track__road" }),
    h("div", { class: "track__finish", "aria-hidden": "true" }),
    ppl.map((p) => h("div", { class: `lane ${p.id === state.me ? "is-me" : ""} ${p.place ? "is-done" : ""}`, "data-lane": p.id },
      h("span", { class: "lane__name" }, p.name),
      h("span", { class: "lane__n" }, laneLabel(p)),
      h("span", { class: "lane__car", style: `--x:${Math.min(1, p.at / r.n)}` }, carEl(p)))));
}
// Update the cars in place, so the CSS transition drives them forward.
function updateTrack(prev) {
  const r = race();
  if (!r) return;
  const before = Object.fromEntries((prev?.players ?? []).map((p) => [p.id, p.at]));
  const samePlayers = $app.querySelectorAll("[data-lane]").length === racers().length;
  if (!samePlayers) { $app.querySelector('[data-dyn="track"]')?.replaceWith(trackEl({ tv: !!state.screen })); return; }
  for (const p of racers()) {
    const lane = $app.querySelector(`[data-lane="${p.id}"]`);
    if (!lane) continue;
    const car = lane.querySelector(".lane__car");
    car.style.setProperty("--x", Math.min(1, p.at / r.n));
    lane.querySelector(".lane__n").textContent = laneLabel(p);
    lane.classList.toggle("is-done", !!p.place);
    const was = before[p.id];
    if (was != null && prev?.gameNo === state.gameNo && p.at > was && p.id !== state.me) boost(car);
  }
}
function boost(car) {
  car.classList.remove("is-boost"); void car.offsetWidth; car.classList.add("is-boost");
  clearTimeout(car._t); car._t = setTimeout(() => car.classList.remove("is-boost"), 1100);
}

// Start lights: five reds come on one by one, then all go green.
function lightsEl() {
  return h("div", { class: "lights", "data-lights": "" }, [0, 1, 2, 3, 4].map(() => h("i")));
}
let lightMem = "";
function updateLights() {
  const el = document.querySelector("[data-lights]");
  if (!el || !state?.race) return;
  const r = state.race;
  const left = r.startsAt - now();
  const lit = state.phase !== "grid" ? 6 : Math.max(0, Math.min(5, Math.floor((6000 - left) / 1000)));
  const go = state.phase !== "grid" || left <= 0;
  el.classList.toggle("is-go", go);
  el.querySelectorAll("i").forEach((x, i) => x.classList.toggle("on", go || i < lit));
  const key = `${state.gameNo}:${go ? "go" : lit}`;
  if (key !== lightMem) {
    const was = lightMem; lightMem = key;
    if (!was.startsWith(state.gameNo + ":")) return;
    if (go) Fx.sfx("go"); else if (lit > 0) Fx.sfx("light");
    if (!state.screen) Fx.haptic(go ? "go" : "light");
  }
}

function packLine() {
  const st = state.setup;
  return st.packs ? st.packs.map(packOf).map((p) => p.name).join(" · ") : "all booster packs";
}
function gridHead({ tv = false } = {}) {
  const r = race();
  return h("div", { class: `rhead ${tv ? "rhead--tv" : ""}`, style: "--pc:#fc048c" },
    h("div", { class: "row rhead__meta" }, h("span", { class: "rhead__pack" }, packLine()), h("span", { class: "pixel muted" }, `${r.n} questions`)),
    h("h2", { class: "rhead__cat" }, "16 answers. Pick the right ones."),
    h("p", { class: "rhead__goal" }, "Lock in to move up. First across the line gets ", h("b", {}, `+${state.points?.speedFirst ?? 5} speed bonus`), "."));
}

function renderGrid() {
  const mine = me();
  return h("section", { class: "screen" }, hud("on the grid"),
    h("div", { class: "card grid-card" },
      lightsEl(),
      gridHead(),
      h("p", { class: "muted center", style: "font-size:13px" }, "Right pick +1, wrong pick −1. The answers stay secret until everyone's across the line.")),
    mine ? h("div", { class: "grid-car" }, carEl(mine, { cls: "rig--show is-idle" })) : null,
  );
}

// ---- racing ---------------------------------------------------------------------------------
// The driver's own run comes in "mine": { at, picks, done }. The selection for the open question lives here until it's locked.
const sel = { key: "", set: new Set(), sent: "" };
const qKey = () => `${state.gameNo}:${state.mine?.at ?? 0}`;
function selection() {
  if (sel.key !== qKey()) { sel.key = qKey(); sel.set = new Set(); }
  return sel.set;
}
function lockIn() {
  const m = state.mine;
  if (!m || m.done || state.phase !== "race") return;
  const key = qKey();
  if (sel.sent === key) return; // already on its way
  sel.sent = key;
  send({ t: "lock", q: m.at, picks: [...selection()] });
  Fx.fx("nitro");
  const car = $app.querySelector(`[data-lane="${state.me}"] .lane__car`);
  if (car) { boost(car); car.style.setProperty("--x", Math.min(1, (m.at + 1) / race().n)); }
  $app.querySelector(".qcard")?.classList.add("is-locked");
}
function tileGrid(q, { onTap = null, tv = false, reveal = false, picks = null } = {}) {
  const s = selection();
  return h("div", { class: `tiles ${tv ? "tiles--tv" : ""} ${reveal ? "tiles--reveal" : ""}` }, q.tiles.map((t, i) => {
    let cls = "tile";
    if (reveal) {
      cls += q.ok[i] ? " is-right" : " is-wrong";
      if (picks?.includes(i)) cls += q.ok[i] ? " is-hit" : " is-miss";
    } else if (s.has(i) && onTap) cls += " is-on";
    const long = Math.max(...t.split(/\s+/).map((w) => w.length));
    if (!tv) cls += long >= 13 ? " tile--xs" : long >= 10 ? " tile--s" : "";
    const pickers = reveal && tv ? state.players.filter((p) => q.picks?.[p.id]?.includes(i)) : [];
    return h(onTap ? "button" : "div", { class: cls, style: `--d:${(i % 4) * 0.04 + Math.floor(i / 4) * 0.05}s`, type: onTap ? "button" : null, lang: long >= 11 ? "de" : null, "aria-pressed": onTap ? String(s.has(i)) : null,
      onclick: onTap ? (e) => onTap(i, e.currentTarget) : null },
      h("span", { class: "tile__t" }, t),
      pickers.length ? h("span", { class: "tile__who" }, pickers.slice(0, 5).map((p) => h("img", { src: avSrc(p.avatar), alt: p.name })), pickers.length > 5 ? h("b", {}, `+${pickers.length - 5}`) : null) : null);
  }));
}
function lastLap() {
  const r = race();
  if (!r.lastLapAt || state.phase !== "race") return null;
  const first = byId(r.finishers[0]);
  return h("div", { class: "lastlap" }, h("span", { class: "eyebrow" }, "last lap"), h("b", {}, `${first?.id === state.me ? "You" : first?.name ?? "Someone"} crossed the line.`), h("span", {}, " Lock in what you can!"));
}
function doneCard() {
  const meP = me();
  const r = race();
  const bonus = r.bonus?.[state.me] ?? 0;
  const left = racers().filter((p) => !p.place).length;
  return h("div", { class: "card done" },
    h("span", { class: "eyebrow" }, "across the line"),
    h("p", { class: "done__place" }, meP?.place ? `${ordinal(meP.place)}!` : "Done!"),
    h("p", { class: "muted", style: "margin:0" }, bonus ? `+${bonus} speed bonus on top of your answers.` : "No speed bonus this time, your answers still count."),
    h("p", { class: "pixel muted", style: "margin:10px 0 0", "data-dyn": "waiting" }, left ? `waiting for ${left} more…` : "everyone's in"));
}
function questionCard() {
  const r = race();
  const m = state.mine;
  const q = r.qs[m.at];
  const pk = packOf(q.pack);
  const s = selection();
  const btn = h("button", { class: "btn lock" }, "");
  const label = () => { btn.textContent = s.size ? `Lock in · ${s.size} picked` : "Lock in · none right"; };
  label();
  btn.onclick = lockIn;
  return h("div", { class: "qcard", style: `--pc:${pk.color}` },
    h("div", { class: "row rhead__meta" }, h("span", { class: "rhead__pack" }, pk.name), h("span", { class: "pixel muted" }, `question ${m.at + 1}/${r.n} · ${DIFF[q.diff] ?? ""}`)),
    h("h2", { class: "qcard__q" }, q.text),
    tileGrid(q, { onTap: (i, el) => {
      if (s.has(i)) s.delete(i); else s.add(i);
      el.classList.toggle("is-on", s.has(i));
      el.setAttribute("aria-pressed", String(s.has(i)));
      Fx.fx("tap");
      label();
    } }),
    btn);
}
function renderRace() {
  const m = state.mine;
  return h("section", { class: "screen screen--race" }, hud(m && !m.done ? `question ${m.at + 1}/${race().n}` : "race"),
    trackEl(),
    h("div", { "data-dyn": "lap" }, lastLap()),
    !m ? h("div", { class: "card" }, h("p", { class: "muted", style: "margin:0" }, "You're watching this one. Next race you're in.")) : m.done ? doneCard() : questionCard());
}
function updateRace(prev) {
  updateTrack(prev);
  const l = $app.querySelector('[data-dyn="lap"]');
  if (l) l.replaceChildren(...[state.screen ? pLap() : lastLap()].filter(Boolean));
  const w = $app.querySelector('[data-dyn="waiting"]');
  if (w) { const left = racers().filter((p) => !p.place).length; w.textContent = left ? `waiting for ${left} more…` : "everyone's in"; }
  const lb = $app.querySelector('[data-dyn="lb"]');
  if (lb) lb.replaceWith(raceBoard());
}

function frame() {
  if (!state) return;
  updateLights();
}

// ---- reveal ------------------------------------------------------------------------------
// One question at a time: right answers light up, everyone's score for it, the worst drinks.
function revealQ() { const r = race(); return r.qs[r.reveal]; }
function qScores(q, { tv = false } = {}) {
  const ids = Object.keys(q.scores ?? {}).filter((id) => byId(id));
  const sorted = ids.sort((a, b) => q.scores[b] - q.scores[a]);
  return h("ol", { class: `podlist qscores ${tv ? "podlist--tv" : ""}` }, sorted.map((id, i) => {
    const p = byId(id);
    const picks = q.picks?.[id] ?? [];
    const hit = picks.filter((t) => q.ok[t]).length;
    const miss = picks.length - hit;
    const drinks = q.drink?.includes(id);
    return h("li", { class: `pos ${id === state.me ? "is-me" : ""}`, style: `--d:${0.6 + i * 0.08}s` },
      h("img", { class: "avatar avatar--img", src: avSrc(p.avatar), alt: "" }),
      h("span", { class: "pos__name" }, p.name),
      h("span", { class: "pos__terms muted" }, q.picks?.[id] == null ? "didn't get here" : `${hit} ✓ · ${miss} ✗`),
      h("span", { class: "pos__pts" }, `+${q.scores[id]}`, drinks ? h("span", { class: "pos__sips" }, ` ${state.sips?.worst ?? 1}🍸`) : null));
  }));
}
function standings({ tv = false, title = "standings" } = {}) {
  const r = race();
  const sorted = [...state.players].filter((p) => p.racing || p.points || p.sins).sort((a, b) => b.points - a.points || b.right - a.right);
  const top = Math.max(1, ...sorted.map((p) => p.points));
  return h("div", { class: `card meter ${tv ? "pmeter" : ""}` },
    h("div", { class: "row", style: "justify-content:space-between" }, h("span", { class: tv ? "pres__h" : "label" }, title), h("span", { class: "label muted" }, "pts · 🍸")),
    h("ol", { class: "meter__list" }, sorted.map((x) => h("li", { class: x.id === state.me ? "me" : "" },
      h("img", { class: "avatar avatar--img", src: avSrc(x.avatar), alt: "" }), h("span", { class: "meter__name" }, x.name),
      h("span", { class: "meter__bar", style: `--pc:${paintOf(x.avatar).body}` }, h("span", { style: `width:${Math.round((x.points / top) * 100)}%` })),
      h("span", { class: "meter__n" }, `${x.points}${state.phase === "final" && r?.bonus?.[x.id] ? ` (+${r.bonus[x.id]} bonus)` : ""} · ${x.sins}🍸`)))));
}
function renderReveal() {
  const r = race();
  const q = revealQ();
  const pk = packOf(q.pack);
  const mine = q.picks?.[state.me];
  const myScore = q.scores?.[state.me];
  const drinks = q.drink?.includes(state.me);
  const hit = (mine ?? []).filter((t) => q.ok[t]).length;
  return h("section", { class: "screen" }, hud(`reveal ${r.reveal + 1}/${r.n}`),
    h("div", { class: "qcard qcard--reveal", style: `--pc:${pk.color}` },
      h("div", { class: "row rhead__meta" }, h("span", { class: "rhead__pack" }, pk.name), h("span", { class: "pixel muted" }, `question ${r.reveal + 1}/${r.n}`)),
      h("h2", { class: "qcard__q" }, q.text),
      tileGrid(q, { reveal: true, picks: mine ?? [] }),
      h("p", { class: "legend muted" }, h("i", { class: "lg lg--right" }), "right ", h("i", { class: "lg lg--hit" }), "your hit ", h("i", { class: "lg lg--miss" }), "your miss")),
    myScore != null ? h("div", { class: `card verdict ${drinks ? "verdict--bad" : myScore ? "verdict--good" : ""}` },
      h("b", {}, mine == null ? "You didn't get to this one. +0." : `${hit} right, ${mine.length - hit} wrong: +${myScore}.`), drinks ? ` Worst on this one: drink ${sipLabel(state.sips?.worst ?? 1)}.` : "") : null,
    h("div", { class: "card" }, h("span", { class: "label" }, "this question"), qScores(q)),
    standings(),
  );
}

// ---- final -------------------------------------------------------------------------------
function awards() {
  const r = race();
  const ps = state.players.filter((p) => p.points || p.right || p.sins);
  const best = (f) => { const m = Math.max(0, ...ps.map(f)); return m > 0 ? { who: ps.filter((p) => f(p) === m), n: m } : null; };
  const first = r?.finishers?.[0] && byId(r.finishers[0]);
  return {
    champ: best((p) => p.points * 1000 + p.right),
    speed: first ? { who: [first], n: r.bonus?.[first.id] ?? 0 } : null,
    sharp: best((p) => p.right),
    sinner: best((p) => p.sins),
  };
}
function awardCard(a, title, line) {
  if (!a) return null;
  return h("div", { class: "card saint" },
    h("div", { class: "row" }, h("span", { class: "podium__avatars" }, a.who.map((w) => h("span", { class: "av-wrap" }, avatar(w)))),
      h("div", {}, h("span", { class: "eyebrow" }, title), h("p", { style: "margin:4px 0 0;font-weight:700" }, a.who.map((w) => w.name).join(" & ")), h("p", { class: "muted", style: "margin:2px 0 0;font-size:13px" }, line(a.n)))));
}
function champBlock({ tv = false } = {}) {
  const a = awards();
  const c = a.champ?.who ?? [];
  const r = race();
  const b = c[0] ? r?.bonus?.[c[0].id] ?? 0 : 0;
  return h("div", { class: `podium ${tv ? "pres__main" : ""}` },
    h("span", { class: "podium__crown" }, c.length > 1 ? "shared victory" : c.length ? "winner of the race" : "game over"),
    c.length ? h("div", { class: "podium__avatars" }, c.map((w) => h("span", { class: `av-wrap ${tv ? "pres__hero" : ""}` }, tv ? h("img", { src: avSrc(w.avatar), alt: "" }) : avatar(w, "xl"), crownIcon("crown--xl")))) : null,
    c.length ? h("div", { class: "podium__car" }, carEl(c[0], { cls: "rig--show is-idle" })) : null,
    c.length ? h("h2", { class: `podium__name ${tv ? "pres__title" : ""}` }, c.map((w) => w.name).join(" & ")) : null,
    h("p", { class: "pixel muted" }, c.length ? `${c[0].points} points${b ? ` · incl. +${b} speed bonus` : ""} · sin in paradise` : "sin in paradise"));
}
function renderFinal() {
  const a = awards();
  if (ui.confettiGame !== state.gameNo) { ui.confettiGame = state.gameNo; setTimeout(confetti, 200); }
  return h("section", { class: "screen" },
    champBlock(),
    awardCard(a.speed, "speed demon", (n) => `First across the line${n ? `, +${n} bonus` : ""}.`),
    awardCard(a.sharp, "sharpshooter", (n) => `${n} right pick${n === 1 ? "" : "s"}.`),
    awardCard(a.sinner, "thirstiest", (n) => `${sipLabel(n)} this game.`),
    standings({ title: "final standings" }),
    h("div", { class: "sticky-cta", style: "display:grid;gap:10px" },
      isHost() ? h("button", { class: "btn", onclick: () => send({ t: "again" }) }, "Back to the pit lane") : h("p", { class: "pixel muted", style: "text-align:center" }, "The host can start a rematch"),
      h("button", { class: "btn btn--ghost", onclick: () => leave() }, "Leave room"),
    ),
  );
}

// ---- Presentation Mode screens -------------------------------------------------------------------
const pAv = (p) => h("img", { src: avSrc(p.avatar), alt: "" });
function pBar() {
  const r = state.race;
  const label = state.phase === "race" || state.phase === "grid" ? `${r.n} questions` : state.phase === "reveal" ? `reveal ${r.reveal + 1}/${r.n}` : "";
  return h("header", { class: "pres__bar" },
    h("img", { class: "pres__logo", src: LOGO(), alt: "SIN & SPEED" }),
    label ? h("span", { class: "pres__round" }, label) : h("span"),
    h("span", { class: "grow" }),
    state.phaseEndsAt && state.phase !== "lobby" && state.phase !== "final" ? h("span", { class: "pres__secs secs", "data-secs": "" }, "") : null,
    state.phase !== "lobby" ? h("span", { class: "pres__code" }, h("span", { class: "muted" }, shortUrl(SHARE_BASE) + " · "), h("b", {}, state.code)) : null,
    h("button", { class: "pres__fs", onclick: toggleFullscreen, title: "Fullscreen (F)", "aria-label": "Fullscreen" }, "⛶"),
  );
}
function pFrame(phase, ...stage) {
  return h("section", { class: `pres pres--${phase}` },
    pBar(),
    h("main", { class: "pres__stage" }, ...stage),
    state.phaseEndsAt && phase !== "lobby" ? h("div", { class: "timer pres__timer" }, h("div", { class: "timer__bar", "data-timer-bar": "" })) : null,
  );
}
function pLobby() {
  const players = state.players.filter((p) => p.connected);
  const host = byId(state.hostId);
  const qr = h("div", { class: "pres__qr" }); qr.innerHTML = qrSvg(joinUrl());
  const st = state.setup;
  return pFrame("lobby",
    h("div", { class: "pres__join" },
      h("span", { class: "eyebrow" }, "scan to join"),
      qr,
      h("span", { class: "pres__or muted" }, "or go to ", h("b", {}, shortUrl(SHARE_BASE)), " and enter"),
      h("span", { class: "pres__bigcode" }, state.code),
    ),
    h("div", { class: "pres__side" },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("span", { class: "pres__h" }, state.gameNo ? "back in the pit lane" : "the grid"),
        h("span", { class: "pres__count" }, `${players.length}/12`)),
      players.length
        ? h("div", { class: "pgrid" }, players.map((p) => h("div", { class: "pgrid__slot" }, carEl(p, { cls: "is-idle" }), h("span", {}, p.id === state.hostId ? "★ " : "", p.name))))
        : h("p", { class: "pres__empty muted" }, "Nobody here yet. Grab your phone and scan the code."),
      h("div", { class: "pres__info" },
        h("p", {}, players.length < 2 ? "Need 1 more to start (2 to 12 drivers)." : host ? `${host.name} starts the race on their phone.` : "Ready when you are."),
        h("p", { class: "muted" }, `${st.count} questions · ${LEVELS.find(([k]) => k === st.level)?.[1] ?? "Mixed"} · ${packLine()}`),
      ),
    ),
  );
}
function pGrid() {
  return pFrame("grid",
    h("div", { class: "pres__center pgridstart" },
      lightsEl(),
      gridHead({ tv: true }),
      h("div", { class: "pgrid pgrid--start" }, racers().map((p) => h("div", { class: "pgrid__slot" }, carEl(p, { cls: "is-idle" }), h("span", {}, p.name))))));
}
function pLap() {
  const r = race();
  if (!r.lastLapAt || state.phase !== "race") return null;
  return h("div", { class: "pcheck" }, h("span", { class: "eyebrow" }, "last lap"), h("b", {}, `${nameOf(r.finishers[0])} crossed the line`), h("span", { class: "muted" }, "Everyone else: lock in what you can"));
}
// Live order on the big screen: who's furthest, finishers first.
function raceBoard() {
  const r = race();
  const ppl = racers().sort((a, b) => (a.place ?? 99) - (b.place ?? 99) || b.at - a.at);
  return h("ol", { class: "lb", "data-dyn": "lb" }, ppl.map((p, i) => h("li", { class: p.place ? "is-done" : "" },
    h("span", { class: "pixel lb__n" }, ordinal(i + 1)),
    h("img", { class: "avatar avatar--img", src: avSrc(p.avatar), alt: "" }),
    h("span", { class: "lb__name" }, p.name),
    h("span", { class: "lb__at" }, p.place ? (r.bonus?.[p.id] ? `+${r.bonus[p.id]}⚡` : "✓") : `${p.at}/${r.n}`))));
}
function pRace() {
  return pFrame("race",
    h("div", { class: "prace" },
      h("div", { class: "prace__main" }, gridHead({ tv: true }), trackEl({ tv: true }), h("div", { "data-dyn": "lap" }, pLap())),
      h("div", { class: "prace__side" }, h("span", { class: "pres__h" }, "live order"), raceBoard())));
}
function pReveal() {
  const r = race();
  const q = revealQ();
  const pk = packOf(q.pack);
  return pFrame("reveal",
    h("div", { class: "pres__cols" },
      h("div", { class: "pres__main qcard qcard--tv", style: `--pc:${pk.color}` },
        h("div", { class: "row rhead__meta" }, h("span", { class: "rhead__pack" }, pk.name), h("span", { class: "pixel muted" }, `question ${r.reveal + 1}/${r.n}`)),
        h("h2", { class: "qcard__q" }, q.text),
        tileGrid(q, { reveal: true, tv: true })),
      h("div", { class: "pres__aside" }, h("div", { class: "card" }, h("span", { class: "pres__h" }, "this question"), qScores(q, { tv: true })), standings({ tv: true }))));
}
function pFinal() {
  const reel = stageReel();
  if (reel) return reel;
  const a = awards();
  if (ui.confettiGame !== state.gameNo) { ui.confettiGame = state.gameNo; setTimeout(confetti, 200); }
  const mini = (x, title, line) => x ? h("div", { class: "card saint pres__saint kmini" }, h("div", { class: "row" },
    h("span", { class: "podium__avatars" }, x.who.map((w) => h("span", { class: "av-wrap" }, pAv(w)))),
    h("div", {}, h("span", { class: "eyebrow" }, title), h("p", { class: "law__text" }, x.who.map((w) => w.name).join(" & ")), h("p", { class: "muted" }, line(x.n))))) : null;
  return pFrame("final",
    h("div", { class: "pres__cols" },
      h("div", { class: "pres__main" }, champBlock({ tv: true }),
        h("div", { class: "row", style: "gap:18px;justify-content:center;flex-wrap:wrap" },
          mini(a.speed, "speed demon", (n) => n ? `first across · +${n}` : "first across"),
          mini(a.sharp, "sharpshooter", (n) => `${n} right picks`),
          mini(a.sinner, "thirstiest", (n) => sipLabel(n)))),
      h("div", { class: "pres__aside" }, standings({ tv: true, title: "final standings" }), h("p", { class: "muted" }, "The host can start a rematch from their phone."))));
}
function presentKey(s) {
  const ppl = JSON.stringify(s.players.map((x) => [x.id, x.connected, x.name, x.avatar, x.points]));
  if (s.phase === "race") return `P:race:${s.gameNo}:${s.players.filter((p) => p.racing || p.connected).length}`;
  return `P:${s.phase}:${s.gameNo}:${s.race?.reveal ?? ""}:${ppl + JSON.stringify(s.setup)}:${s.hostId}`;
}
function renderPresent(prev) {
  const key = presentKey(state);
  if (key === screenKey) { if (state.phase === "race") updateRace(prev); return; }
  const samePhase = screenKey.split(":").slice(0, 4).join(":") === key.split(":").slice(0, 4).join(":");
  screenKey = key;
  document.body.classList.remove("is-home");
  document.body.classList.add("is-present");
  document.body.classList.toggle("is-present-lobby", state.phase === "lobby");
  tick.total = state.phaseEndsAt ? Math.max(1, state.phaseEndsAt - now()) : 1;
  const view = { lobby: pLobby, grid: pGrid, race: pRace, reveal: pReveal, final: pFinal }[state.phase];
  const el = view();
  if (samePhase) el.classList.add("no-anim");
  if (!samePhase) stageCut(el);
  $app.replaceChildren(el);
  el.start?.();
}

// ---- sound + haptics ---------------------------------------------------------------------
// The big screen carries Sin Radio and the public moments. Phones buzz for their own moments.
const fxMem = { tick: "", hurry: "" };
function fxOnState(prev, s) {
  Fx.radio(true);
  const ph = s.phase, was = prev?.phase;
  const sameGame = prev?.gameNo === s.gameNo;
  const revealStep = ph === "reveal" && (was !== "reveal" || prev?.race?.reveal !== s.race?.reveal);
  if (s.screen) {
    const on = (l) => (l || []).filter((p) => p.connected).length;
    if (prev && ph === "lobby" && was === "lobby") {
      if (on(s.players) > on(prev.players)) Fx.sfx("join");
      else if (on(s.players) < on(prev.players)) Fx.sfx("leave");
    }
    if (ph === "grid" && was !== "grid") Fx.sfx("whoosh");
    if (ph === "race" && was === "race" && sameGame) {
      const sum = (l) => l.reduce((n, p) => n + p.at, 0);
      if (sum(s.players) > sum(prev.players)) Fx.sfx("nitro");
      if (s.race.finishers.length > prev.race.finishers.length) Fx.sfx(prev.race.finishers.length ? "crown" : "riser");
    }
    if (revealStep) { Fx.sfx("impact"); if (s.race.qs[s.race.reveal]?.drink?.length) setTimeout(() => Fx.sfx("wrong"), 900); }
    if (ph === "final" && was !== "final") { Fx.drop(); Fx.sfx("win", 0.9); }
    return;
  }
  const meP = s.players.find((p) => p.id === s.me);
  if (!meP) return;
  const r = s.race;
  if (ph === "race" && was === "race" && sameGame && r.lastLapAt && !prev.race.lastLapAt && !s.mine?.done) { Fx.haptic("hurry"); }
  if (ph === "race" && was === "race" && sameGame && s.mine?.done && !prev.mine?.done) setTimeout(() => Fx.fx(meP.place === 1 ? "win" : "reveal"), 200);
  if (revealStep) {
    const q = r.qs[r.reveal];
    setTimeout(() => Fx.fx(q.drink?.includes(s.me) ? "shot" : q.scores?.[s.me] ? "reveal" : "wrong"), 500);
  }
  if (ph === "final" && was !== "final") setTimeout(() => Fx.fx("reveal"), 400);
}
// Countdown: the big screen ticks through the last 5 seconds of a race; a phone buzzes once at 10.
function fxTick(n) {
  if (!state || !state.phaseEndsAt || state.phase !== "race") return;
  const key = `${state.gameNo}`;
  if (state.screen) {
    if (n >= 1 && n <= 5 && fxMem.tick !== key + n) { fxMem.tick = key + n; Fx.sfx(n === 1 ? "tickLast" : "tick"); }
    return;
  }
  if (n === 10 && fxMem.hurry !== key && !state.mine?.done) { fxMem.hurry = key; Fx.haptic("hurry"); }
}

// ---- render dispatch -----------------------------------------------------------------
function keyFor(s) {
  const base = `${s.phase}:${s.gameNo}:${s.phase === "reveal" ? s.race.reveal : ""}`;
  if (s.phase === "lobby") return base + ":" + JSON.stringify(s.players.map((x) => [x.id, x.connected, x.name, x.avatar])) + JSON.stringify(s.setup) + JSON.stringify(s.packs?.length) + s.hostId + ":" + (s.screens || 0);
  // Racing: the screen is rebuilt per question; the other cars move in place.
  if (s.phase === "race") return base + ":" + (s.mine ? `${s.mine.at}:${s.mine.done}` : "watch") + ":" + s.hostId + ":" + racers().length;
  return base + ":" + s.hostId + ":" + JSON.stringify(s.players.map((x) => [x.id, x.connected, x.points, x.sins]));
}
// Background: the neon alley for home, lobby and the final; blurred and darker while racing.
function setBg(phase) {
  document.body.dataset.bg = !phase || phase === "lobby" || phase === "final" ? "home" : "race";
}
function render(prev) {
  if (!state) return;
  setBg(state.phase);
  if (state.screen) return renderPresent(prev);
  const key = keyFor(state);
  if (key !== screenKey) {
    const prevPhase = screenKey.split(":").slice(0, 3).join(":");
    const newPhase = key.split(":").slice(0, 3).join(":");
    const prevQ = screenKey.split(":").slice(0, 4).join(":");
    screenKey = key;
    document.body.classList.remove("is-home");
    tick.total = state.phaseEndsAt ? Math.max(1, state.phaseEndsAt - now()) : 1;
    const view = { lobby: renderLobby, grid: renderGrid, race: renderRace, reveal: renderReveal, final: renderFinal }[state.phase];
    const el = view();
    if (prevPhase === newPhase && prevQ === key.split(":").slice(0, 4).join(":")) el.classList.add("no-anim");
    // A TV is watching: phones get a reaction strip that throws emojis onto the big screen.
    if (state.screens && state.phase !== "lobby") el.append(Stage.reactBar((e) => send({ t: "react", e })));
    $app.replaceChildren(el);
    if (prevPhase !== newPhase || state.phase === "race") window.scrollTo({ top: 0 });
    if (state.phase === "race") updateRace(prev);
  } else if (state.phase === "race") {
    updateRace(prev);
  }
  const chip = $app.querySelector(".score-chip");
  if (chip) chip.textContent = `${me()?.points ?? 0} pts`;
}

// ---- boot -----------------------------------------------------------------------------
const bootCode = (params.get("room") || "").toUpperCase();
const presentCode = (params.get("present") || "").toUpperCase().replace(/[^A-Z]/g, "");
const saved = bootCode && loadSession(bootCode);
Fx.mount();
Stage.mount({ level: Fx.level });
Fx.autoTap();
if (presentCode.length === 4) startPresent(presentCode);
else if (params.has("present")) renderPresentSetup();
else if (saved?.pid) { session = saved; connect(); } else renderHome();
setInterval(() => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "ping" })); }, 25000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && session && wantSocket && (!ws || ws.readyState >= 2)) { retry = 0; connect(); }
});

// ---- TV stage (camera, lights, live reactions, moments of the night; see stage.js) ------
// stageMove(), stageOnState() and STAGE_GAME are this game's part; the rest is the same in every game.
const stagePlayer = (id) => state.players.find((p) => p.id === id);
const stageWho = (ids, s = state) => ids.map((id) => s.players.find((p) => p.id === id)).filter(Boolean).map((p) => ({ name: p.name, avatar: p.avatar }));
function stageCut(el) {
  const [move, flash, mood] = stageMove();
  Stage.mood(mood);
  if (move && !el.classList.contains("stg-reel")) Stage.cut(el, move, { flash });
}
function stageNight() {
  const key = `${STAGE_GAME}:${state.code}:${state.gameNo}`;
  if (ui.night?.key !== key) ui.night = Stage.night(key);
  return ui.night;
}
function stageOnReact(msg) {
  if (!state?.screen) return;
  Stage.react(stagePlayer(msg.pid), msg.e, avSrc);
  if (state.phase !== "lobby") stageNight().react(msg.e);
  const now = Date.now();
  if (now - (stageOnReact.at || 0) > 220) { stageOnReact.at = now; Fx.sfx("tap"); }
}
// Final on the TV: first the replay of the night's best moments, then the podium.
function stageReel() {
  const key = `${state.code}:${state.gameNo}`;
  if (ui.reelDone === key) return null;
  if (ui.reel?.key === key) return ui.reel;
  const night = stageNight();
  const best = night.reel(3).filter((m) => m.kind !== "pending");
  if (!best.length) { ui.reelDone = key; return null; }
  ui.reel = Stage.reel(best, { avatarSrc: avSrc, brand: STAGE_BRAND, onDone: () => { ui.reelDone = key; ui.reel = null; screenKey = ""; render(); } });
  ui.reel.key = key;
  return ui.reel;
}
const STAGE_GAME = "sin-speed";
const STAGE_BRAND = "sin & speed · tonight";
function stageMove() {
  const ph = state.phase;
  const first = ph === "reveal" && (state.race?.reveal ?? 0) <= 0;
  const move = { grid: "dolly", race: "whip", reveal: first ? "crash" : "pan", final: "crane" }[ph];
  const mood = ph === "lobby" ? "off" : ph === "reveal" ? "spot" : ph === "final" ? "party" : "sweep";
  return [move, first ? "pink" : null, mood];
}
// The race itself is a moment (who took the flag, how close it was), and so is every question on the reveal.
function stageOnState(prev, s) {
  const r = s.race;
  if (!r) return;
  const night = stageNight();
  if (s.phase === "race" && prev?.phase !== "race") night.moment("race", { kind: "pending", eyebrow: "the race", title: "", text: "" });
  if ((s.phase === "race" || s.phase === "reveal") && r.finishers?.length && JSON.stringify(r.finishers) !== JSON.stringify(prev?.race?.finishers)) {
    const [w, second] = r.finishers;
    night.moment("race", { kind: "finish", eyebrow: second ? "the race · photo finish" : "the race", title: `${nameOf(w)} takes the flag`, text: second ? `${nameOf(second)} right behind.` : "First across the line.", people: stageWho(r.finishers.slice(0, 3), s), drama: 2 + (second ? 1 : 0) });
  }
  if (s.phase !== "reveal" || r.reveal < 0 || (prev?.phase === "reveal" && prev?.race?.reveal === r.reveal)) return;
  const q = r.qs?.[r.reveal];
  if (!q) return;
  const ids = Object.keys(q.scores ?? {});
  const okN = Object.values(q.ok || {}).filter(Boolean).length;
  const perfect = ids.filter((id) => { const p = q.picks?.[id] ?? []; return okN && p.length === okN && p.every((t) => q.ok[t]); });
  const best = [...ids].sort((a, b) => q.scores[b] - q.scores[a])[0];
  const eyebrow = `question ${r.reveal + 1} · ${packOf(q.pack).name}`;
  if (perfect.length) return night.moment(`q${r.reveal}`, { kind: "perfect", eyebrow: `${eyebrow} · perfect pick`, title: perfect.length > 1 ? `${perfect.map(nameOf).join(" & ")}: flawless` : `${nameOf(perfect[0])}: flawless`, text: q.text, people: stageWho(perfect, s), drama: 3 });
  if (!best || !q.scores[best]) return night.moment(`q${r.reveal}`, { kind: "nobody", eyebrow, title: "nobody scored", text: q.text, drama: 2 });
  night.moment(`q${r.reveal}`, { kind: "question", eyebrow, title: `${nameOf(best)} +${q.scores[best]}`, text: q.text, people: stageWho([best], s), drama: 0 });
}
