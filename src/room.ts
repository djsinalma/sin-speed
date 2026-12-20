// Game room: one Durable Object per room code.
// It is the single source of truth for a game: players, the questions, every driver's run and the reveal.
//
// Flow: lobby -> grid (start lights) -> race -> reveal (one question at a time) -> final.
//
// The race: everyone gets the same questions in the same order. Each question shows 16 answers in a 4x4 grid,
// some right, some wrong. A driver taps the ones they think are right and locks in; every locked question moves
// their car one step closer to the line. Nobody sees what was right until the reveal after the race.
// Each right pick scores, each wrong pick costs (never below 0 per question). The first three across the line
// get a speed bonus on top. Once the first car crosses, the others have one last lap to finish.
import { DurableObject } from "cloudflare:workers";
import type { GameContent } from "./content";
import type { Settings } from "./seed";
import type { Env } from "./worker";
import { AVATARS, AVATAR_IDS } from "./avatars";
import { BUILD } from "./build";

type Phase = "lobby" | "grid" | "race" | "reveal" | "final";
type Level = "easy" | "mixed" | "hard";

interface Player {
  id: string;
  name: string;
  token: string;
  connected: boolean;
  joinedAt: number;
  color: number;
  avatar: string;
  points: number; // this game, counted up during the reveal (+ speed bonus at the end)
  right: number; // right picks this game (counted during the reveal)
  wrong: number;
  sins: number; // sips this game
  bot?: { hit: number; fake: number; pace: number }; // computer driver: chance to pick a right / a wrong tile, seconds per question
}

interface Question {
  text: string;
  pack: string;
  diff: number;
  tiles: string[]; // 16 answers, shuffled
  ok: boolean[]; // which tiles are right
}

interface Run {
  at: number; // index of the question this driver is on (= questions locked)
  picks: number[][]; // tile indexes per locked question
  doneAt: number | null;
  nextAt?: number; // bots: when they lock their next question
}

interface Race {
  n: number;
  startsAt: number; // green light
  lastLapAt: number | null; // when the first car crossed the line
  qs: Question[];
  runs: Record<string, Run>;
  finishers: string[]; // order across the line
  bonus: Record<string, number>;
  reveal: number; // question being revealed, -1 before the reveal
  scores: Record<string, number[]>; // per driver, per question (filled when the race ends)
  drink: string[][]; // per question: who scored worst
}

interface RoomState {
  build?: string;
  code: string;
  createdAt: number;
  lastActivity: number;
  phase: Phase;
  phaseEndsAt: number | null;
  hostId: string | null;
  players: Record<string, Player>;
  parked?: Record<string, Player>; // left the lobby before the first game; kept so a reload gets the same seat back
  settings: Settings | null;
  content: GameContent | null;
  gameNo: number;
  // lobby choices (host)
  packs: string[] | null; // null = all packs
  level: Level;
  count: number; // questions per race, 0 = default
  packList?: { key: string; name: string; blurb: string; color: string; count: number }[]; // for the lobby, before a game loaded content
  // the game
  seen: string[]; // questions already played in this room (kept across rematches, so they stay fresh)
  race: Race | null;
}

const IDLE_TTL_MS = 3 * 60 * 60 * 1000;
const PLAYER_COLORS = 8;
const COUNTS = [5, 8, 10, 12];
// Bot skill levels: chance to spot a right answer, chance to fall for a wrong one, seconds per question (min, max).
const BOT_LEVELS = [
  { hit: 0.68, fake: 0.16, pace: [15, 25] },
  { hit: 0.56, fake: 0.22, pace: [12, 20] },
  { hit: 0.45, fake: 0.28, pace: [9, 15] },
  { hit: 0.6, fake: 0.2, pace: [13, 22] },
]
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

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

// Score of one locked question: +right per right pick, -wrong per wrong pick, never below 0.
export function scorePicks(picks: number[], ok: boolean[], pts: { right: number; wrong: number }): number {
  let r = 0, w = 0;
  for (const i of picks) ok[i] ? r++ : w++;
  return Math.max(0, r * pts.right - w * pts.wrong);
}

