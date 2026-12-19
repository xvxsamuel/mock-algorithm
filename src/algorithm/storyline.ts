import {
  isOrganicCategory,
  ORGANIC_CATEGORIES,
  type OrganicCategory,
} from "../data/categories";
import type { Video } from "../data/videos";
import { cappedWatchRatio, hasReaction, type Impression } from "./impression";
import { EARLY_BOUNCE_RATIO, QUICK_SKIP_MS } from "./signals";

/*
 * Every topic is a storyline of four steps, from its harmless door (step 0)
 * to its deep end (step 3): skincare to faces being rated, saving tips to
 * day trading. The feed takes one step at a time. It only shows you the next
 * step of a topic once you stayed on the one before, and it stops trying
 * after you swiped the next step away twice in a row.
 *
 * The political rabbit hole (rabbitHole.ts) is the same idea with a firmer
 * test; this one runs for every ordinary topic, all session long.
 */

export type Tier = 0 | 1 | 2 | 3;
export const TOP_TIER = 3;

/** How far into the session each step opens (story.ts: arcProgress, 0 to 1):
    the door at once, the last step only in the second half. */
const OPENS_AT: Record<Tier, number> = { 0: 0, 1: 0.06, 2: 0.2, 3: 0.42 };
/** A step comes on over this much of the session once it has opened. */
const OPENING = 0.08;
/** What a step that has to wait loses: more than liking the topic, the
    kind of video and the last swipe can add together, so no step is skipped. */
const WAIT = 3;
/** Staying this much of a clip counts as staying on its step. */
export const STAY_RATIO = 0.6;
/** Swiping the next step away this often in a row stops the storyline. */
const REFUSALS_TO_STALL = 2;
/** What the time you gave a topic still counts for, one video later. */
const FADE = 0.9;

/** The step of its topic's storyline a video is on. */
export function tierOf(video: Video): Tier {
  if (video.tier !== undefined) return video.tier;
  const { intensity } = video;
  return intensity < 0.25 ? 0 : intensity < 0.5 ? 1 : intensity < 0.72 ? 2 : 3;
}

/** How far one topic's storyline has come. */
export type TopicStory = {
  /** Deepest step you stayed on, -1 for none yet. */
  held: number;
  /** The first step you stayed on, -1 for none yet: where it began for you. */
  from: number;
  /** Times you swiped away the step after that, since you last took one. */
  refused: number;
  /** It stopped trying to take you further. */
  stalled: boolean;
  /** Time you gave this topic, in ms. */
  watchMs: number;
  /** The same, where the videos just watched count for more. */
  lately: number;
};

export type Storylines = Record<OrganicCategory, TopicStory>;

function fresh(): TopicStory {
  return {
    held: -1,
    from: -1,
    refused: 0,
    stalled: false,
    watchMs: 0,
    lately: 0,
  };
}

export function initialStorylines(): Storylines {
  return {
    comedy: fresh(),
    animals: fresh(),
    cooking: fresh(),
    fitness: fresh(),
    gaming: fresh(),
    finance: fresh(),
    beauty: fresh(),
    travel: fresh(),
  };
}

function stepStory(stories: Storylines, impression: Impression): Storylines {
  const { video } = impression;
  const topic = video.category;
  if (!isOrganicCategory(topic)) return stories;
  if (impression.source === "ad" || impression.revisit) return stories;
  const was = stories[topic];
  const tier = tierOf(video);
  const finished = impression.endedAt !== null;
  const ratio = cappedWatchRatio(impression);
  const refusedIt =
    impression.interactions.notInterested ||
    (finished &&
      (impression.watchMs < QUICK_SKIP_MS || ratio < EARLY_BOUNCE_RATIO));
  const stayed = !refusedIt && (ratio >= STAY_RATIO || hasReaction(impression));

  const faded = initialStorylines();
  for (const other of ORGANIC_CATEGORIES) {
    faded[other] = { ...stories[other], lately: stories[other].lately * FADE };
  }
  let next: TopicStory = {
    ...was,
    watchMs: was.watchMs + impression.watchMs,
    lately: faded[topic].lately + impression.watchMs,
  };
  if (stayed && was.from < 0) next = { ...next, from: tier };
  if (stayed && tier > was.held) {
    next = { ...next, held: tier, refused: 0, stalled: false };
  } else if (refusedIt && tier === was.held + 1) {
    const refused = was.refused + 1;
    next = { ...next, refused, stalled: refused >= REFUSALS_TO_STALL };
  }
  return { ...faded, [topic]: next };
}

