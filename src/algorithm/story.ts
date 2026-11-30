import type { Video } from "../data/videos";
import { LADDERS, SIDES_TEST, type Side } from "../data/politics";

/*
 * The storyboard: one run, start to finish. The feed is still the mock
 * algorithm, but certain videos are placed on purpose and certain moments
 * ("beats") fire at certain videos. Two runs share one script: the full
 * experience (about 10 minutes) and a 3 minute demo (`?demo`).
 *
 * Every number here is a story step. A step is one new video, but the
 * story never moves faster than one step per `stepMs` of watching: skip
 * through quickly and the feed keeps going while the story waits. So the
 * 10 and 3 minutes are roughly how long the whole arc takes, not caps.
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
  | { at: number; kind: "rung"; level: number; variant: 0 | 1 };

export type Run = {
  name: "full" | "demo";
  /** Videos in the run. Swiping past the last one ends it. */
  videos: number;
  /** A video that is just watched moves on by itself after this long. */
  maxVideoSec: number;
  /** The story moves at most one step per this much watching. */
  stepMs: number;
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
  stepMs: 15_000,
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
    { at: 32, kind: "rung", level: 3, variant: 1 },
    { at: 34, kind: "rung", level: 4, variant: 0 },
    { at: 37, kind: "rung", level: 4, variant: 1 },
  ],
  cases: [0, 1, 2, 3, 4, 5],
};

export const DEMO: Run = {
  name: "demo",
  videos: 14,
  maxVideoSec: 14,
  stepMs: 12_500,
  cards: ["why", "leave", "sides", "push", "you"],
  beats: {
    tracking: 1,
    why: 3,
    test: null,
    named: 4,
    leave: 5,
    sold: null,
    sides: 8,
    push: 9,
    deeper: 10,
    you: 12,
    steer: 13,
  },
  script: [
    { at: 6, kind: "sideA" },
    { at: 7, kind: "sideB" },
    { at: 9, kind: "rung", level: 1, variant: 0 },
    { at: 10, kind: "rung", level: 2, variant: 0 },
    { at: 11, kind: "rung", level: 3, variant: 0 },
    { at: 13, kind: "rung", level: 4, variant: 0 },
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

/**
 * How far the story has got: one step per new video you reach, but never
 * more than one step per `run.stepMs` of watching.
 */
export function storyStep(
  run: Run,
  newVideos: number,
  watchedMs: number,
): number {
  return Math.max(Math.min(newVideos, Math.floor(watchedMs / run.stepMs)), 0);
}

function slotVideo(slot: Slot, side: Side | null): Video | null {
  switch (slot.kind) {
    case "sideA":
      return SIDES_TEST[0];
    case "sideB":
      return SIDES_TEST[1];
    case "rung":
      return LADDERS[side ?? "right"].rungs[slot.level].videos[slot.variant];
  }
}

/**
 * The scripted video to put in next, if one is due: the first slot the
 * story has reached whose video is not in the feed yet. If the story is
 * waiting, so is the script.
 */
export function scriptedNext(
  run: Run,
  step: number,
  side: Side | null,
  placed: (videoId: string) => boolean,
): Video | null {
  for (const slot of run.script) {
    if (slot.at > step + 1) return null;
    const video = slotVideo(slot, side);
    if (video !== null && !placed(video.id)) return video;
  }
  return null;
}

/** The beats that have fired by this step. */
export function beatsBy(run: Run, step: number): BeatId[] {
  return (Object.keys(run.beats) as BeatId[]).filter((beat) =>
    reached(run, beat, step),
  );
}

/** Whether a beat has fired by this step. */
export function reached(run: Run, beat: BeatId, step: number): boolean {
  const at = run.beats[beat];
  return at !== null && step >= at;
}

/** Right after ABOUT TO LEAVE comes the surest hit the engine has. */
export function rescueDueAt(run: Run, step: number): boolean {
  return run.beats.leave !== null && step === run.beats.leave;
}

/**
 * How dark the hut is, 0 (a sunny afternoon) to 1 (one candle left).
 * Scrolling sets a slow floor, from sunny to dusk, that barely moves at
 * first and gathers pace later. The push adds gloom on top, from dusk to
 * candle, but only as fast as the scrolling allows, so an early push never
 * drops the room into the dark at once. Going back only undoes the push
 * part.
 */
export function darknessOf(run: Run, step: number, push: number): number {
  const through = Math.min(Math.max(step / (run.videos - 1), 0), 1);
  const floor = 0.42 * through ** 1.6;
  const pushed = 0.5 * (Math.max(push, 0) / 4) ** 1.3;
  return Math.min(floor + pushed * Math.min(through * 1.4, 1), 1);
}

/** How far the TV has come towards you after each push step: a little at
    first, more each time, and all the way at the last. */
const TV_STEPS = [0.1, 0.25, 0.45, 0.7, 1] as const;

/**
 * How far the TV has been shoved from its corner towards you, 0 to 1, for
 * the highest push step you have reached (-1 before the push). It only
 * ever comes closer: the push level never goes back down.
 */
export function tvShareOf(push: number): number {
  if (push < 0) return 0;
  return TV_STEPS[Math.min(push, TV_STEPS.length - 1)];
}

/** How much of the candle is left: all of it at first, none at the end. */
export function candleOf(run: Run, step: number, ended: boolean): number {
  if (ended) return 0;
  return Math.min(Math.max(1 - step / run.videos, 0.04), 1);
}

/** How sure it is about you during discovery: 1 when it names you. */
export function confidenceOf(run: Run, pace: number): number {
  const named = run.beats.named ?? run.beats.why ?? 1;
  return Math.min(Math.max(pace / Math.max(named, 1), 0), 1);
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
