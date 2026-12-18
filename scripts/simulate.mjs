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
      else if (m.t === "term_ok" || m.t === "term_no") this.replies.push(m);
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
  async term(text) {
    const n = this.replies.length;
    this.send({ t: "term", text, cid: n + 1 });
    await this.until(() => this.replies.length > n);
    await sleep(380); // flood guard is 350 ms
    return this.replies[this.replies.length - 1];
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

const { old, cur } = await settings({ timers: { gridSeconds: 1, raceSeconds: 20, checkSeconds: 2, flagSeconds: 4, resultSeconds: 1 }, target: { easy: 3, medium: 3, hard: 3 } });
const content = cur;
assert.equal(content.items.filter((i) => i.kind === "pack").length, 6, "6 booster packs");
for (const p of content.items.filter((i) => i.kind === "pack")) {
  assert.equal(content.items.filter((i) => i.kind === "category" && i.data.pack === p.data.key).length, 50, `50 categories in ${p.text}`);
}
console.log("✓ 6 packs × 50 categories");

try {
  // ---- game 1: 3 drivers, house rules only --------------------------------------------
  const code = await room();
  const [a, b, c] = [new Bot("Ana"), new Bot("Ben"), new Bot("Cem")];
  await a.join(code); await b.join(code); await c.join(code);
  const tv = new Bot("TV"); await tv.join(code, { present: true });
  assert.equal(a.state.hostId, a.pid);
  a.send({ t: "custom_add", text: "Berlin nightclubs", diff: 1 });
  await a.until(() => a.state.setup.custom.length === 1);
  a.send({ t: "setup", packs: ["custom"], races: 3, level: "mixed" });
  await a.until(() => a.state.setup.races === 3 && a.state.setup.packs?.length === 1);
  b.send({ t: "setup", races: 7 }); // not the host: ignored
  await sleep(200);
  assert.equal(a.state.setup.races, 3);
  console.log("✓ lobby setup (host only), house rules");

  a.send({ t: "start" });
  await a.until(() => a.state.phase === "grid");
  assert.equal(a.state.race.text, "Berlin nightclubs");
  assert.equal(a.state.race.target, 3);
  assert.equal((await a.term("Berghain")).reason, "closed", "no terms before green");
  await a.until(() => a.state.phase === "race");
  console.log("✓ grid -> race, nothing counts before green");

  assert.equal((await a.term("Berghain")).t, "term_ok");
  let r = await b.term("berghain!");
  assert.equal(r.reason, "taken"); assert.equal(r.by, a.pid);
  assert.equal((await b.term("The Berghian")).reason, "taken", "typo + article still the same term");
  assert.equal((await a.term("Berghain")).reason, "mine");
  assert.equal((await b.term("Tresor")).t, "term_ok");
  assert.equal((await c.term("Sisyphos")).t, "term_ok");
  assert.equal((await c.term("x")).reason, "short");
  console.log("✓ no repeats (case, punctuation, article, typo), own repeat, too short");

  // Flag out: a bogus term from Cem, Ana + Ben flag it (need = majority of the 2 others = 2).
  await c.term("Bielefeld");
  await c.until(() => c.state.race.entries.length === 4);
  const bogus = c.state.race.entries.find((e) => e.text === "Bielefeld");
  assert.equal(bogus.need, 2);
  c.send({ t: "flag", id: bogus.id }); // own term: ignored
  a.send({ t: "flag", id: bogus.id });
  await a.until(() => a.state.race.entries.find((e) => e.id === bogus.id).flags.length === 1);
  b.send({ t: "flag", id: bogus.id });
  await a.until(() => a.state.race.entries.find((e) => e.id === bogus.id).out);
  assert.equal(a.state.players.find((p) => p.id === c.pid).sins, 1, "flagged out = 1 sip");
  assert.equal(a.state.players.find((p) => p.id === c.pid).count, 1);
  assert.equal((await a.term("Bielefeld")).t, "term_ok", "a flagged-out term is free again");
  console.log("✓ flagging: majority of the others throws a term out, sip, term free again");

  // Ana crosses the line with a bogus term, the room flags it during the photo finish -> race goes on.
  await a.term("KitKat"); // Ana: Berghain, Bielefeld, KitKat = 3 = target
  await a.until(() => a.state.phase === "check");
  assert.equal(a.state.race.checkPid, a.pid);
  assert.equal((await b.term("Watergate")).reason, "closed", "typing paused during the photo finish");
  const bie = a.state.race.entries.find((e) => e.text === "Bielefeld" && !e.out);
  b.send({ t: "flag", id: bie.id }); c.send({ t: "flag", id: bie.id });
  await a.until(() => a.state.phase === "race");
  console.log("✓ photo finish: flagged winner goes back to racing");

  await b.term("Watergate");
  await b.term("Kater Blau"); // Ben: Tresor, Watergate, Kater Blau
  await a.until(() => a.state.phase === "check" && a.state.race.checkPid === b.pid);
  await a.until(() => a.state.phase === "result", 6000);
  const res = a.state.race;
  assert.equal(res.order[0], b.pid, "Ben wins");
  assert.equal(res.order[1], a.pid, "Ana 2nd (2 terms)");
  assert.equal(res.pts[b.pid], 11); assert.equal(res.pts[a.pid], 7); assert.equal(res.pts[c.pid], 5);
  assert.equal(res.sips[c.pid], 2, "Cem: flagged + last");
  assert.equal(tv.state.screen, true);
  assert.ok(tv.state.race.order.length === 3, "TV sees the result");
  console.log("✓ result: order, points 10/6/4 +1, last place drinks, TV in sync");

  // Next races: the host skips through; only one custom category, so it repeats (pool refreshed).
  await a.until(() => a.state.phase === "grid" && a.state.raceNo === 2);
  for (let i = 0; i < 12 && a.state.phase !== "final"; i++) { a.send({ t: "skip" }); await sleep(250); }
  await a.until(() => a.state.phase === "final");
  assert.equal(a.state.history.length, 3);
  assert.equal(a.state.players.find((p) => p.id === b.pid).wins, 1);
  console.log("✓ 3 races -> final, championship kept");

  a.send({ t: "again" });
  await a.until(() => a.state.phase === "lobby");
  assert.equal(a.state.setup.custom.length, 1, "house rules survive a rematch");
  for (const x of [a, b, c, tv]) x.ws.close();

  // ---- game 2: 2 drivers, all packs, timer runs out -----------------------------------
  const code2 = await room();
  const [d, e] = [new Bot("Dee"), new Bot("Eli")];
  await d.join(code2); await e.join(code2);
  d.send({ t: "setup", races: 3 });
  await d.until(() => d.state.setup.races === 3);
  d.send({ t: "start" });
  await d.until(() => d.state.phase === "race");
  const t1 = d.state.race;
  assert.ok(content.items.some((i) => i.kind === "category" && i.text === t1.text), "drawn from the packs");
  assert.equal(t1.target, { 1: 3, 2: 3, 3: 3 }[t1.diff]);
  await d.term("alpha one"); await e.term("beta two"); await e.term("gamma three-ish");
  d.send({ t: "skip" }); // host ends the race early: ranked by count
  await d.until(() => d.state.phase === "result");
  assert.equal(d.state.race.order[0], e.pid);
  assert.equal(d.state.race.sips[d.pid], 1, "last place drinks");
  await d.until(() => d.state.phase === "grid" && d.state.raceNo === 2);
  assert.notEqual(d.state.race.text, t1.text, "fresh category");
  console.log("✓ 2 drivers, packs, early end by count, fresh category next race");
  for (const x of [d, e]) x.ws.close();
  console.log("\nAll checks passed.");
} finally {
  await fetch(`${BASE}/api/admin/settings`, { method: "PUT", headers: ADMIN, body: JSON.stringify(old) });
}
