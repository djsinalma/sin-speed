# SIN & SPEED

**Think fast. Name first. Race ahead.** The ultimate category race, a party game by Sin Alma, played on phones.
Sister game of sinlash, Never Have I Ever Sinned, SIN & TONIC, Sinner's Cup and Kink Rank: same stack, avatars, Presentation Mode, Sin Alma Radio and haptics.

## How it plays

1. 2 to 12 drivers join a 4-letter room on their phones and pick one of the 16 Sin Alma avatars. Their hypercar gets that avatar's paint (`public/cars.js`).
2. The host picks booster packs, difficulty (easy / mixed / hard), the number of races (3, 5, 7, 10) and can add **house rules**: the room's own categories with a difficulty.
3. **Grid:** a category drops for everyone ("Berlin nightclubs"), five red start lights, then green.
4. **Race:** everyone types matching terms. Every valid term moves the car closer to the finish (nitro boost). A term counts once per race:
   whoever names it first owns it, it's locked for everyone else. Matching ignores case, accents, punctuation, a leading "the" / "der" / "die" / "das",
   a plural "s" and small typos ("The Berghian" = "Berghain").
5. **No answer list, the room is the referee:** a new term can be flagged for 8 seconds. A majority of the other drivers throws it out: the car rolls back,
   the term is free again and its owner drinks 1.
6. **Photo finish:** the first car to reach the target triggers a 6-second check where the room can still flag that driver's terms. If one goes, the race goes on.
7. **Result:** order = finisher, then most terms, then whoever got their last term in first. Points 10 / 6 / 4, +1 for every car that scored. Last place drinks 1.
   If nobody finishes in 120 seconds, the race is ranked by terms. **Final:** champion (most points), Word Machine (most terms), Speed Trap (most flagged), Thirstiest.

Finish line per category: easy 7, medium 5, hard 3 terms; with 7+ drivers one closer, with 10+ two closer (minimum 2). All of it is adjustable in `/admin`.

## Content

6 booster packs with 50 categories each (`src/seed.ts`): Berlin After Dark, Berlin Trivia, Electronic Music, Pop Culture, Party Animals, General Knowledge.
Seeded once into the Content database, then edited in `/admin` (add, rename, re-file, difficulty, switch off). Later changes to the live database go into `contentUpdates()`.

## How it works

- **Cloudflare Worker** (`src/worker.ts`) serves the app from `public/` and routes the API.
- **Room** Durable Object (`src/room.ts`), one per room code: players, championship, current race, every term. Every phase has a timer (DO alarm).
  Rooms delete themselves 3 hours after the last activity.
- **Content** Durable Object (`src/content.ts`): one global SQLite table `items` (kind = pack | category) plus settings.
- **Admin** at `/admin` (password = secret `ADMIN_TOKEN`).
- **Art:** logo `npm run art` (`scripts/logo.mjs`: wide slanted lowercase with torn brush edges, baked to
  `public/img/sinspeed-logo.webp`; Russo One + Kaushan Script outlines from `scripts/logo/text-paths.py`, both SIL OFL).
  Cars: four original photoreal designs from Canva AI (two 80s retro, two futuristic; no real models or brands), cut out and
  repainted per avatar into `public/img/cars/<avatar>.webp`; `public/cars.js` maps avatar -> paint + design.
  Background: Canva AI photo of a neon alley with an original wedge supercar (`public/img/home*.webp`, blurred `blur.webp` while racing).
  Full-size source in the Sin Alma project files (sin-alma-store/sin-speed/).
- **Presentation Mode:** `/?present` or the TV chip in the lobby: start lights, the big live track with every car, the term feed, results.

## Develop

```sh
npm install
echo 'ADMIN_TOKEN=dev-admin' > .dev.vars
npm run dev                 # http://localhost:8787 and /admin
npm run simulate            # plays games against the dev server and checks the rules (no repeats, flagging, photo finish, points)
```

## Deploy

Cloudflare dashboard > Workers & Pages > Create > Import a repository > pick this repo (build command empty,
deploy command `npx wrangler deploy`). Then Settings > Variables and Secrets > add secret `ADMIN_TOKEN`.

## Releasing

Bump `BUILD` in `src/build.ts`, `public/app.js` and the `?v=` in `public/index.html` (same value) on every
release that changes the client or the room state. Open tabs reload themselves, old rooms reset to their lobby.
