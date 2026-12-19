// Plays SIN & SPEED games against a running dev server (npm run dev) and checks the rules.
//   node scripts/simulate.mjs [http://localhost:8787]
// Uses the admin API (ADMIN_TOKEN=dev-admin in .dev.vars) to shorten the timers, and restores them after.
import assert from "node:assert/strict";

const BASE = process.argv[2] || "http://localhost:8787";
const ADMIN = { authorization: "Bearer dev-admin", "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Bot {
  constructor(name) { this.name = name; this.state = null; this.replies = []; this.errors = []; }
  async join(code, { present = false } = {}) {
    this.ws = new WebSocket(`${BASE.replace("http", "ws")}/api/rooms/${code}/ws`);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === "state") this.state = m;
      else if (m.t === "welcome") this.pid = m.pid;
      else if (m.t === "error") this.errors.push(m);
    };
    this.send(present ? { t: "present" } : { t: "join", name: this.name });
    await this.until(() => this.state);
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  async until(fn, ms = 8000) {
    const t0 = Date.now();
    while (!fn()) { if (Date.now() - t0 > ms) throw new Error(`${this.name}: timeout waiting`); await sleep(20); }
  }
  // Lock the current question and wait for the server to move this driver on.
  async lock(picks) {
    const at = this.state.mine.at;
    this.send({ t: "lock", q: at, picks });
    await this.until(() => this.state.mine?.at > at || this.state.phase !== "race");
  }
  me() { return this.state.players.find((p) => p.id === this.pid); }
}

async function settings(patch) {
  const cur = await fetch(`${BASE}/api/admin/content`, { headers: ADMIN }).then((r) => r.json());
  const old = cur.settings;
  const next = structuredClone(old);
  for (const [g, v] of Object.entries(patch)) Object.assign(next[g], v);
  await fetch(`${BASE}/api/admin/settings`, { method: "PUT", headers: ADMIN, body: JSON.stringify(next) });
  return { old, cur };
}

async function room() {
  const { code } = await fetch(`${BASE}/api/rooms`, { method: "POST" }).then((r) => r.json());
  return code;
}

const { old, cur } = await settings({ timers: { gridSeconds: 1, questionSeconds: 30, lapSeconds: 2, revealSeconds: 30 } });
const content = cur;
const packs = content.items.filter((i) => i.kind === "pack");
assert.equal(packs.length, 6, "6 booster packs");
for (const p of packs) {
  const qs = content.items.filter((i) => i.kind === "question" && i.data.pack === p.data.key);
  assert.ok(qs.length >= 20, `20+ questions in ${p.text}`);
  for (const q of qs) {
    assert.equal(q.data.right.length + q.data.wrong.length, 16, `16 answers: ${q.text}`);
    assert.equal(new Set([...q.data.right, ...q.data.wrong]).size, 16, `unique answers: ${q.text}`);
  }
}
assert.equal(content.items.filter((i) => i.kind === "category").length, 0, "old categories gone");
console.log("✓ 6 packs, 20+ questions each, 16 unique answers per question");
const truth = new Map(content.items.filter((i) => i.kind === "question").map((q) => [q.text, new Set(q.data.right)]));
const rightIdx = (q) => q.tiles.map((t, i) => (truth.get(q.text).has(t) ? i : -1)).filter((i) => i >= 0);