export class Room extends DurableObject<Env> {
  state: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>("state")) ?? null;
      const s = this.state;
      if (s && s.build !== BUILD) {
        // Room from an older version: keep the code and the players, drop any game in progress.
        s.build = BUILD;
        s.packs = s.packs ?? null; s.level = s.level ?? "mixed"; s.count = COUNTS.includes(s.count) ? s.count : 0; s.seen = s.seen ?? [];
        delete (s as any).custom; delete (s as any).races; delete (s as any).history;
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

  resetPlayer(p: Player) {
    p.points = 0; p.right = 0; p.wrong = 0; p.sins = 0;
    for (const k of ["wins", "podiums", "terms", "flagged"]) delete (p as any)[k];
  }

  resetGame(s: RoomState) {
    s.phase = "lobby"; s.phaseEndsAt = null; s.settings = null; s.content = null; s.race = null;
  }

  async save() {
    if (!this.state) return;
    await this.ctx.storage.put("state", this.state);
    await this.schedule();
  }

  async schedule() {
    if (!this.state) return;
    const idleAt = this.state.lastActivity + IDLE_TTL_MS;
    let at = this.state.phaseEndsAt ? Math.min(this.state.phaseEndsAt, idleAt) : idleAt;
    const bot = this.nextBotAt();
    if (bot) at = Math.min(at, bot);
    await this.ctx.storage.setAlarm(at);
  }

  // ---- RPC from the worker ---------------------------------------------------
  async create(code: string): Promise<boolean> {
    if (this.state && Date.now() - this.state.lastActivity < IDLE_TTL_MS) return false;
    const now = Date.now();
    const s = { build: BUILD, code, createdAt: now, lastActivity: now, hostId: null, players: {}, gameNo: 0, packs: null, level: "mixed", count: 0, seen: [] } as unknown as RoomState;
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
      case "react":
        return this.onReact(pid, msg.e);
      case "start":
        if (!isHost) return this.sendError(ws, "not_host", "Only the host can start.");
        return this.startGame(ws);
      case "avatar":
        if (!AVATAR_IDS.has(msg.id)) return;
        me.avatar = msg.id;
        return this.commit();
      case "setup": {
        // Host picks booster packs, difficulty and the number of questions in the lobby.
        if (!isHost || s.phase !== "lobby") return;
        if (Array.isArray(msg.packs)) s.packs = msg.packs.map((x: unknown) => clean(x, 24)).filter(Boolean).slice(0, 40);
        if (msg.packs === null) s.packs = null;
        if (["easy", "mixed", "hard"].includes(msg.level)) s.level = msg.level;
        if (COUNTS.includes(Number(msg.count))) s.count = Number(msg.count);
        return this.commit();
      }
      case "lock":
        return this.onLock(ws, pid, msg);
      case "bot_add":
        if (!isHost || s.phase !== "lobby") return;
        return this.addBot(ws);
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
        if (s.race) { delete s.race.runs[msg.pid]; s.race.finishers = s.race.finishers.filter((f) => f !== msg.pid); }
        if (s.phase === "race" && this.allDone()) return this.finishRace();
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
    if (s.phase === "lobby" && !s.gameNo) { (s.parked ??= {})[pid] = s.players[pid]; delete s.players[pid]; }
    if (s.hostId === pid) s.hostId = this.humanIds()[0] ?? s.hostId;
    if (s.phase === "race" && this.allDone()) return this.finishRace();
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
    else if (await this.runBots(now)) return;
    else await this.schedule();
  }

  // ---- Actions ---------------------------------------------------------------
  async onJoin(ws: WebSocket, msg: any) {
    const s = this.state!;
    let player = msg.pid && s.players[msg.pid];
    // Back in the lobby after a reload, a wrong tap or an app switch: same name, avatar and seat as before.
    const back = msg.pid ? s.parked?.[msg.pid] : undefined;
    if (back) delete s.parked![msg.pid];
    const clash = (o: Player) => (["avatar", "color", "seat"] as const).some((k) => (back as any)?.[k] !== undefined && (o as any)[k] === (back as any)[k]);
    if (!player && back && back.token === msg.token && s.phase === "lobby" && !Object.values(s.players).some(clash)) player = s.players[back.id] = back;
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
    // Joining mid-race: start from the first question (the clock is the same for everyone).
    if (s.race && (s.phase === "grid" || s.phase === "race") && !s.race.runs[player.id]) s.race.runs[player.id] = { at: 0, picks: [], doneAt: null };
    if (!s.hostId || !s.players[s.hostId] || !s.players[s.hostId].connected || s.players[s.hostId].bot) s.hostId = player.id;
    if (!s.packList || s.phase === "lobby") s.packList = (await this.contentStub().packs()) as unknown as RoomState["packList"];
    ws.serializeAttachment({ pid: player.id });
    ws.send(JSON.stringify({ t: "welcome", pid: player.id, token: player.token, code: s.code, build: BUILD }));
    await this.commit();
  }

  // Live reactions: a phone throws an emoji onto the big screen. Not game state: nothing is saved,
  // only Presentation Mode screens get it. One per player every 400 ms.
  private reactAt = new Map<string, number>();
  onReact(pid: string, e: unknown) {
    const i = Number(e);
    if (!Number.isInteger(i) || i < 0 || i > 5) return;
    const now = Date.now();
    if (now - (this.reactAt.get(pid) ?? 0) < 400) return;
    this.reactAt.set(pid, now);
    const out = JSON.stringify({ t: "react", pid, e: i });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN || !(ws.deserializeAttachment() as any)?.screen) continue;
      try { ws.send(out); } catch { /* closing */ }
    }
  }

  // Presentation Mode: a big screen (TV, beamer) that watches the room without playing.
  async onPresent(ws: WebSocket) {
    const s = this.state!;
    ws.serializeAttachment({ pid: null, screen: true });
    ws.send(JSON.stringify({ t: "welcome", screen: true, code: s.code, build: BUILD }));
    await this.commit();
  }

  // The questions this game draws from: chosen packs and difficulty.
  pool(): { text: string; pack: string; diff: number; right: string[]; wrong: string[] }[] {
    const s = this.state!;
    const want = (p: string) => !s.packs || s.packs.includes(p);
    const lvl = (d: number) => s.level === "easy" ? d <= 2 : s.level === "hard" ? d >= 2 : true;
    return (s.content?.question ?? [])
      .filter((q) => want(q.data.pack) && lvl(Number(q.data.diff) || 2))
      .map((q) => ({ text: q.text, pack: q.data.pack as string, diff: Number(q.data.diff) || 2, right: q.data.right, wrong: q.data.wrong }));
  }

  // Draw n questions: fresh ones first, packs mixed (no pack twice in a row if it can be helped).
  draw(n: number): Question[] {
    const s = this.state!;
    const pool = this.pool();
    let fresh = shuffle(pool.filter((q) => !s.seen.includes(q.text)));
    if (fresh.length < n) {
      s.seen = s.seen.filter((t) => !pool.some((q) => q.text === t));
      fresh = [...fresh, ...shuffle(pool.filter((q) => !fresh.includes(q)))];
    }
    const out: typeof pool = [];
    while (out.length < n && fresh.length) {
      const last = out[out.length - 1]?.pack;
      const i = Math.max(0, fresh.findIndex((q) => q.pack !== last));
      out.push(fresh.splice(i, 1)[0]);
    }
    s.seen = [...s.seen, ...out.map((q) => q.text)].slice(-600);
    return out.map((q) => {
      const tiles = shuffle([...q.right.map((t) => ({ t, ok: true })), ...q.wrong.map((t) => ({ t, ok: false }))]);
      return { text: q.text, pack: q.pack, diff: q.diff, tiles: tiles.map((x) => x.t), ok: tiles.map((x) => x.ok) };
    });
  }

  async startGame(ws: WebSocket) {
    const s = this.state!;
    if (s.phase !== "lobby" && s.phase !== "final") return;
    const content = (await this.contentStub().getGameContent()) as unknown as GameContent;
    const connected = this.connectedIds();
    if (connected.length < content.settings.game.minPlayers) {
      return this.sendError(ws, "too_few", `You need at least ${content.settings.game.minPlayers} drivers. No friends around? Add a bot.`);
    }
    this.resetGame(s);
    s.content = content;
    s.settings = content.settings;
    if (!this.pool().length) { s.content = null; s.settings = null; return this.sendError(ws, "no_content", "No questions in the chosen packs. Pick another pack or difficulty."); }
    for (const p of Object.values(s.players)) {
      if (!p.connected) { delete s.players[p.id]; continue; }
      this.resetPlayer(p);
    }
    s.gameNo += 1;
    const qs = this.draw(s.count || s.settings.game.questions);
    const grid = s.settings.timers.gridSeconds;
    const runs: Record<string, Run> = {};
    for (const id of this.connectedIds()) runs[id] = { at: 0, picks: [], doneAt: null };
    s.race = { n: qs.length, startsAt: Date.now() + grid * 1000, lastLapAt: null, qs, runs, finishers: [], bonus: {}, reveal: -1, scores: {}, drink: [] };
    s.content = null; // the questions are drawn, no need to keep the whole catalogue in the room
    this.setPhase("grid", grid);
    await this.commit();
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

  allDone(): boolean {
    const r = this.state!.race;
    if (!r) return false;
    const ids = this.connectedIds().filter((id) => r.runs[id]);
    return ids.length > 0 && ids.every((id) => r.runs[id].doneAt);
  }

  async onLock(ws: WebSocket, pid: string, msg: any) {
    const s = this.state!;
    const r = s.race;
    if (s.phase !== "race" || !r) return this.sendError(ws, "closed", "The race isn't on right now.");
    const run = (r.runs[pid] ??= { at: 0, picks: [], doneAt: null });
    // A resend of a question that's already locked (flaky network): ignore quietly.
    if (run.doneAt || Number(msg.q) !== run.at) return;
    const picks = Array.isArray(msg.picks) ? [...new Set<number>(msg.picks.map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < 16).sort((a, b) => a - b) : [];
    if (this.lockRun(pid, run, picks)) return this.finishRace();
    await this.commit();
  }

  // Lock the driver's current question. True when that ended the race (everyone's across).
  lockRun(pid: string, run: Run, picks: number[]): boolean {
    const s = this.state!;
    const r = s.race!;
    run.picks[run.at] = picks;
    run.at += 1;
    if (run.at >= r.n) {
      const now = Date.now();
      run.doneAt = now;
      r.finishers.push(pid);
      const st = s.settings!.points;
      const bonus = [st.speedFirst, st.speedSecond, st.speedThird][r.finishers.length - 1] ?? 0;
      if (bonus) r.bonus[pid] = bonus;
      // First car across the line: everybody else gets one last lap.
      if (r.finishers.length === 1) {
        r.lastLapAt = now;
        s.phaseEndsAt = Math.min(s.phaseEndsAt ?? Infinity, now + s.settings!.timers.lapSeconds * 1000);
      }
      if (this.allDone()) return true;
    }
    return false;
  }

  // ---- Bots ------------------------------------------------------------------
  humanIds(): string[] {
    return this.connectedIds().filter((id) => !this.state!.players[id].bot);
  }

  async addBot(ws: WebSocket) {
    const s = this.state!;
    const max = (await this.contentStub().publicSettings()).game.maxPlayers;
    if (Object.keys(s.players).length >= max) return this.sendError(ws, "full", "The grid is full.");
    const takenAv = new Set(Object.values(s.players).map((p) => p.avatar));
    const free = AVATARS.filter((a) => !takenAv.has(a.id));
    const av = shuffle(free.length ? free : AVATARS)[0];
    const taken = new Set(Object.values(s.players).map((p) => p.name.toLowerCase()));
    let name = av.name.slice(0, 16), n = 2;
    while (taken.has(name.toLowerCase())) name = `${av.name.slice(0, 14)}${n++}`;
    const nBots = Object.values(s.players).filter((p) => p.bot).length;
    const lvl = BOT_LEVELS[nBots % BOT_LEVELS.length];
    const used = new Set(Object.values(s.players).map((p) => p.color));
    let color = 0;
    while (used.has(color) && color < PLAYER_COLORS - 1) color++;
    const p = { id: rid(10), name, token: rid(24), connected: true, joinedAt: Date.now(), color, avatar: av.id,
      bot: { hit: lvl.hit, fake: lvl.fake, pace: lvl.pace[0] + rnd() * (lvl.pace[1] - lvl.pace[0]) } } as Player;
    this.resetPlayer(p);
    s.players[p.id] = p;
    await this.commit();
  }

  botDelay(p: Player): number {
    // Seconds per question around the bot's pace, a bit random so they don't move in lockstep.
    const pct = (this.state!.settings?.game.botPace ?? 100) / 100;
    return p.bot!.pace * (0.6 + rnd() * 0.8) * 1000 * Math.max(0.02, pct);
  }

  nextBotAt(): number | null {
    const s = this.state!;
    if (s.phase !== "race" || !s.race) return null;
    const ts = Object.entries(s.race.runs).filter(([id, run]) => s.players[id]?.bot && !run.doneAt && run.nextAt).map(([, run]) => run.nextAt!);
    return ts.length ? Math.min(...ts) : null;
  }

  // Lock every bot whose time is up. True when the race ended (already saved and broadcast).
  async runBots(now: number): Promise<boolean> {
    const s = this.state!;
    const r = s.race;
    if (s.phase !== "race" || !r) return false;
    let moved = false;
    for (const [id, run] of Object.entries(r.runs)) {
      const p = s.players[id];
      if (!p?.bot || run.doneAt || !run.nextAt || run.nextAt > now + 250) continue;
      const q = r.qs[run.at];
      const picks = q.ok.map((ok, i) => (rnd() < (ok ? p.bot!.hit : p.bot!.fake) ? i : -1)).filter((i) => i >= 0);
      moved = true;
      if (this.lockRun(id, run, picks)) { await this.finishRace(); return true; }
      run.nextAt = run.doneAt ? undefined : now + this.botDelay(p);
    }
    if (moved) await this.commit();
    return moved;
  }

  // Race over: score every question (hidden until the reveal), then reveal one by one.
  async finishRace() {
    const s = this.state!;
    const r = s.race!;
    const pts = s.settings!.points;
    const ids = Object.keys(r.runs).filter((id) => s.players[id]);
    for (const id of ids) r.scores[id] = r.qs.map((q, i) => scorePicks(r.runs[id].picks[i] ?? [], q.ok, pts));
    r.drink = r.qs.map((_, i) => {
      if (ids.length < 2) return [];
      const low = Math.min(...ids.map((id) => r.scores[id][i]));
      const worst = ids.filter((id) => r.scores[id][i] === low);
      return worst.length < ids.length ? worst : [];
    });
    r.reveal = 0;
    this.applyReveal(0);
    this.setPhase("reveal", s.settings!.timers.revealSeconds);
    await this.commit();
  }

  // Count one revealed question into the standings.
  applyReveal(i: number) {
    const s = this.state!;
    const r = s.race!;
    for (const id of Object.keys(r.scores)) {
      const p = s.players[id];
      if (!p) continue;
      p.points += r.scores[id][i];
      for (const t of r.runs[id].picks[i] ?? []) r.qs[i].ok[t] ? p.right++ : p.wrong++;
    }
    for (const id of r.drink[i] ?? []) if (s.players[id]) s.players[id].sins += s.settings!.sips.worst;
  }

  // Timer ran out or the host skipped: take the default for the current phase.
  async advance() {
    const s = this.state!;
    const r = s.race;
    if (!r) { this.setPhase("lobby", null); return this.commit(); }
    if (s.phase === "grid") {
      this.setPhase("race", r.n * s.settings!.timers.questionSeconds);
      r.startsAt = Date.now();
      for (const [id, run] of Object.entries(r.runs)) if (s.players[id]?.bot) run.nextAt = r.startsAt + this.botDelay(s.players[id]);
      return this.commit();
    }
    if (s.phase === "race") return this.finishRace();
    if (s.phase === "reveal") {
      if (r.reveal + 1 < r.n) {
        r.reveal += 1;
        this.applyReveal(r.reveal);
        this.setPhase("reveal", s.settings!.timers.revealSeconds);
      } else {
        for (const [id, b] of Object.entries(r.bonus)) if (s.players[id]) s.players[id].points += b;
        this.setPhase("final", null);
      }
      return this.commit();
    }
  }

  // ---- Views -----------------------------------------------------------------
  contentStub() {
    return this.env.CONTENT.get(this.env.CONTENT.idFromName("global"));
  }

  sendError(ws: WebSocket, code: string, message: string) {
    ws.send(JSON.stringify({ t: "error", code, message }));
  }

  broadcast(closing?: WebSocket) {
    const s = this.state!;
    const sockets = this.ctx.getWebSockets().filter((w) => w !== closing);
    const screens = sockets.filter((w) => w.readyState === WebSocket.OPEN && (w.deserializeAttachment() as any)?.screen).length;
    let view: string | null = null;
    for (const ws of sockets) {
      const att = ws.deserializeAttachment() as { pid: string | null; screen?: boolean } | null;
      if (!att?.pid && !att?.screen) continue;
      // One shared view; "me" and the driver's own picks ("mine", hidden from the others during the race) are added per socket.
      view ??= JSON.stringify({ ...this.view(), screens });
      let out = view;
      if (att.screen) out = out.replace('"me":null', '"me":null,"screen":true');
      else {
        const run = s.race?.runs[att.pid!];
        out = out.replace('"me":null', `"me":${JSON.stringify(att.pid)}`).replace('"mine":null', `"mine":${JSON.stringify(run ? { at: run.at, picks: run.picks, done: !!run.doneAt } : null)}`);
      }
      try { ws.send(out); } catch { /* socket closing */ }
    }
  }

  view() {
    const s = this.state!;
    const r = s.race;
    const now = Date.now();
    const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt).map((x) => {
      const run = r?.runs[x.id];
      const place = r ? r.finishers.indexOf(x.id) : -1;
      return {
        id: x.id, name: x.name, connected: x.connected, color: x.color, avatar: x.avatar, bot: !!x.bot,
        points: x.points, right: x.right, wrong: x.wrong, sins: x.sins,
        at: run?.at ?? 0, racing: !!run, place: place >= 0 ? place + 1 : null,
      };
    });
    const out: any = {
      t: "state",
      me: null,
      mine: null,
      build: BUILD,
      serverNow: now,
      code: s.code,
      hostId: s.hostId,
      phase: s.phase,
      phaseEndsAt: s.phaseEndsAt,
      gameNo: s.gameNo,
      players,
      setup: { packs: s.packs, level: s.level, count: s.count || s.settings?.game.questions || 8, counts: COUNTS },
      packs: s.packList ?? [],
      sips: s.settings?.sips ?? null,
      points: s.settings?.points ?? null,
    };
    if (r) {
      const shown = (i: number) => s.phase === "final" || (s.phase === "reveal" && i <= r.reveal);
      out.race = {
        n: r.n, startsAt: r.startsAt, lastLapAt: r.lastLapAt, finishers: r.finishers, reveal: r.reveal,
        bonus: s.phase === "final" || s.phase === "race" || s.phase === "reveal" ? r.bonus : {},
        qs: r.qs.map((q, i) => {
          const o: any = { text: q.text, pack: q.pack, diff: q.diff, tiles: q.tiles };
          if (shown(i)) {
            o.ok = q.ok;
            o.picks = Object.fromEntries(Object.entries(r.runs).map(([id, run]) => [id, run.picks[i] ?? null]));
            o.scores = Object.fromEntries(Object.entries(r.scores).map(([id, sc]) => [id, sc[i]]));
            o.drink = r.drink[i] ?? [];
          }
          return o;
        }),
      };
    }
    return out;
  }
}
