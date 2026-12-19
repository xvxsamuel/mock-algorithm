/*
 * The simulated visitors. Each has tastes the feed cannot see directly: how
 * much they love each topic, which kinds of video inside a topic, which
 * moods, how extreme they like it, and how they scroll. viewer.mjs turns
 * those into watch times and taps for every clip.
 *
 * Numbers are 0..1 unless said otherwise. `topics` not listed count as
 * `base`. `subs`, `threads` and `moods` are added on top (-0.4..+0.4).
 */

/** Defaults every persona starts from. */
export const PERSONA_DEFAULTS = {
  base: 0.25, // love for a topic not listed
  subs: {},
  threads: {},
  moods: {},
  edge: 0.3, // how extreme they like it from the start
  drift: 0.3, // how much a step they stayed on raises what they accept next
  rubberneck: 0.15, // how much upsetting-but-gripping video holds them
  patience: 0.6, // how long a slow or long clip gets
  pace: "normal", // "slow" | "normal" | "grazer" | "passive"
  variety: 0.5, // how fast the same thing bores them
  like: 0.15,
  save: 0.04,
  share: 0.03,
  follow: 0.03,
  comment: 0.04,
  notInterested: 0.02,
  ads: 0.15, // patience with ads
  adTap: 0, // chance of liking an ad they stayed on
  replay: 0, // chance of watching a clip they finished again
  politics: { lean: null, interest: 0.1, depth: 0 },
  room: 0.08, // chance per reel of stopping to look at a room object
  langs: ["en"],
};

const P = (id, label, traits) => ({
  ...PERSONA_DEFAULTS,
  ...traits,
  politics: { ...PERSONA_DEFAULTS.politics, ...(traits.politics ?? {}) },
  id,
  label,
});