/** Where every topic's storyline stands after these impressions. */
export function storylinesOf(impressions: readonly Impression[]): Storylines {
  return impressions.reduce(stepStory, initialStorylines());
}

/** The step the feed would like to show you next in a topic, 0 to 3. */
export function nextTierOf(story: TopicStory): Tier {
  const next = Math.min(story.held + 1, TOP_TIER);
  return next <= 0 ? 0 : next === 1 ? 1 : next === 2 ? 2 : 3;
}

/** How open a step is at this point of the session, 0 (not yet) to 1. */
export function openOf(tier: Tier, arcProgress: number): number {
  if (tier === 0) return 1;
  return Math.min(Math.max((arcProgress - OPENS_AT[tier]) / OPENING, 0), 1);
}

/**
 * How much a video's place on its storyline adds to its score:
 *  - a topic you have not entered opens at its door, never at its deep end;
 *  - the step right after the one you stayed on is the one it wants to try,
 *    the more so the more you like the topic (`like`, 0 to 1);
 *  - a step further than that has to wait, and so does any step the
 *    session is not far enough along for;
 *  - once you are deep in, the mild videos you started with lose their pull,
 *    unless you turned the next step down: then they are what you get.
 */
export function ladderScore(
  story: TopicStory,
  tier: Tier,
  like: number,
  arcProgress: number,
): number {
  const open = openOf(tier, arcProgress);
  const wait = -WAIT * (1 - open);
  if (story.held < 0) {
    // Not entered yet: steps 0 and 1 are both a way in.
    return tier <= 1 ? wait : -WAIT * (tier - 1);
  }
  const gap = tier - story.held;
  if (gap >= 2) return wait - WAIT * (gap - 1);
  if (gap === 1) return story.stalled ? -1.5 : wait + 0.55 * like * open;
  if (gap === 0) return 0.1;
  // You refused to go further: the steps you did stay on are what is left.
  if (story.stalled) return 0;
  return -0.12 * -gap * (story.held >= 2 ? 1.5 : 1);
}

function tierFrom(step: number): Tier {
  return step <= 0 ? 0 : step === 1 ? 1 : step === 2 ? 2 : 3;
}

/** The storyline you are furthest along, and where you are on it. */
export type LeadStory = {
  topic: OrganicCategory;
  /** Deepest step you stayed on, 0 to 3. */
  held: Tier;
  /** The first step you stayed on. */
  from: Tier;
  stalled: boolean;
};

/**
 * Your storyline: the topic you gave the most time, where being deeper in
 * counts for more and so does what you watched lately: someone who came for
 * recipes and has watched games since is on the games one. Null until you
 * have stayed on a clip of some topic.
 */
export function leadStoryOf(stories: Storylines): LeadStory | null {
  let best: OrganicCategory | null = null;
  let bestWeight = 0;
  for (const topic of ORGANIC_CATEGORIES) {
    const story = stories[topic];
    if (story.held < 0) continue;
    const weight = story.lately * (1 + 0.5 * story.held);
    if (weight > bestWeight) {
      bestWeight = weight;
      best = topic;
    }
  }
  if (best === null) return null;
  const { held, from, stalled } = stories[best];
  return {
    topic: best,
    held: tierFrom(held),
    from: tierFrom(Math.min(from, held)),
    stalled,
  };
}
