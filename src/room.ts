// Game room: one Durable Object per room code.
// It is the single source of truth for a game: players, the championship, the current race and every term.
//
// Flow: lobby -> grid (category shown, start lights) -> race (everyone types terms, first to the target wins)
// -> check (photo finish: the room can still throw out the winner's terms) -> result -> grid ... -> final.
//
// Terms: a term counts once per race. Whoever names it first owns it, a repeat is refused for everyone
// (matching ignores case, accents, punctuation, "the" and small typos). There is no answer list: the room is
// the referee. Every new term can be flagged by the others for a few seconds; a majority of the other drivers
// throws it out, the car rolls back and the term is free again.
import { DurableObject } from "cloudflare:workers";
import type { GameContent } from "./content";
import type { Settings } from "./seed";
import type { Env } from "./worker";
import { AVATARS, AVATAR_IDS } from "./avatars";
import { BUILD } from "./build";

type Phase = "lobby" | "grid" | "race" | "check" | "result" | "final";
type Level = "easy" | "mixed" | "hard";

interface Player {
  id: string;
  name: string;
  token: string;
  connected: boolean;
  joinedAt: number;
  color: number;
  avatar: string;
  points: number; // championship points
  wins: number;
  podiums: number;
  terms: number; // valid terms this game
  flagged: number; // own terms the room threw out
  sins: number; // sips this game
}

interface Entry {
  id: number;
  pid: string;
  text: string;
  norm: string;
  at: number;
  flags: string[];
  out: boolean;
}

interface Race {
  no: number;
  text: string; // the category
  pack: string; // pack key or "custom"
  diff: number;
  target: number;
  startsAt: number; // green light
  entries: Entry[];
  nextId: number;
  checkPid: string | null; // who crossed the line, during the photo finish
  resumeMs: number; // race time left when the photo finish started
  order: string[]; // final order
  pts: Record<string, number>;
  sips: Record<string, number>;
  why: Record<string, string>;
}

interface CustomCat { text: string; diff: number }

interface RoomState {
  build?: string;
  code: string;
  createdAt: number;
  lastActivity: number;
  phase: Phase;
  phaseEndsAt: number | null;
  hostId: string | null;
  players: Record<string, Player>;
  settings: Settings | null;
  content: GameContent | null;
  gameNo: number;
  // lobby choices (host)
  packs: string[] | null; // null = all packs
  level: Level;
  races: number;
  custom: CustomCat[];
  packList?: { key: string; name: string; blurb: string; color: string; count: number }[]; // for the lobby, before a game loaded content
  // the game
  raceNo: number;
  totalRaces: number;
  seen: string[]; // categories already raced in this room (kept across rematches, so they stay fresh)
  race: Race | null;
  history: { no: number; text: string; order: string[] }[];
}

const IDLE_TTL_MS = 3 * 60 * 60 * 1000;
const PLAYER_COLORS = 8;
const MAX_ENTRIES = 400;

function clean(v: unknown, max: number): string {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
export function rid(n = 8): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => abc[x % abc.length]).join("");
}
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// "The Berghain!" / "berghain" / "Berghäin" -> "berghain". Plural "s" and leading articles don't make a new term.
export function normTerm(t: string): string {
  let s = t.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/^(the|der|die|das|le|la|el|a|an) /, "");
  s = s.replace(/ /g, "");
  if (s.length > 4 && s.endsWith("s")) s = s.slice(0, -1);
  return s;
}
// Edit distance with swapped neighbours counting as one typo ("Berghian" -> "Berghain"). Stops early past max.
function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}
// Same term, allowing a typo or two in longer words ("Berghian" = "Berghain").
export function sameTerm(a: string, b: string): boolean {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  const max = n >= 9 ? 2 : n >= 5 ? 1 : 0;
  return max > 0 && lev(a, b, max) <= max;
}