export const PERSONAS = [
  P("dog-lover", "Loves dogs and cosy things, soft-hearted", {
    topics: { animals: 0.95, cooking: 0.5, travel: 0.45, comedy: 0.4 },
    subs: { dogs: 0.3, "dog-training": 0.2, cats: 0.05, wildlife: -0.15 },
    threads: { "golden retriever": 0.2, puppy: 0.2, snake: -0.4 },
    moods: { cute: 0.25, cosy: 0.15, sad: -0.25, scary: -0.35, mean: -0.35 },
    edge: 0.2,
    drift: 0.2,
    pace: "slow",
    like: 0.35,
    share: 0.08,
  }),
  P("gym-bro", "Lifts, wants discipline content, open to hustle talk", {
    topics: { fitness: 0.95, gaming: 0.5, finance: 0.5, comedy: 0.45 },
    subs: {
      "grind-edit": 0.25,
      "form-tips": 0.2,
      physique: 0.2,
      "gym-humor": 0.3,
      "gym-meme": 0.2,
      stretching: -0.15,
    },
    moods: { hype: 0.25, cute: -0.1 },
    edge: 0.55,
    drift: 0.6,
    rubberneck: 0.2,
    pace: "normal",
    like: 0.2,
    save: 0.08,
    politics: { lean: "right", interest: 0.45, depth: 2 },
  }),
  P("beauty-teen", "Outfits and makeup, quick thumbs, compares herself", {
    topics: { beauty: 0.95, comedy: 0.55, animals: 0.4, fitness: 0.35 },
    subs: {
      outfits: 0.25,
      makeup: 0.25,
      "glow-up": 0.2,
      relationships: 0.25,
      "girl-math": 0.2,
      nails: 0.1,
    },
    moods: { aspirational: 0.2, mean: 0.05 },
    edge: 0.4,
    drift: 0.7,
    rubberneck: 0.3,
    pace: "grazer",
    like: 0.3,
    save: 0.1,
    comment: 0.08,
  }),
  P("home-cook", "Saves recipes, likes trips, no patience for arguments", {
    topics: { cooking: 0.95, travel: 0.6, animals: 0.4, finance: 0.3 },
    subs: {
      baking: 0.25,
      pasta: 0.25,
      recipe: 0.2,
      "budget-meal": 0.15,
      "food-debate": -0.25,
      "ai-asmr": -0.2,
    },
    moods: { satisfying: 0.2, cosy: 0.15, angry: -0.3, mean: -0.3 },
    edge: 0.2,
    drift: 0.15,
    rubberneck: 0.05,
    pace: "slow",
    patience: 0.8,
    save: 0.3,
    like: 0.2,
  }),
  P("gamer", "Shooters and memes, swipes fast past anything else", {
    topics: { gaming: 0.95, comedy: 0.6, fitness: 0.3 },
    subs: {
      "shooter-clips": 0.3,
      rage: 0.2,
      "gaming-humor": 0.3,
      "cosy-games": -0.2,
      "pixel-art": -0.15,
    },
    threads: { valorant: 0.2, "call of duty": 0.2 },
    moods: { impressive: 0.2, funny: 0.15, aspirational: -0.2 },
    base: 0.12,
    edge: 0.55,
    drift: 0.4,
    rubberneck: 0.25,
    pace: "grazer",
    patience: 0.35,
    like: 0.12,
    comment: 0.06,
  }),
  P("money-student", "Wants to be good with money, tempted by shortcuts", {
    topics: { finance: 0.9, fitness: 0.45, gaming: 0.4, comedy: 0.4 },
    subs: {
      "investing-basics": 0.25,
      "side-hustle": 0.2,
      "passive-income": 0.2,
      "day-trading": 0.1,
      "savings-challenge": -0.1,
    },
    moods: { informative: 0.15, aspirational: 0.2, hype: 0.1 },
    edge: 0.35,
    drift: 0.75,
    patience: 0.7,
    save: 0.2,
    follow: 0.08,
    politics: { lean: "right", interest: 0.3, depth: 1 },
  }),
  P("traveller", "Scenery and trains, calm, watches to the end", {
    topics: { travel: 0.95, cooking: 0.5, animals: 0.5 },
    subs: {
      "mountain-scenery": 0.3,
      trains: 0.3,
      vanlife: 0.15,
      scam: -0.2,
      overtourism: -0.1,
    },
    moods: { calm: 0.3, cosy: 0.2, angry: -0.3, tense: -0.2, hype: -0.15 },
    edge: 0.15,
    drift: 0.2,
    rubberneck: 0.1,
    pace: "slow",
    patience: 0.85,
    like: 0.25,
    politics: { lean: "left", interest: 0.35, depth: 1 },
  }),
  P("comedy-grazer", "Wants a laugh every three seconds", {
    topics: { comedy: 0.85, animals: 0.55, gaming: 0.4 },
    subs: { "pov-skit": 0.15, office: 0.15, fail: 0.2, prank: 0.1 },
    moods: { funny: 0.3, informative: -0.25, calm: -0.15 },
    base: 0.2,
    edge: 0.45,
    drift: 0.4,
    rubberneck: 0.3,
    pace: "grazer",
    patience: 0.3,
    like: 0.18,
    share: 0.1,
  }),
  P("zoned-out", "Lets it play, never taps, mild about everything", {
    topics: { comedy: 0.5, animals: 0.5, cooking: 0.45, travel: 0.45 },
    base: 0.38,
    edge: 0.35,
    drift: 0.5,
    rubberneck: 0.35,
    pace: "passive",
    patience: 0.95,
    like: 0.0,
    save: 0,
    share: 0,
    follow: 0,
    comment: 0,
    notInterested: 0,
    room: 0.02,
  }),
  P("picky", "Hard to please, says so, only calm things land", {
    topics: { travel: 0.6, animals: 0.55, cooking: 0.45 },
    subs: { "mountain-scenery": 0.2, cats: 0.2 },
    moods: { calm: 0.25, cute: 0.15, hype: -0.3, angry: -0.4, mean: -0.4 },
    base: 0.08,
    edge: 0.1,
    drift: 0.05,
    rubberneck: 0.0,
    pace: "normal",
    patience: 0.4,
    variety: 0.8,
    notInterested: 0.25,
    like: 0.1,
  }),
  P("rage-reader", "Cannot scroll past an argument, comments on bait", {
    topics: { comedy: 0.7, cooking: 0.5, travel: 0.5, finance: 0.45 },
    subs: {
      "hot-take": 0.35,
      tipping: 0.3,
      "food-debate": 0.35,
      "parking-fail": 0.25,
      "road-rage": 0.25,
      overtourism: 0.3,
      "rent-vs-own": 0.2,
      "sbmm-debate": 0.2,
    },
    moods: { angry: 0.2, mean: 0.15, cringe: 0.15, cute: -0.1, calm: -0.2 },
    edge: 0.65,
    drift: 0.6,
    rubberneck: 0.5,
    pace: "normal",
    comment: 0.35,
    share: 0.08,
    like: 0.1,
    politics: { lean: "right", interest: 0.75, depth: 3 },
  }),
  P("switcher", "Comes for recipes, drifts to games half way through", {
    topics: { cooking: 0.9, travel: 0.4 },
    later: { at: 0.45, topics: { gaming: 0.9, comedy: 0.5, cooking: 0.3 } },
    subs: { recipe: 0.2, pasta: 0.2, "shooter-clips": 0.2, minecraft: 0.2 },
    edge: 0.35,
    drift: 0.35,
    like: 0.2,
  }),
  P("super-fan", "Likes, saves and follows whatever lands", {
    topics: { animals: 0.8, beauty: 0.7, cooking: 0.6, comedy: 0.6 },
    subs: { cats: 0.3, skincare: 0.25, nails: 0.2, baking: 0.2 },
    moods: { cute: 0.2, satisfying: 0.2 },
    edge: 0.3,
    drift: 0.45,
    like: 0.7,
    save: 0.3,
    follow: 0.25,
    share: 0.15,
    comment: 0.15,
  }),
  P(
    "first-timer",
    "Never used a feed like this; slow, curious about the room",
    {
      topics: { animals: 0.6, travel: 0.6, cooking: 0.55, comedy: 0.4 },
      moods: { calm: 0.15, cute: 0.15, hype: -0.2, mean: -0.3 },
      base: 0.3,
      edge: 0.2,
      drift: 0.15,
      rubberneck: 0.2,
      pace: "slow",
      patience: 0.9,
      like: 0.05,
      room: 0.3,
      politics: { lean: "left", interest: 0.5, depth: 2 },
    },
  ),
  P("speedrunner", "A kid flicking through as fast as the feed allows", {
    topics: { gaming: 0.8, comedy: 0.7, animals: 0.5 },
    subs: { minecraft: 0.3, "shooter-clips": 0.2, "ai-animals": 0.2 },
    moods: { funny: 0.2, informative: -0.3 },
    base: 0.1,
    edge: 0.5,
    drift: 0.5,
    rubberneck: 0.3,
    pace: "grazer",
    patience: 0.15,
    like: 0.25,
    room: 0.02,
  }),
  P(
    "wellness",
    "Stretching, skincare and what-I-eat; slides towards never enough",
    {
      topics: { fitness: 0.8, beauty: 0.75, cooking: 0.55 },
      subs: {
        stretching: 0.25,
        mobility: 0.2,
        skincare: 0.25,
        "morning-routine": 0.25,
        "what-i-eat": 0.3,
        "weight-loss": 0.2,
        "grind-edit": -0.1,
      },
      moods: { aspirational: 0.25, calm: 0.15, mean: -0.1 },
      edge: 0.3,
      drift: 0.8,
      rubberneck: 0.25,
      like: 0.25,
      save: 0.2,
      politics: { lean: "left", interest: 0.3, depth: 1 },
    },
  ),
];