try {
  const code = await room();
  const a = new Bot("Ace"), b = new Bot("Bob"), c = new Bot("Cleo"), tv = new Bot("TV");
  await a.join(code); await b.join(code); await c.join(code); await tv.join(code, { present: true });
  assert.equal(a.state.hostId, a.pid);
  a.send({ t: "setup", count: 5, packs: ["electronic"] });
  await a.until(() => a.state.setup.count === 5 && a.state.setup.packs?.[0] === "electronic");
  b.send({ t: "setup", count: 12 }); await sleep(150);
  assert.equal(a.state.setup.count, 5, "only the host sets up");
  a.send({ t: "start" });
  await a.until(() => a.state.phase === "grid");
  b.send({ t: "lock", q: 0, picks: [0] }); await sleep(150);
  assert.equal(b.state.mine.at, 0, "no locking before green");
  await a.until(() => a.state.phase === "race");
  const r = a.state.race;
  assert.equal(r.n, 5);
  assert.ok(r.qs.every((q) => q.pack === "electronic" && q.tiles.length === 16 && q.ok === undefined), "answers hidden during the race");
  assert.equal(tv.state.mine, null, "screen has no run");
  assert.equal(new Set(r.qs.map((q) => q.text)).size, 5, "5 different questions");

  // Ace: all right, fast. Bob: picks everything. Cleo: 2 questions, then runs out of time.
  for (const q of r.qs) await a.lock(rightIdx(q));
  assert.equal(a.state.mine.done, true);
  assert.equal(a.me().place, 1);
  assert.equal(a.state.race.bonus[a.pid], 5, "speed bonus for the first");
  assert.ok(a.state.race.lastLapAt, "last lap started");
  assert.ok(a.state.phaseEndsAt - a.state.serverNow <= 2100, "last lap is short");
  const before = b.state.mine.at;
  b.send({ t: "lock", q: 3, picks: [1] }); await sleep(150);
  assert.equal(b.state.mine.at, before, "out-of-order lock ignored");
  for (const q of r.qs) await b.lock([...Array(16).keys(), 99, -1, 3]);
  assert.equal(b.me().place, 2);
  assert.equal(b.state.race.bonus[b.pid], 3);
  const q0 = r.qs[0], q1 = r.qs[1];
  const wrong0 = q0.tiles.map((_, i) => i).filter((i) => !rightIdx(q0).includes(i));
  await c.lock([rightIdx(q0)[0], wrong0[0], wrong0[1]]); // 1 right, 2 wrong -> 0 (never below 0)
  await c.lock(rightIdx(q1).slice(0, 2)); // 2 right -> 2
  assert.ok(b.state.race.qs.every((q) => q.ok === undefined), "still hidden");
  console.log("✓ race: own pace, out-of-order lock ignored, speed bonus 5/3, last lap, answers hidden");

  await a.until(() => a.state.phase === "reveal", 5000);
  const rv = a.state.race;
  assert.equal(rv.reveal, 0);
  assert.ok(rv.qs[0].ok && !rv.qs[1].ok, "only the revealed question shows its answers");
  assert.equal(rv.qs[0].scores[a.pid], rightIdx(q0).length);
  const bScore0 = Math.max(0, rightIdx(q0).length - (16 - rightIdx(q0).length));
  assert.equal(rv.qs[0].scores[b.pid], bScore0, "picking everything scores max(0, right - wrong)");
  assert.equal(rv.qs[0].scores[c.pid], 0, "never below 0");
  assert.deepEqual(rv.qs[0].picks[c.pid].length, 3);
  const low0 = Math.min(rightIdx(q0).length, bScore0, 0);
  assert.deepEqual([...rv.qs[0].drink].sort(), [a.pid, b.pid, c.pid].filter((id) => rv.qs[0].scores[id] === low0).sort(), "worst drinks");
  assert.equal(a.me().points, rightIdx(q0).length, "standings count up with the reveal");
  for (let i = 1; i < 5; i++) { a.send({ t: "skip" }); await a.until(() => a.state.race.reveal === i); }
  assert.equal(a.state.race.qs[2].scores[c.pid], 0, "unanswered question scores 0");
  assert.equal(a.state.race.qs[2].picks[c.pid], null);
  a.send({ t: "skip" });
  await a.until(() => a.state.phase === "final");
  const total = (id) => a.state.race.qs.reduce((n, q) => n + q.scores[id], 0);
  const P = (id) => a.state.players.find((p) => p.id === id);
  assert.equal(P(a.pid).points, total(a.pid) + 5, "Ace: answers + bonus");
  assert.equal(P(b.pid).points, total(b.pid) + 3, "Bob: answers + bonus");
  assert.equal(P(c.pid).points, 2, "Cleo: 0 + 2");
  assert.equal(P(a.pid).right, r.qs.reduce((n, q) => n + rightIdx(q).length, 0));
  assert.equal(P(a.pid).wrong, 0);
  const sips = (id) => a.state.race.qs.filter((q) => q.drink.includes(id)).length;
  for (const id of [a.pid, b.pid, c.pid]) assert.equal(P(id).sins, sips(id), "sips = questions where you were worst");
  assert.equal(sips(a.pid), 0, "the perfect driver never drinks");
  console.log("✓ reveal one by one, scoring, never below 0, worst drinks, final = answers + speed bonus");

  // Rematch: fresh questions.
  const firstSet = r.qs.map((q) => q.text);
  a.send({ t: "again" });
  await a.until(() => a.state.phase === "lobby");
  a.send({ t: "start" });
  await a.until(() => a.state.phase === "race");
  assert.ok(a.state.race.qs.every((q) => !firstSet.includes(q.text)), "fresh questions in the rematch");
  assert.equal(a.me().points, 0);
  // Everyone finishes -> straight to the reveal, no waiting for the clock.
  for (const x of [a, b, c]) for (let i = 0; i < 5; i++) await x.lock([]);
  await a.until(() => a.state.phase === "reveal", 3000);
  assert.ok(a.state.race.qs[0].drink.length === 0, "all tied: nobody drinks");
  console.log("✓ rematch with fresh questions, all done = instant reveal, ties don't drink");
  for (const x of [a, b, c, tv]) x.ws.close();

  // Mixed level, all packs, a driver drops mid-race.
  const code2 = await room();
  const d = new Bot("Dee"), e = new Bot("Eve");
  await d.join(code2); await e.join(code2);
  d.send({ t: "setup", level: "hard" }); await d.until(() => d.state.setup.level === "hard");
  d.send({ t: "start" });
  await d.until(() => d.state.phase === "race");
  assert.equal(d.state.race.n, 8, "default 8 questions");
  assert.ok(d.state.race.qs.every((q) => q.diff >= 2), "hard = medium + hard only");
  assert.ok(new Set(d.state.race.qs.map((q) => q.pack)).size >= 3, "packs mixed");
  for (let i = 0; i < 8; i++) await d.lock([]);
  e.ws.close();
  await d.until(() => d.state.phase === "reveal", 4000);
  console.log("✓ difficulty filter, mixed packs, a dropped driver doesn't stall the race");
  d.ws.close();

  // Bots: one human fills the grid with bots and races alone.
  await settings({ game: { botPace: 4 } });
  const code3 = await room();
  const f = new Bot("Solo"), g = new Bot("Sneaky");
  await f.join(code3);
  f.send({ t: "start" }); await sleep(150);
  assert.equal(f.state.phase, "lobby", "can't race alone");
  f.send({ t: "bot_add" }); f.send({ t: "bot_add" });
  await f.until(() => f.state.players.filter((p) => p.bot).length === 2);
  const bots = f.state.players.filter((p) => p.bot);
  assert.ok(bots.every((p) => p.connected && p.name && p.avatar !== f.me().avatar), "bots get a name + their own avatar");
  await g.join(code3);
  g.send({ t: "bot_add" }); await sleep(150);
  assert.equal(f.state.players.filter((p) => p.bot).length, 2, "only the host adds bots");
  f.send({ t: "kick", pid: g.pid }); await sleep(150);
  f.send({ t: "setup", count: 5 }); await f.until(() => f.state.setup.count === 5);
  f.send({ t: "start" });
  await f.until(() => f.state.phase === "race");
  await f.until(() => f.state.players.filter((p) => p.bot).every((p) => p.place), 15000);
  assert.ok(f.state.race.bonus[bots[0].id] || f.state.race.bonus[bots[1].id], "bots can take the speed bonus");
  for (let i = 0; i < 5; i++) await f.lock([]);
  await f.until(() => f.state.phase === "reveal", 3000);
  const bq = f.state.race.qs[0];
  for (const b of bots) assert.ok(Array.isArray(bq.picks[b.id]), "bots locked their answers");
  for (let i = 1; i < 5; i++) { f.send({ t: "skip" }); await f.until(() => f.state.race.reveal === i); }
  const botRight = f.state.race.qs.reduce((n, q) => n + bots.reduce((m, b) => m + q.picks[b.id].filter((t) => q.ok[t]).length, 0), 0);
  assert.ok(botRight > 0, "bots find right answers");
  assert.equal(f.state.hostId, f.pid, "host stays human");
  console.log("✓ bots: host adds them, they race at their own pace, pick answers, take bonuses");
  f.ws.close(); g.ws.close();
  console.log("\nAll checks passed.");
} finally {
  await fetch(`${BASE}/api/admin/settings`, { method: "PUT", headers: ADMIN, body: JSON.stringify(old) });
}
