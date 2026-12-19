// Initial SIN & SPEED content and default settings. Loaded into the Content database once, on first start.
// After that, everything is managed in the admin dashboard (/admin).
//
// Content kinds:
//   pack      a booster pack (text = display name). data: { key, blurb, color }
//             The key is fixed (questions point to it), name, blurb and color can be edited.
//   question  a closed question for the 4x4 grid (text = the question). data: { pack, diff, right: string[], wrong: string[] }
//             right + wrong = 16 answers. diff 1 = easy, 2 = medium, 3 = hard.
import { QUESTIONS } from "./questions";

export type Kind = "pack" | "question";
export const KINDS: Kind[] = ["pack", "question"];

export interface Settings {
  points: { right: number; wrong: number; speedFirst: number; speedSecond: number; speedThird: number }; // per right pick, minus per wrong pick (never below 0 per question), speed bonus for the first three across the line
  sips: { worst: number }; // worst score on a question drinks (shown during the reveal)
  timers: { gridSeconds: number; questionSeconds: number; lapSeconds: number; revealSeconds: number }; // race time = questions x questionSeconds; once someone finishes, the rest get lapSeconds
  game: { minPlayers: number; maxPlayers: number; questions: number; botPace: number }; // botPace: % of the bots' normal thinking time (100 = normal, 50 = twice as fast)
}

export const DEFAULT_SETTINGS: Settings = {
  points: { right: 1, wrong: 1, speedFirst: 5, speedSecond: 3, speedThird: 1 },
  sips: { worst: 1 },
  timers: { gridSeconds: 6, questionSeconds: 40, lapSeconds: 45, revealSeconds: 12 },
  game: { minPlayers: 2, maxPlayers: 12, questions: 8, botPace: 100 },
};

export interface SeedPack { key: string; name: string; blurb: string; color: string }

export const SEED_PACKS: SeedPack[] = [
  { key: "berlinnight", name: "Berlin After Dark", blurb: "Clubs, Spätis, afterhours, nightlife", color: "#fc048c" },
  { key: "berlintrivia", name: "Berlin Trivia", blurb: "Districts, history, sights", color: "#ffd84a" },
  { key: "electronic", name: "Electronic Music", blurb: "DJs, labels, genres, tracks", color: "#00e0ff" },
  { key: "popculture", name: "Pop Culture", blurb: "Movies, celebrities, TV shows", color: "#b46bff" },
  { key: "partyanimals", name: "Party Animals", blurb: "Drinks, party, nightlife", color: "#ff7a2f" },
  { key: "general", name: "General Knowledge", blurb: "Knowledge, geography, sports", color: "#3cff9a" },
];

export const SEED_QUESTIONS = Object.entries(QUESTIONS).flatMap(([pack, list]) =>
  list.map(([text, diff, right, wrong]) => ({ pack, text, diff, right: right.split("|"), wrong: wrong.split("|") })));

export function seedQuestionItems(): { kind: Kind; text: string; data: unknown }[] {
  return SEED_QUESTIONS.map((q) => ({ kind: "question" as Kind, text: q.text, data: { pack: q.pack, diff: q.diff, right: q.right, wrong: q.wrong } }));
}

export function seedItems(): { kind: Kind; text: string; data: unknown }[] {
  return [
    ...SEED_PACKS.map((p) => ({ kind: "pack" as Kind, text: p.name, data: { key: p.key, blurb: p.blurb, color: p.color } })),
    ...seedQuestionItems(),
  ];
}