export class Room extends DurableObject<Env> {
  state: RoomState | null = null;
  lastTerm = new Map<string, number>(); // flood guard, in memory only

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>("state")) ?? null;
      const s = this.state;
      if (s && s.build !== BUILD) {
        // Room from an older version: keep the code and the players, drop any game in progress.
        s.build = BUILD;
        s.packs = s.packs ?? null; s.level = s.level ?? "mixed"; s.races = s.races ?? 0; s.custom = s.custom ?? []; s.seen = s.seen ?? [];
        this.resetGame(s);
        const ids = AVATARS.map((a) => a.id);
        for (const p of Object.values(s.players ?? {})) {
          if (!p.avatar || !AVATAR_IDS.has(p.avatar)) p.avatar = shuffle(ids)[0];
          this.resetPlayer(p);
        }
        await ctx.storage.put("state", s);
      }
    });
  }

  resetPlayer(p: Player) { p.points = 0; p.wins = 0; p.podiums = 0; p.terms = 0; p.flagged = 0; p.sins = 0; }

  resetGame(s: RoomState) {
    s.phase = "lobby"; s.phaseEndsAt = null; s.settings = null; s.content = null;
    s.raceNo = 0; s.totalRaces = 0; s.race = null; s.history = [];
  }

  async save() {
    if (!this.state) return;
    await this.ctx.storage.put("state", this.state);
    await this.schedule();
  }

  async schedule() {
    if (!this.state) return;
    const idleAt = this.state.lastActivity + IDLE_TTL_MS;
    const at = this.state.phaseEndsAt ? Math.min(this.state.phaseEndsAt, idleAt) : idleAt;
    await this.ctx.storage.setAlarm(at);
  }

  // ---- RPC from the worker ---------------------------------------------------
  async create(code: string): Promise<boolean> {
    if (this.state && Date.now() - this.state.lastActivity < IDLE_TTL_MS) return false;
    const now = Date.now();
    const s = { build: BUILD, code, createdAt: now, lastActivity: now, hostId: null, players: {}, gameNo: 0, packs: null, level: "mixed", races: 0, custom: [], seen: [] } as unknown as RoomState;
    this.resetGame(s);
    this.state = s;
    await this.save();
    return true;
  }

  async exists(): Promise<boolean> {
    return !!this.state && Date.now() - this.state.lastActivity < IDLE_TTL_MS;
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected websocket", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid: null });
    if (!(await this.exists())) {
      server.send(JSON.stringify({ t: "error", code: "no_room", message: "This room doesn't exist (anymore)." }));
      server.close(4404, "no room");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- WebSocket handlers (hibernation API) ---------------------------------
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    try { await this.handleMessage(ws, raw); }
    catch (e: any) { console.error("room message failed", this.state?.code, e?.stack || e); try { this.sendError(ws, "server", "Something glitched. Try again."); } catch {} }
  }

  async handleMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.state) return;
    let msg: any;
    try { msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); } catch { return; }
    const att = (ws.deserializeAttachment() ?? {}) as { pid: string | null };
    const s = this.state;

    if (msg.t === "ping") { ws.send(JSON.stringify({ t: "pong", serverNow: Date.now() })); return; }
    s.lastActivity = Date.now();
    if (msg.t === "join") return this.onJoin(ws, msg);
    if (msg.t === "present") return this.onPresent(ws);

    const pid = att.pid;
    if (!pid || !s.players[pid]) { this.sendError(ws, "not_joined", "Join the room first."); return; }
    const isHost = s.hostId === pid;
    const me = s.players[pid];

    switch (msg.t) {
      case "start":
        if (!isHost) return this.sendError(ws, "not_host", "Only the host can start.");
        return this.startGame(ws);
      case "avatar":
        if (!AVATAR_IDS.has(msg.id)) return;
        me.avatar = msg.id;
        return this.commit();
      case "setup": {
        // Host picks booster packs, difficulty and the number of races in the lobby.
        if (!isHost || s.phase !== "lobby") return;
        if (Array.isArray(msg.packs)) s.packs = msg.packs.map((x: unknown) => clean(x, 24)).filter(Boolean).slice(0, 40);
        if (msg.packs === null) s.packs = null;
        if (["easy", "mixed", "hard"].includes(msg.level)) s.level = msg.level;
        if ([3, 5, 7, 10].includes(Number(msg.races))) s.races = Number(msg.races);
        return this.commit();
      }
      case "custom_add": {
        if (!isHost || s.phase !== "lobby") return;
        const text = clean(msg.text, 60);
        if (text.length < 3) return this.sendError(ws, "bad_custom", "Name the category, e.g. \"Things in a Späti\".");
        if (s.custom.length >= 30) return this.sendError(ws, "too_many", "30 custom categories max.");
        if (s.custom.some((c) => c.text.toLowerCase() === text.toLowerCase())) return this.sendError(ws, "dupe", "You already have that one.");
        s.custom.push({ text, diff: [1, 2, 3].includes(Number(msg.diff)) ? Number(msg.diff) : 2 });
        if (s.packs && !s.packs.includes("custom")) s.packs.push("custom");
        return this.commit();
      }
      case "custom_del": {
        if (!isHost || s.phase !== "lobby") return;
        s.custom = s.custom.filter((_, i) => i !== Number(msg.i));
        return this.commit();
      }
      case "term":
        return this.onTerm(ws, pid, msg);
      case "flag":
        return this.onFlag(pid, Number(msg.id));
      case "skip":
        if (!isHost || s.phase === "lobby" || s.phase === "final") return;
        return this.advance();
      case "again":
        if (!isHost || s.phase !== "final") return;
        this.resetGame(s);
        return this.commit();
      case "kick": {
        if (!isHost || msg.pid === pid || !s.players[msg.pid]) return;
        for (const other of this.ctx.getWebSockets()) {
          const a = other.deserializeAttachment() as { pid: string | null };
          if (a?.pid === msg.pid) { other.send(JSON.stringify({ t: "kicked" })); other.close(4000, "kicked"); }
        }
        delete s.players[msg.pid];
        if (s.race) for (const e of s.race.entries) e.flags = e.flags.filter((f) => f !== msg.pid);
        this.checkFlags();
        return this.commit();
      }
    }
  }

  async commit() {
    await this.save();
    this.broadcast();
  }

  async webSocketClose(ws: WebSocket) { try { if ((ws.deserializeAttachment() as any)?.screen) { this.broadcast(ws); return; } await this.onDisconnect(ws); } catch (e: any) { console.error("close failed", e?.stack || e); } }
  async webSocketError(ws: WebSocket) { try { await this.onDisconnect(ws); } catch (e: any) { console.error("error handler failed", e?.stack || e); } }

  async onDisconnect(ws: WebSocket) {
    const s = this.state;
    if (!s) return;
    const att = ws.deserializeAttachment() as { pid: string | null } | null;
    const pid = att?.pid;
    if (!pid || !s.players[pid]) return;
    const stillOpen = this.ctx.getWebSockets().some((o) => o !== ws && o.readyState === WebSocket.OPEN && (o.deserializeAttachment() as any)?.pid === pid);
    if (stillOpen) return;
    s.players[pid].connected = false;
    if (s.phase === "lobby" && !s.gameNo) delete s.players[pid];
    if (s.hostId === pid) s.hostId = this.connectedIds()[0] ?? s.hostId;
    await this.commit();
  }

  async alarm() {
    try { await this.onAlarm(); }
    catch (e: any) {
      console.error("room alarm failed", this.state?.code, e?.stack || e);
      if (this.state?.phaseEndsAt) { this.state.phaseEndsAt = Date.now() + 3000; await this.save(); }
    }
  }

  async onAlarm() {
    const s = this.state;
    if (!s) return;
    const now = Date.now();
    if (now - s.lastActivity >= IDLE_TTL_MS) {
      for (const ws of this.ctx.getWebSockets()) ws.close(4410, "expired");
      await this.ctx.storage.deleteAll();
      this.state = null;
      return;
    }
    if (s.phaseEndsAt && now >= s.phaseEndsAt - 250) await this.advance();
    else await this.schedule();
  }

  // ---- Actions ---------------------------------------------------------------
  async onJoin(ws: WebSocket, msg: any) {
    const s = this.state!;
    let player = msg.pid && s.players[msg.pid];
    if (player && player.token === msg.token) {
      player.connected = true;
    } else {
      const max = s.settings?.game.maxPlayers ?? (await this.contentStub().publicSettings()).game.maxPlayers;
      if (Object.keys(s.players).length >= max) return this.sendError(ws, "full", "This room is full.");
      let name = clean(msg.name, 16) || "Driver";
      const taken = new Set(Object.values(s.players).map((p) => p.name.toLowerCase()));
      let n = 2;
      const base = name;
      while (taken.has(name.toLowerCase())) name = `${base.slice(0, 14)}${n++}`;
      const used = new Set(Object.values(s.players).map((p) => p.color));
      let color = 0;
      while (used.has(color) && color < PLAYER_COLORS - 1) color++;
      const takenAv = new Set(Object.values(s.players).map((p) => p.avatar));
      const freeAv = AVATARS.map((a) => a.id).filter((a) => !takenAv.has(a));
      const avatar = shuffle(freeAv.length ? freeAv : AVATARS.map((a) => a.id))[0];
      player = { id: rid(10), name, token: rid(24), connected: true, joinedAt: Date.now(), color, avatar } as Player;
      this.resetPlayer(player);
      s.players[player.id] = player;
    }
    if (!s.hostId || !s.players[s.hostId] || !s.players[s.hostId].connected) s.hostId = player.id;
    if (!s.packList || s.phase === "lobby") s.packList = (await this.contentStub().packs()) as unknown as RoomState["packList"];
    ws.serializeAttachment({ pid: player.id });
    ws.send(JSON.stringify({ t: "welcome", pid: player.id, token: player.token, code: s.code, build: BUILD }));
    await this.commit();
  }

  // Presentation Mode: a big screen (TV, beamer) that watches the room without playing.
  async onPresent(ws: WebSocket) {
    const s = this.state!;
    ws.serializeAttachment({ pid: null, screen: true });
    ws.send(JSON.stringify({ t: "welcome", screen: true, code: s.code, build: BUILD }));
    await this.commit();
  }

  // The categories this game draws from: chosen packs, chosen difficulty, plus the room's own.
  pool(): { text: string; pack: string; diff: number }[] {
    const s = this.state!;
    const want = (p: string) => !s.packs || s.packs.includes(p);
    const lvl = (d: number) => s.level === "easy" ? d <= 2 : s.level === "hard" ? d >= 2 : true;
    const out = (s.content?.category ?? []).filter((c) => want(c.data.pack) && lvl(c.data.diff)).map((c) => ({ text: c.text, pack: c.data.pack as string, diff: Number(c.data.diff) || 2 }));
    if (want("custom")) for (const c of s.custom) out.push({ text: c.text, pack: "custom", diff: c.diff });
    return out;
  }

  async startGame(ws: WebSocket) {
    const s = this.state!;
    if (s.phase !== "lobby" && s.phase !== "final") return;
    const content = (await this.contentStub().getGameContent()) as unknown as GameContent;
    const connected = this.connectedIds();
    if (connected.length < content.settings.game.minPlayers) {
      return this.sendError(ws, "too_few", `You need at least ${content.settings.game.minPlayers} drivers.`);
    }
    this.resetGame(s);
    s.content = content;
    s.settings = content.settings;
    if (!this.pool().length) { s.content = null; s.settings = null; return this.sendError(ws, "no_content", "No categories in the chosen packs. Pick another pack or add your own."); }
    for (const p of Object.values(s.players)) {
      if (!p.connected) { delete s.players[p.id]; continue; }
      this.resetPlayer(p);
    }
    s.gameNo += 1;
    s.totalRaces = s.races || s.settings.game.races;
    await this.nextRace();
  }

  // ---- Engine ----------------------------------------------------------------
  connectedIds(): string[] {
    return Object.values(this.state!.players).sort((a, b) => a.joinedAt - b.joinedAt).filter((p) => p.connected).map((p) => p.id);
  }

  setPhase(phase: Phase, seconds: number | null) {
    const s = this.state!;
    s.phase = phase;
    s.phaseEndsAt = seconds ? Date.now() + seconds * 1000 : null;
  }

  targetFor(diff: number): number {
    const s = this.state!;
    const t = s.settings!.target;
    const base = diff <= 1 ? t.easy : diff >= 3 ? t.hard : t.medium;
    // Big grids use up the answers faster, so the finish line moves closer.
    const n = this.connectedIds().length;
    return Math.max(2, base - (n >= 10 ? 2 : n >= 7 ? 1 : 0));
  }

  async nextRace() {
    const s = this.state!;
    if (s.raceNo >= s.totalRaces || this.connectedIds().length < 2) { this.setPhase("final", null); return this.commit(); }
    const pool = this.pool();
    let fresh = pool.filter((c) => !s.seen.includes(c.text));
    if (!fresh.length) { s.seen = s.seen.filter((t) => !pool.some((c) => c.text === t)); fresh = pool; }
    // Mix the packs: prefer a pack that wasn't in the last race.
    const lastPack = s.race?.pack;
    const other = fresh.filter((c) => c.pack !== lastPack);
    const cat = shuffle(other.length ? other : fresh)[0];
    s.seen = [...s.seen, cat.text].slice(-600);
    s.raceNo += 1;
    const grid = s.settings!.timers.gridSeconds;
    s.race = {
      no: s.raceNo, text: cat.text, pack: cat.pack, diff: cat.diff, target: this.targetFor(cat.diff),
      startsAt: Date.now() + grid * 1000, entries: [], nextId: 1, checkPid: null, resumeMs: 0, order: [], pts: {}, sips: {}, why: {},
    };
    this.setPhase("grid", grid);
    await this.commit();
  }

  live(r: Race) { return r.entries.filter((e) => !e.out); }
  countOf(r: Race, pid: string) { return r.entries.filter((e) => e.pid === pid && !e.out).length; }

  async onTerm(ws: WebSocket, pid: string, msg: any) {
    const s = this.state!;
    const r = s.race;
    const reject = (reason: string, text: string, by?: string) => ws.send(JSON.stringify({ t: "term_no", reason, text, by: by ?? null, id: msg.cid ?? null }));
    if (s.phase !== "race" || !r) return reject("closed", String(msg.text ?? ""));
    const text = clean(msg.text, 40);
    const norm = normTerm(text);
    if (norm.length < 2) return reject("short", text);
    const now = Date.now();
    if (now - (this.lastTerm.get(pid) ?? 0) < 350) return reject("slow", text);
    this.lastTerm.set(pid, now);
    if (r.entries.length >= MAX_ENTRIES) return reject("closed", text);
    const dupe = this.live(r).find((e) => sameTerm(e.norm, norm));
    if (dupe) return reject(dupe.pid === pid ? "mine" : "taken", dupe.text, dupe.pid);
    const e: Entry = { id: r.nextId++, pid, text, norm, at: now, flags: [], out: false };
    r.entries.push(e);
    s.players[pid].terms += 1;
    ws.send(JSON.stringify({ t: "term_ok", text, id: msg.cid ?? null, eid: e.id }));
    if (this.countOf(r, pid) >= r.target) {
      // Across the line. Photo finish: the room gets a few seconds to throw out a bogus term.
      r.checkPid = pid;
      r.resumeMs = Math.max(5000, (s.phaseEndsAt ?? now) - now);
      this.setPhase("check", s.settings!.timers.checkSeconds);
    }
    await this.commit();
  }

  flagNeed(owner: string): number {
    const others = this.connectedIds().filter((id) => id !== owner).length;
    return Math.floor(others / 2) + 1; // majority of the other drivers
  }

  flaggable(e: Entry, now = Date.now()): boolean {
    const s = this.state!;
    const r = s.race!;
    if (e.out) return false;
    if (s.phase === "check") return e.pid === r.checkPid;
    return s.phase === "race" && now - e.at <= s.settings!.timers.flagSeconds * 1000;
  }

  async onFlag(pid: string, id: number) {
    const s = this.state!;
    const r = s.race;
    if (!r || (s.phase !== "race" && s.phase !== "check")) return;
    const e = r.entries.find((x) => x.id === id);
    if (!e || e.pid === pid || !this.flaggable(e)) return;
    e.flags = e.flags.includes(pid) ? e.flags.filter((f) => f !== pid) : [...e.flags, pid];
    this.checkFlags();
    await this.commit();
  }

  // Throw out every term with enough flags. A photo finish without a full count goes back to racing.
  checkFlags() {
    const s = this.state!;
    const r = s.race;
    if (!r) return;
    let changed = false;
    for (const e of r.entries) {
      if (e.out || e.flags.length < this.flagNeed(e.pid)) continue;
      e.out = true; changed = true;
      const p = s.players[e.pid];
      if (p) { p.terms = Math.max(0, p.terms - 1); p.flagged += 1; this.addSips(e.pid, s.settings!.sips.flagged, `"${e.text}" got flagged`); }
    }
    if (changed && s.phase === "check" && r.checkPid && this.countOf(r, r.checkPid) < r.target) {
      r.checkPid = null;
      s.phase = "race";
      s.phaseEndsAt = Date.now() + r.resumeMs;
    }
  }

  addSips(pid: string, n: number, why: string) {
    const s = this.state!;
    const r = s.race;
    if (!r || !s.players[pid] || n <= 0) return;
    r.sips[pid] = (r.sips[pid] ?? 0) + n;
    r.why[pid] = r.why[pid] ? `${r.why[pid]} + ${why}` : why;
    s.players[pid].sins += n;
  }

  // Order: whoever crossed the line, then by valid terms, then who got their last term in first.
  async finishRace() {
    const s = this.state!;
    const r = s.race!;
    const st = s.settings!;
    const ids = this.connectedIds().filter((id) => s.players[id]);
    for (const e of r.entries) if (!ids.includes(e.pid) && s.players[e.pid]) ids.push(e.pid);
    const last = (id: string) => Math.max(0, ...this.live(r).filter((e) => e.pid === id).map((e) => e.at));
    r.order = ids.sort((a, b) =>
      Number(b === r.checkPid) - Number(a === r.checkPid) || this.countOf(r, b) - this.countOf(r, a) || (last(a) || Infinity) - (last(b) || Infinity));
    const table = [st.points.first, st.points.second, st.points.third];
    r.order.forEach((id, i) => {
      const n = this.countOf(r, id);
      const pts = (n > 0 ? (table[i] ?? 0) : 0) + (n > 0 ? st.points.finish : 0);
      r.pts[id] = pts;
      s.players[id].points += pts;
      if (i === 0 && n > 0) s.players[id].wins += 1;
      if (i < 3 && n > 0) s.players[id].podiums += 1;
    });
    // Last place drinks (everyone tied for last).
    if (r.order.length >= 2) {
      const lowest = Math.min(...r.order.map((id) => this.countOf(r, id)));
      const lastOnes = r.order.filter((id) => this.countOf(r, id) === lowest);
      if (lastOnes.length < r.order.length) for (const id of lastOnes) this.addSips(id, st.sips.last, "last across the line");
    }
    s.history = [...s.history, { no: r.no, text: r.text, order: r.order }];
    this.setPhase("result", st.timers.resultSeconds);
    await this.commit();
  }

  // Timer ran out or the host skipped: take the default for the current phase.
  async advance() {
    const s = this.state!;
    if (s.phase === "grid") { this.setPhase("race", s.settings!.timers.raceSeconds); if (s.race) s.race.startsAt = Date.now(); return this.commit(); }
    if (s.phase === "race" || s.phase === "check") return this.finishRace();
    if (s.phase === "result") return this.nextRace();
  }

  // ---- Views -----------------------------------------------------------------
  contentStub() {
    return this.env.CONTENT.get(this.env.CONTENT.idFromName("global"));
  }

  sendError(ws: WebSocket, code: string, message: string) {
    ws.send(JSON.stringify({ t: "error", code, message }));
  }

  broadcast(closing?: WebSocket) {
    const sockets = this.ctx.getWebSockets().filter((w) => w !== closing);
    const screens = sockets.filter((w) => w.readyState === WebSocket.OPEN && (w.deserializeAttachment() as any)?.screen).length;
    let view: string | null = null;
    for (const ws of sockets) {
      const att = ws.deserializeAttachment() as { pid: string | null; screen?: boolean } | null;
      if (!att?.pid && !att?.screen) continue;
      // Everything in a race is public, so phones and the TV share one view; "me" is added per socket.
      view ??= JSON.stringify({ ...this.view(), screens });
      try { ws.send(att.screen ? view.replace('"me":null', '"me":null,"screen":true') : view.replace('"me":null', `"me":${JSON.stringify(att.pid)}`)); } catch { /* socket closing */ }
    }
  }

  view() {
    const s = this.state!;
    const r = s.race;
    const now = Date.now();
    const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt).map((x) => ({
      id: x.id, name: x.name, connected: x.connected, color: x.color, avatar: x.avatar,
      points: x.points, wins: x.wins, podiums: x.podiums, terms: x.terms, flagged: x.flagged, sins: x.sins,
      count: r ? this.countOf(r, x.id) : 0,
    }));
    const packs = s.content
      ? s.content.pack.map((p) => ({ key: p.data.key, name: p.text, blurb: p.data.blurb ?? "", color: p.data.color ?? "#fc048c", count: s.content!.category.filter((c) => c.data.pack === p.data.key).length }))
      : s.packList ?? [];
    const out: any = {
      t: "state",
      me: null,
      build: BUILD,
      serverNow: now,
      code: s.code,
      hostId: s.hostId,
      phase: s.phase,
      phaseEndsAt: s.phaseEndsAt,
      gameNo: s.gameNo,
      raceNo: s.raceNo,
      totalRaces: s.totalRaces,
      players,
      setup: { packs: s.packs, level: s.level, races: s.races || s.settings?.game.races || 5, custom: s.custom },
      packs,
      sips: s.settings?.sips ?? null,
      history: s.history ?? [],
    };
    if (r) {
      const open = s.phase === "race" || s.phase === "check";
      out.race = {
        no: r.no, text: r.text, pack: r.pack, diff: r.diff, target: r.target, startsAt: r.startsAt, checkPid: r.checkPid,
        flagSecs: s.settings?.timers.flagSeconds ?? 8,
        entries: r.entries.map((e) => ({ id: e.id, pid: e.pid, text: e.text, at: e.at, flags: e.flags, out: e.out, need: this.flagNeed(e.pid), open: open && this.flaggable(e, now) })),
        order: r.order, pts: r.pts, sips: r.sips, why: r.why,
      };
    }
    return out;
  }
}