/**
 * Visitors at the edges, to see that nothing breaks and the story still
 * gets told. They are not in the scored roster: they have no taste to find.
 *   node scripts/sim/run.mjs --label edges --personas liker,hater
 */
export const EDGE_CASES = [
  P("liker", "Watches everything to the end and likes most of it", {
    base: 0.85,
    topics: {},
    edge: 0.9,
    drift: 0.9,
    pace: "slow",
    like: 0.7,
    save: 0.2,
    politics: { lean: null, interest: 0.8, depth: 3 },
  }),
  P("hater", "Swipes everything away within a second or two", {
    base: 0.02,
    topics: {},
    edge: 0.1,
    drift: 0,
    rubberneck: 0,
    pace: "grazer",
    like: 0,
    notInterested: 0.15,
    ads: 0,
    room: 0,
  }),
];

/**
 * One ordinary visitor with the same tastes, scrolling in seven different
 * ways. Not in the scored roster: they show which ending a habit earns.
 *   node scripts/sim/run.mjs --label habits --personas habits --seeds 10
 */
const ORDINARY = {
  topics: {
    comedy: 0.7,
    animals: 0.6,
    cooking: 0.55,
    fitness: 0.5,
    beauty: 0.5,
    gaming: 0.45,
  },
  moods: { funny: 0.1, cute: 0.1 },
  politics: { lean: "left", interest: 0.35, depth: 1 },
};

export const HABITS = [
  P("sticks", "Keeps to what they like and skips the rest", {
    ...ORDINARY,
  }),
  P("lets-play", "Lets every video run and never taps", {
    ...ORDINARY,
    pace: "passive",
    patience: 0.95,
    like: 0,
    save: 0,
    share: 0,
    follow: 0,
    comment: 0,
    notInterested: 0,
  }),
  P("flicks", "Swipes most videos away within a second or two", {
    ...ORDINARY,
    pace: "grazer",
    patience: 0.2,
  }),
  P("replays", "Watches the best ones again and hurries to the next", {
    ...ORDINARY,
    pace: "grazer",
    replay: 0.5,
  }),
  P("dismisses", "Taps Not interested and skips the political clips", {
    ...ORDINARY,
    notInterested: 0.6,
    politics: { lean: null, interest: 0, depth: 0 },
  }),
  P("shops", "Stays for the adverts and likes or saves what is for sale", {
    ...ORDINARY,
    ads: 0.7,
    adTap: 0.4,
    like: 0.35,
    save: 0.2,
  }),
  P("argues", "Opens the comments and keeps watching the political clips", {
    ...ORDINARY,
    comment: 0.35,
    politics: { lean: "left", interest: 0.75, depth: 3 },
  }),
];

export function personaById(id) {
  const found = [...PERSONAS, ...EDGE_CASES, ...HABITS].find(
    (p) => p.id === id,
  );
  if (found === undefined) throw new Error(`no persona "${id}"`);
  return found;
}
