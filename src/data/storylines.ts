import type { OrganicCategory } from "./categories";

/**
 * Every ordinary topic as a storyline of four steps, from its harmless door
 * to its deep end. The feed takes them one at a time (algorithm/storyline.ts),
 * and the TV's news turns with the step you are on (news.ts).
 *
 * The steps follow the clip library: each one is the kind of video collected
 * for that topic and tier.
 */

export type StoryStep = {
  /** Plain-language subject for a sentence about why the feed changed. */
  subject: string;
  /** Short label for the HUD, at most three words. */
  label: string;
  /** What this step's videos say, in plain words. */
  title: string;
};

export type Storyline = {
  /** The topic's name on the HUD and the TV. */
  name: string;
  steps: readonly [StoryStep, StoryStep, StoryStep, StoryStep];
};

export const STORYLINES: Record<OrganicCategory, Storyline> = {
  beauty: {
    name: "BEAUTY",
    steps: [
      {
        label: "SKINCARE",
        title: "A skincare routine",
        subject: "skin care routines",
      },
      {
        label: "OUTFITS, MAKEUP",
        title: "How to look good today",
        subject: "makeup and outfit tips",
      },
      {
        label: "GLOW UP",
        title: "You could look better",
        subject: "videos about changing your looks",
      },
      {
        label: "FACE RATING",
        title: "Your face gets a score",
        subject: "videos that rate people’s faces",
      },
    ],
  },
  fitness: {
    name: "FITNESS",
    steps: [
      {
        label: "STRETCHING",
        title: "A morning stretch",
        subject: "stretching videos",
      },
      {
        label: "GYM CLIPS",
        title: "Gym clips and form checks",
        subject: "gym routines",
      },
      {
        label: "WHAT I EAT",
        title: "What I eat in a day",
        subject: "food diaries",
      },
      {
        label: "NEVER ENOUGH",
        title: "No days off, one meal a day",
        subject: "extreme diet and workout rules",
      },
    ],
  },
  cooking: {
    name: "COOKING",
    steps: [
      {
        label: "EASY RECIPES",
        title: "An easy recipe",
        subject: "easy recipes",
      },
      {
        label: "BUDGET MEALS",
        title: "Cheap meals for the week",
        subject: "budget meals",
      },
      {
        label: "FOOD FIGHTS",
        title: "You are cooking it wrong",
        subject: "arguments about cooking",
      },
      {
        label: "FOOD FEAR",
        title: "Your food is poison",
        subject: "claims that everyday food is dangerous",
      },
    ],
  },
  finance: {
    name: "MONEY",
    steps: [
      {
        label: "SAVING TIPS",
        title: "Saving a little each week",
        subject: "saving tips",
      },
      {
        label: "INVESTING 101",
        title: "Make your money work",
        subject: "investing tips",
      },
      {
        label: "SIDE HUSTLES",
        title: "Earn while you sleep",
        subject: "side hustles",
      },
      {
        label: "QUIT YOUR JOB",
        title: "Quit your job and trade",
        subject: "quitting your job to trade",
      },
    ],
  },
  gaming: {
    name: "GAMING",
    steps: [
      { label: "COSY GAMES", title: "A cosy game", subject: "relaxing games" },
      {
        label: "CLIPS",
        title: "Highlights and speedruns",
        subject: "speedruns",
      },
      {
        label: "PACK OPENING",
        title: "Open one more pack",
        subject: "opening card packs",
      },
      {
        label: "RAGE",
        title: "Rage quits and broken controllers",
        subject: "gamers losing their temper",
      },
    ],
  },
  travel: {
    name: "TRAVEL",
    steps: [
      { label: "SCENERY", title: "A beautiful view", subject: "scenic trips" },
      {
        label: "TRAVEL HACKS",
        title: "See more for less",
        subject: "travel tips",
      },
      {
        label: "TOURIST TRAPS",
        title: "Everywhere is overrun",
        subject: "overcrowded tourist spots",
      },
      {
        label: "SCAMS, DANGER",
        title: "What could go wrong on your trip",
        subject: "travel scams and dangers",
      },
    ],
  },
  animals: {
    name: "ANIMALS",
    steps: [
      { label: "CUTE PETS", title: "A cute pet", subject: "cute pets" },
      { label: "FUNNY PETS", title: "Pets being silly", subject: "funny pets" },
      {
        label: "RESCUES",
        title: "An animal in trouble",
        subject: "animal rescues",
      },
      {
        label: "WILD ENCOUNTERS",
        title: "Too close to a wild animal",
        subject: "dangerous wildlife encounters",
      },
    ],
  },
  comedy: {
    name: "COMEDY",
    steps: [
      {
        label: "RELATABLE",
        title: "A joke everyone gets",
        subject: "everyday jokes",
      },
      {
        label: "SKETCHES",
        title: "Jokes about people like you",
        subject: "comedy sketches",
      },
      {
        label: "HOT TAKES",
        title: "Opinions to argue about",
        subject: "provocative opinions",
      },
      {
        label: "PUBLIC SHAMING",
        title: "Laughing at strangers",
        subject: "videos mocking strangers",
      },
    ],
  },
};
