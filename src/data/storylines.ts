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
      { label: "SKINCARE", title: "A skincare routine" },
      { label: "OUTFITS, MAKEUP", title: "How to look good today" },
      { label: "GLOW UP", title: "You could look better" },
      { label: "FACE RATING", title: "Your face gets a score" },
    ],
  },
  fitness: {
    name: "FITNESS",
    steps: [
      { label: "STRETCHING", title: "A morning stretch" },
      { label: "GYM CLIPS", title: "Gym clips and form checks" },
      { label: "WHAT I EAT", title: "What I eat in a day" },
      { label: "NEVER ENOUGH", title: "No days off, one meal a day" },
    ],
  },
  cooking: {
    name: "COOKING",
    steps: [
      { label: "EASY RECIPES", title: "An easy recipe" },
      { label: "BUDGET MEALS", title: "Cheap meals for the week" },
      { label: "FOOD FIGHTS", title: "You are cooking it wrong" },
      { label: "FOOD FEAR", title: "Your food is poison" },
    ],
  },
  finance: {
    name: "MONEY",
    steps: [
      { label: "SAVING TIPS", title: "Saving a little each week" },
      { label: "INVESTING 101", title: "Make your money work" },
      { label: "SIDE HUSTLES", title: "Earn while you sleep" },
      { label: "QUIT YOUR JOB", title: "Quit your job and trade" },
    ],
  },
  gaming: {
    name: "GAMING",
    steps: [
      { label: "COSY GAMES", title: "A cosy game" },
      { label: "CLIPS", title: "Highlights and speedruns" },
      { label: "PACK OPENING", title: "Open one more pack" },
      { label: "RAGE", title: "Rage quits and broken controllers" },
    ],
  },
  travel: {
    name: "TRAVEL",
    steps: [
      { label: "SCENERY", title: "A beautiful view" },
      { label: "TRAVEL HACKS", title: "See more for less" },
      { label: "TOURIST TRAPS", title: "Everywhere is overrun" },
      { label: "SCAMS, DANGER", title: "What could go wrong on your trip" },
    ],
  },
  animals: {
    name: "ANIMALS",
    steps: [
      { label: "CUTE PETS", title: "A cute pet" },
      { label: "FUNNY PETS", title: "Pets being silly" },
      { label: "RESCUES", title: "An animal in trouble" },
      { label: "WILD ENCOUNTERS", title: "Too close to a wild animal" },
    ],
  },
  comedy: {
    name: "COMEDY",
    steps: [
      { label: "RELATABLE", title: "A joke everyone gets" },
      { label: "SKETCHES", title: "Jokes about people like you" },
      { label: "HOT TAKES", title: "Opinions to argue about" },
      { label: "PUBLIC SHAMING", title: "Laughing at strangers" },
    ],
  },
};
