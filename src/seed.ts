// Initial SIN & SPEED content and default settings. Loaded into the Content database once, on first start.
// After that, everything is managed in the admin dashboard (/admin).
//
// Content kinds:
//   pack      a booster pack (text = display name). data: { key, blurb, color }
//             The key is fixed (categories point to it), name, blurb and color can be edited.
//   category  a race category (text = what to name, e.g. "Berlin nightclubs"). data: { pack, diff }
//             diff 1 = easy (lots of answers), 2 = medium, 3 = hard (few answers or niche knowledge).
//             The difficulty sets how many unique terms win the race (see settings.target).

export type Kind = "pack" | "category";
export const KINDS: Kind[] = ["pack", "category"];

export interface Settings {
  target: { easy: number; medium: number; hard: number }; // unique terms to cross the finish line
  points: { first: number; second: number; third: number; finish: number }; // championship points per race
  sips: { last: number; flagged: number }; // last place drinks, a term the room threw out costs a sip
  timers: { gridSeconds: number; raceSeconds: number; checkSeconds: number; flagSeconds: number; resultSeconds: number };
  game: { minPlayers: number; maxPlayers: number; races: number };
}

export const DEFAULT_SETTINGS: Settings = {
  target: { easy: 7, medium: 5, hard: 3 },
  points: { first: 10, second: 6, third: 4, finish: 1 },
  sips: { last: 1, flagged: 1 },
  timers: { gridSeconds: 6, raceSeconds: 120, checkSeconds: 6, flagSeconds: 8, resultSeconds: 14 },
  game: { minPlayers: 2, maxPlayers: 12, races: 5 },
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

// [category, difficulty] per pack, 50 each.
const C: Record<string, [string, 1 | 2 | 3][]> = {
  berlinnight: [
    ["Berlin nightclubs", 1], ["Berlin clubs that have closed for good", 2], ["Things you find in a Späti", 1], ["Späti drinks under 3 euros", 2],
    ["Reasons to get rejected at the door", 1], ["Things a Berlin bouncer might ask you", 2], ["Afterhours essentials in your bag", 1], ["Things you lose on a club weekend", 1],
    ["Berlin open-air party spots", 2], ["Berlin bars with a dance floor", 2], ["Things people do in a club toilet queue", 1], ["Things you see on a club dance floor", 1],
    ["Excuses for missing Monday at work", 1], ["Berlin U-Bahn lines or stations for night owls", 2], ["Night bus snacks", 1], ["Berlin late-night food spots or dishes", 1],
    ["Döner toppings and sauces", 1], ["Club dress code items in Berlin", 1], ["Things you hear in a Berlin club queue", 2], ["Clubs along the Spree", 3],
    ["Berlin rooftop bars", 3], ["Berlin queer party nights or venues", 2], ["Fetish dress code items", 1], ["Rave survival rules", 1],
    ["Sounds of a Sunday morning in Kreuzberg", 2], ["Things you can do at Mauerpark", 2], ["Berlin parties that start on Sunday", 3], ["Reasons you're still out at noon", 1],
    ["Ways to get home at 7 am", 1], ["Things the morning-after you regrets", 1], ["Things people do when the sun comes up at a rave", 1], ["Berlin flea markets", 3],
    ["Berlin cocktail bars", 2], ["Berlin karaoke spots or songs you'd sing there", 2], ["Berlin streets famous for going out", 2], ["Energy drinks or mate sodas", 2],
    ["Things in a smoking area conversation", 1], ["Words for a hangover (any language)", 2], ["Berlin lakes for the day after", 2], ["Breakfast after a rave", 1],
    ["Phrases from a Berlin taxi or Uber ride", 2], ["Things you find in a club cloakroom", 1], ["Berlin party collectives or event series", 3], ["Reasons a party gets shut down", 2],
    ["Berlin festivals", 2], ["Things you do at a Berlin Kiez party", 2], ["Berlin bridges you crossed at sunrise", 3], ["Kreuzberg or Neukölln bars", 2],
    ["Things nobody admits doing at an afterhours", 1], ["Pickup lines for the dance floor", 1],
  ],
  berlintrivia: [
    ["Berlin districts (Bezirke or Ortsteile)", 1], ["Berlin sights", 1], ["Berlin museums", 1], ["Berlin parks", 1],
    ["Berlin train stations (S- or U-Bahn)", 1], ["Berlin S-Bahn ring stations", 3], ["Famous Berliners", 2], ["Berlin Wall facts or places", 2],
    ["Berlin lakes", 2], ["Berlin rivers and canals", 3], ["Berlin bridges", 2], ["Berlin squares (Platz)", 2],
    ["Berlin streets everyone knows", 1], ["Berlin football or sports clubs", 2], ["Berlin airports past and present", 3], ["Berlin palaces and castles", 3],
    ["Berlin churches or cathedrals", 3], ["Berlin theatres and stages", 2], ["Berlin universities", 3], ["Words in Berlin dialect", 2],
    ["Berlin dishes and snacks", 1], ["Berlin department stores and malls", 2], ["Berlin zoos, aquariums or animal places", 3], ["Berlin towers and tall buildings", 2],
    ["Berlin monuments and memorials", 2], ["Things in the Tiergarten", 2], ["Berlin neighborhoods with a Kiez nickname", 3], ["Berlin mayors or politicians", 3],
    ["Events in Berlin history", 2], ["Years that matter in Berlin history", 3], ["Berlin film locations or films set in Berlin", 2], ["Songs about Berlin", 2],
    ["Berlin markets and market halls", 2], ["Berlin cemeteries or famous graves", 3], ["Berlin islands", 3], ["Things on Museum Island", 3],
    ["Berlin embassies or government buildings", 2], ["Berlin public transport companies, lines or ticket types", 2], ["Berlin newspapers, radio or TV stations", 3], ["Berlin breweries or local drinks", 3],
    ["Things at Tempelhofer Feld", 2], ["Berlin sister cities", 3], ["Former East Berlin districts", 2], ["Former West Berlin districts", 2],
    ["Berlin start-ups or companies", 2], ["TV series set in Berlin", 3], ["Places along the East Side Gallery", 3], ["Berlin street names after people", 2],
    ["Berlin forests and hills", 3], ["Things every Berlin tourist photographs", 1],
  ],
  electronic: [
    ["Techno DJs", 1], ["House DJs", 1], ["Trance DJs or producers", 1], ["Breakbeat or breaks artists", 2],
    ["Electronic music genres", 1], ["Techno subgenres", 1], ["Electronic music labels", 2], ["Berlin-based DJs", 1],
    ["DJ gear brands or devices", 2], ["Synthesizers or drum machines", 2], ["Classic rave anthems", 2], ["Trance anthems", 2],
    ["Electronic music festivals", 1], ["Female DJs", 1], ["DJs with one-word names", 1], ["Producer duos or groups", 1],
    ["Daft-Punk-era French touch artists", 3], ["Detroit techno pioneers", 3], ["Chicago house pioneers", 3], ["UK garage or bass artists", 2],
    ["Drum and bass artists", 2], ["Hard techno or schranz DJs", 2], ["Melodic techno DJs", 1], ["Psytrance artists", 3],
    ["Tracks with a city in the title", 2], ["Tracks with a woman's name in the title", 2], ["Things a DJ does in the booth", 1], ["Things on a DJ's rider", 2],
    ["BPM-related words or tempos", 3], ["Music production software (DAWs) and plugins", 2], ["Clubs DJs dream of playing", 1], ["Boiler-Room-famous sets or DJs", 2],
    ["Remixes better than the original", 2], ["Electronic artists who also sing", 2], ["Eurodance hits", 2], ["90s rave artists", 2],
    ["Ibiza clubs", 2], ["Amsterdam Dance Event or Miami Music Week venues", 3], ["DJ tricks or mixing techniques", 2], ["Sounds in a techno track (kick, hat, …)", 1],
    ["Electronic artists who play live sets", 2], ["Record stores or vinyl shops", 3], ["Words shouted at a rave", 1], ["Dance moves at a techno party", 1],
    ["Electronic music radio shows or podcasts", 3], ["Artists with 'DJ' in their name", 2], ["Electronic tracks used in movies or ads", 3], ["Artists similar to Lily Palmer, Ki/Ki or Bad Boombox", 2],
    ["Ambient or downtempo artists", 3], ["Tracks over 140 BPM you'd play", 2],
  ],
  popculture: [
    ["Movies with a car chase", 1], ["Racing movies or series", 2], ["80s movies", 1], ["Netflix series", 1],
    ["Marvel or DC characters", 1], ["Pixar or Disney movies", 1], ["Oscar-winning movies", 2], ["Movie villains", 1],
    ["Famous movie quotes", 2], ["Actors who played a superhero", 1], ["Sitcoms", 1], ["Reality TV shows", 1],
    ["Pop stars known by one name", 1], ["Celebrity couples", 1], ["Movies set in Tokyo or Asia", 2], ["Anime series or films", 2],
    ["Video game characters", 1], ["Racing video games", 2], ["Horror movies", 1], ["Christmas movies", 1],
    ["Movie sequels better than the original", 2], ["Famous movie cars (no brand names needed)", 2], ["James Bond actors, villains or movies", 2], ["Musicals or musical movies", 2],
    ["Rappers", 1], ["Pop songs of the last 5 years", 1], ["Boy bands or girl groups", 1], ["Eurovision acts or songs", 2],
    ["Things in a 90s kid's bedroom", 1], ["TV detectives or cops", 2], ["German TV shows", 2], ["Talk show or late-night hosts", 2],
    ["Celebrities with a famous scandal", 2], ["Famous memes", 1], ["TikTok trends or sounds", 1], ["Movie directors", 2],
    ["Movies with a twist ending", 2], ["Cartoon characters", 1], ["Sci-fi movies or series", 1], ["Vampire or zombie movies and shows", 2],
    ["Famous fictional couples", 1], ["Actors who also make music", 2], ["Fashion brands celebrities wear", 2], ["Stand-up comedians", 2],
    ["Famous YouTubers or streamers", 1], ["Movies based on video games", 3], ["Characters from Friends, The Office or similar", 1], ["Things in a Fast-and-Furious-style movie", 1],
    ["Superhero powers", 1], ["Iconic music videos", 2],
  ],
  partyanimals: [
    ["Cocktails", 1], ["Shots", 1], ["Beer brands", 1], ["Gin or vodka brands", 2],
    ["Drinking games", 1], ["Party games without drinking", 1], ["Things you bring to a house party", 1], ["Things that break at a house party", 1],
    ["Excuses to leave a party early", 1], ["Things people say when they're drunk", 1], ["Hangover cures", 1], ["Pickup lines", 1],
    ["Party themes", 1], ["Costume ideas", 1], ["Things in a mini bar", 1], ["Wine types or grapes", 2],
    ["Rum brands or rum drinks", 2], ["Tequila or mezcal brands and drinks", 3], ["Non-alcoholic drinks at a party", 1], ["Mixers", 1],
    ["Bar tools or glassware", 2], ["Things on a bachelor or bachelorette party", 1], ["Party snacks", 1], ["Songs everyone sings along to", 1],
    ["Places to throw a party", 1], ["Things in a festival backpack", 1], ["Festival camping essentials", 1], ["Things that happen at 4 am", 1],
    ["Dance moves", 1], ["Things you text your ex at night", 1], ["Party guest stereotypes", 1], ["Words for being drunk", 1],
    ["Toasts or cheers in other languages", 2], ["Liqueurs", 2], ["Things in a hen-do or stag-do kit", 2], ["Signs the party is over", 1],
    ["Things you find in the fridge after a party", 1], ["Hot tub or pool party items", 2], ["Champagne or sparkling wine brands", 3], ["Things a bartender hates", 1],
    ["Famous bars or pubs worldwide", 3], ["Beach party essentials", 1], ["Party destinations", 1], ["Things you lie about the next morning", 1],
    ["Karaoke classics", 1], ["Wedding party songs", 1], ["Spritz or highball drinks", 2], ["Beer styles", 2],
    ["Things you shouldn't mix with alcohol", 2], ["Ways to open a bottle without an opener", 2],
  ],
  general: [
    ["Countries in Europe", 1], ["Countries in Asia", 1], ["Capital cities", 1], ["Islands", 1],
    ["Rivers", 2], ["Mountains or mountain ranges", 2], ["US states", 1], ["Cities in Japan or Korea", 2],
    ["Car racing terms", 2], ["Racing circuits or famous races", 3], ["Formula 1 drivers past or present", 2], ["Olympic sports", 1],
    ["Football clubs", 1], ["Football players", 1], ["Tennis players", 2], ["Martial arts", 2],
    ["Animals that are fast", 1], ["Animals in Asia", 2], ["Planets, moons or space objects", 2], ["Chemical elements", 2],
    ["Things with an engine", 1], ["Car parts", 1], ["Things that go fast", 1], ["Inventions of the 20th century", 2],
    ["Famous scientists", 2], ["Famous painters", 2], ["Languages", 1], ["Currencies", 2],
    ["Things in the kitchen", 1], ["Fruits", 1], ["Vegetables", 1], ["Spices or herbs", 1],
    ["Asian dishes", 1], ["Sushi types or ingredients", 2], ["Body parts", 1], ["Bones in the human body", 3],
    ["Things in a hospital", 1], ["Jobs", 1], ["Musical instruments", 1], ["Board games", 1],
    ["Things that are pink", 1], ["Things that glow in the dark", 2], ["Words that rhyme with 'speed'", 1], ["Words starting with 'sin'", 2],
    ["Famous buildings worldwide", 2], ["Wonders of the world (old or new)", 3], ["Dinosaurs", 2], ["Greek or Roman gods", 2],
    ["Car-free things you can ride", 1], ["Things you find on a highway", 1],
  ],
};

export const SEED_CATEGORIES = Object.entries(C).flatMap(([pack, list]) => list.map(([text, diff]) => ({ pack, text, diff })));

export function seedItems(): { kind: Kind; text: string; data: unknown }[] {
  return [
    ...SEED_PACKS.map((p) => ({ kind: "pack" as Kind, text: p.name, data: { key: p.key, blurb: p.blurb, color: p.color } })),
    ...SEED_CATEGORIES.map((c) => ({ kind: "category" as Kind, text: c.text, data: { pack: c.pack, diff: c.diff } })),
  ];
}
