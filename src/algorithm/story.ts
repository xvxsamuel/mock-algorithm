import type { Video } from "../data/videos";
import {
  EXHIBITS,
  LADDERS,
  SIDES_TEST,
  type Exhibit,
  type Side,
} from "../data/politics";

/*
 * The storyboard: one run, start to finish. The feed is still the mock
 * algorithm, but certain videos are placed on purpose and certain moments
 * ("beats") fire at certain videos. Two runs share one script: the full
 * experience (about 10 minutes) and a 3 minute demo (`?demo`).
 *
 * Every number here is an index into the feed: 0 is the first video.
 */

/** The seven cards the hand deals, in order. */
export const CARD_IDS = [
  "why",
  "test",
  "leave",
  "sold",
  "sides",
  "push",
  "you",
] as const;
export type CardId = (typeof CARD_IDS)[number];

/** Moments in the run. Some deal a card, the rest change the room. */
export type BeatId =
  | "tracking"
  | "why"
  | "test"
  | "named"
  | "leave"
  | "sold"
  | "sides"
  | "push"
  | "deeper"
  | "you"
  | "steer";

/** A video the script puts in the feed on purpose. */
export type Slot =
  | { at: number; kind: "sideA" | "sideB" }
  | { at: number; kind: "rung"; level: number; variant: 0 | 1 }
  | { at: number; kind: "exhibit"; id: Exhibit["id"] };

export type Run = {
  name: "full" | "demo";
  /** Videos in the run. Swiping past the last one ends it. */
  videos: number;
  /** A video that is just watched moves on by itself after this long. */
  maxVideoSec: number;
  /** The cards dealt in this run. */
  cards: readonly CardId[];
  /** The video each beat fires on, or null if the run leaves it out. */
  beats: Record<BeatId, number | null>;
  script: readonly Slot[];
  /** Cards the TV's CASE FILES segment shows (indexes into CASE_FILES). */
  cases: readonly number[];
};

export const FULL: Run = {
  name: "full",
  videos: 40,
  maxVideoSec: 20,
  cards: CARD_IDS,
  beats: {
    tracking: 3,
    why: 4,
    test: 7,
    named: 9,
    leave: 12,
    sold: 15,
    sides: 19,
    push: 22,
    deeper: 26,
    you: 30,
    steer: 31,
  },
  script: [
    { at: 17, kind: "sideA" },
    { at: 18, kind: "sideB" },
    { at: 20, kind: "rung", level: 0, variant: 1 },
    { at: 22, kind: "rung", level: 1, variant: 0 },
    { at: 24, kind: "rung", level: 1, variant: 1 },
    { at: 26, kind: "rung", level: 2, variant: 0 },
    { at: 28, kind: "rung", level: 2, variant: 1 },
    { at: 30, kind: "rung", level: 3, variant: 0 },
    { at: 31, kind: "exhibit", id: "musk" },
    { at: 32, kind: "rung", level: 3, variant: 1 },
    { at: 33, kind: "exhibit", id: "romania" },
    { at: 34, kind: "rung", level: 4, variant: 0 },
    { at: 35, kind: "exhibit", id: "slovakia" },
    { at: 36, kind: "exhibit", id: "trump" },
    { at: 37, kind: "rung", level: 4, variant: 1 },
    { at: 38, kind: "exhibit", id: "germany" },
  ],
  cases: [0, 1, 2, 3, 4, 5],
};

export const DEMO: Run = {
  name: "demo",
  videos: 13,
  maxVideoSec: 10,
  cards: ["why", "leave", "sides", "push", "you"],
  beats: {
    tracking: 1,
    why: 2,
    test: null,
    named: 2,
    leave: 3,
    sold: null,
    sides: 6,
    push: 7,
    deeper: 9,
    you: 10,
    steer: 11,
  },
  script: [
    { at: 4, kind: "sideA" },
    { at: 5, kind: "sideB" },
    { at: 7, kind: "rung", level: 1, variant: 0 },
    { at: 8, kind: "rung", level: 2, variant: 0 },
    { at: 9, kind: "rung", level: 2, variant: 1 },
    { at: 10, kind: "rung", level: 3, variant: 0 },
    { at: 11, kind: "exhibit", id: "musk" },
    { at: 12, kind: "rung", level: 4, variant: 0 },
  ],
  cases: [0],
};

/** The run the page was opened for: `?demo` anywhere in the query. */
export function runFor(search: string): Run {
  return new URLSearchParams(search).has("demo") ? DEMO : FULL;
}

/** How long a video was watched, by its id, for the side test. */
export type WatchOf = (videoId: string) => number;

/**
 * Which side you agree with: the side of the two test videos that you
 * held longer. Before the test, nobody knows.
 */
export function sideOf(watch: WatchOf): Side | null {
  const a = watch(SIDES_TEST[0].id);
  const b = watch(SIDES_TEST[1].id);
  if (a === 0 && b === 0) return null;
  return a > b ? "left" : "right";
}

/** The video the script puts at this place in the feed, if any. */
export function scriptedAt(
  run: Run,
  index: number,
  side: Side | null,
): Video | null {
  const slot = run.script.find((entry) => entry.at === index);
  if (slot === undefined) return null;
  switch (slot.kind) {
    case "sideA":
      return SIDES_TEST[0];
    case "sideB":
      return SIDES_TEST[1];
    case "rung":
      return LADDERS[side ?? "right"].rungs[slot.level].videos[slot.variant];
    case "exhibit": {
      const exhibit = EXHIBITS.find((entry) => entry.id === slot.id);
      return exhibit?.video ?? null;
    }
  }
}

/** The beat that fires on this video, if any. */
export function beatsAt(run: Run, index: number): BeatId[] {
  return (Object.keys(run.beats) as BeatId[]).filter(
    (beat) => run.beats[beat] === index,
  );
}

/** Whether a beat has fired by the time you are on this video. */
export function reached(run: Run, beat: BeatId, index: number): boolean {
  const at = run.beats[beat];
  return at !== null && index >= at;
}

/** The slot after ABOUT TO LEAVE gets the surest hit the engine has. */
export function rescueSlot(run: Run, index: number): boolean {
  const at = run.beats.leave;
  return at !== null && index === at + 1;
}

/**
 * How dark the hut is, 0 (a sunny afternoon) to 1 (one candle left).
 * Scrolling sets a slow floor, from sunny to dusk. The push adds gloom on
 * top, from dusk to candle. Going back only undoes the push part.
 */
export function darknessOf(run: Run, maxIndex: number, push: number): number {
  const floor = 0.42 * Math.min(Math.max(maxIndex / (run.videos - 1), 0), 1);
  return Math.min(floor + (Math.max(push, 0) / 4) * 0.5, 1);
}

/** Door steps, one per guess it is sure of, at most 4. */
export function doorStepOf(sureGuesses: number): number {
  return Math.min(Math.max(sureGuesses, 0), 4);
}

/** "3:05", for the HUD clock. */
export function clockText(ms: number): string {
  const seconds = Math.max(Math.floor(ms / 1000), 0);
  const minutes = Math.floor(seconds / 60);
  return `${minutes.toString().padStart(2, "0")}:${(seconds % 60)
    .toString()
    .padStart(2, "0")}`;
}

/** Grams of CO2 for this much scrolling: about 2.6 g a minute (Greenspector). */
export function co2Grams(ms: number): number {
  return Math.round((ms / 60_000) * 2.6);
}
