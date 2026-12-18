import {
  cappedWatchRatio,
  hasReaction,
  relativeWatchRatio,
  type Impression,
} from "./impression";

export type SignalCode =
  | "QUICK_SKIP"
  | "WATCH"
  | "LOOP"
  | "PAUSE"
  | "REVISIT"
  | "LIKE"
  | "COMMENTS_OPEN"
  | "COMMENT"
  | "SHARE"
  | "SAVE"
  | "FOLLOW"
  | "NOT_INTERESTED";

export type SignalLayer =
  "fast_and_slow" | "fast_only" | "negative_skip" | "negative_ni";

/** A single thing the algorithm learns from an impression. */
export type Signal = {
  code: SignalCode;
  /** Short human-readable version, e.g. "WATCH 83%". */
  label: string;
  /** How much this moves interest in the video's topic. */
  topic: number;
  /** How much this moves interest in the video's creator. */
  creator: number;
  /** How much this moves interest in the video's sound. */
  sound: number;
  /** Which profile memory layer consumes this signal. */
  layer: SignalLayer;
};

/** Swiping away faster than this counts as a quick skip. */
export const QUICK_SKIP_MS = 2000;
/** Gone within this time, before most of the clip: a glance. It did not hold. */
export const GLANCE_MS = 3200;
/** A glance is a clip left before this share of it played. */
const GLANCE_RATIO = 0.6;
/** Leaving before this share of a clip counts as an early bounce. */
export const EARLY_BOUNCE_RATIO = 0.2;
/** Watching at least this share counts as a completion. */
export const COMPLETION_RATIO = 0.9;
/** Watching past 1.25x duration counts as a genuine rewatch loop. */
export const REWATCH_RATIO = 1.25;

/** The feed moved on from it by itself, and you did nothing while it played. */
export function endedByItself(impression: Impression): boolean {
  return (
    impression.endedAt !== null &&
    impression.kinematics.exitMode === "auto" &&
    !hasReaction(impression)
  );
}

/** After this many videos in a row that ended by themselves, the next ones
    count as left running. */
export const PASSIVE_AFTER = 2;

/**
 * Turns raw behaviour into weighted signals aligned with short-form multi-task
 * ranking: length-normalized dwell, true rewatches (1.25x+), shares (+1.65)
 * and saves (+1.35) outweigh likes (+0.75); fast skips and Not Interested
 * apply separate negative memory penalties.
 *
 * A watch counts for what it took: half a clip is worth a third of a whole
 * one, and three seconds of a six-second clip is a glance and not "50%
 * watched". A clip watched to its end with no swipe is a full watch, unless
 * nobody has swiped for several videos: then the feed is just running.
 */
export function readSignals(
  impression: Impression,
  /** Nobody has swiped for several videos (profile.ts: passiveRun). */
  passive = false,
): Signal[] {
  const { interactions } = impression;
  const rRaw = cappedWatchRatio(impression);
  const rRel = relativeWatchRatio(impression);
  const signals: Signal[] = [];
  const leftRunning = passive && endedByItself(impression);

  if (impression.endedAt !== null && impression.watchMs < 1000) {
    signals.push({
      code: "QUICK_SKIP",
      label: `QUICK_SKIP ${(impression.watchMs / 1000).toFixed(1)}s`,
      topic: -0.65,
      creator: -0.18,
      sound: -0.12,
      layer: "negative_skip",
    });
  } else if (
    impression.endedAt !== null &&
    impression.watchMs < QUICK_SKIP_MS
  ) {
    signals.push({
      code: "QUICK_SKIP",
      label: `QUICK_SKIP ${(impression.watchMs / 1000).toFixed(1)}s`,
      topic: -0.45,
      creator: -0.12,
      sound: -0.08,
      layer: "negative_skip",
    });
  } else if (
    impression.endedAt !== null &&
    impression.watchMs < GLANCE_MS &&
    rRaw < GLANCE_RATIO &&
    !hasReaction(impression)
  ) {
    signals.push({
      code: "QUICK_SKIP",
      label: `GLANCE ${(impression.watchMs / 1000).toFixed(1)}s`,
      topic: -0.18,
      creator: -0.05,
      sound: 0,
      layer: "negative_skip",
    });
  } else if (impression.endedAt !== null && rRaw < EARLY_BOUNCE_RATIO) {
    const pen = 0.25 * (1 - rRaw / EARLY_BOUNCE_RATIO);
    signals.push({
      code: "QUICK_SKIP",
      label: `BOUNCE ${Math.round(rRaw * 100)}%`,
      topic: -pen,
      creator: -0.05,
      sound: 0,
      layer: "negative_skip",
    });
  } else if (leftRunning) {
    // Nobody swiped: the feed moved on by itself. They did not leave, and
    // that is all it says.
    signals.push({
      code: "WATCH",
      label: "LEFT RUNNING",
      topic: 0.3,
      creator: 0.05,
      sound: 0.05,
      layer: "fast_and_slow",
    });
  } else {
    const w = Math.min(rRel, 1);
    const completionBonus =
      rRaw >= COMPLETION_RATIO
        ? 0.25 * (impression.video.durationSec >= 20 ? 1.15 : 1.0)
        : 0;
    const percent = Math.round(Math.min(rRaw, 1) * 100);
    signals.push({
      code: "WATCH",
      label: `WATCH ${percent}%`,
      topic: 0.85 * Math.pow(w, 1.5) + completionBonus,
      creator: 0.1 * w + (rRaw >= COMPLETION_RATIO ? 0.18 : 0),
      sound: 0.15 * w + (rRaw >= COMPLETION_RATIO ? 0.15 : 0),
      layer: "fast_and_slow",
    });
  }

  if (rRaw >= REWATCH_RATIO && !leftRunning) {
    const extra = Math.min(rRaw - 1.0, 2.0);
    signals.push({
      code: "LOOP",
      label: `LOOP ${rRaw.toFixed(1)}x`,
      topic: 0.55 * extra,
      creator: 0.35 * extra,
      sound: 0.25 * extra,
      layer: "fast_and_slow",
    });
  }

  if (interactions.pauses > 0) {
    signals.push({
      code: "PAUSE",
      label: "PAUSE",
      topic: 0.18 * Math.min(interactions.pauses, 2),
      creator: 0,
      sound: 0,
      layer: "fast_only",
    });
  }

  if (interactions.hesitations > 0) {
    signals.push({
      code: "PAUSE",
      label: "HESITATE",
      topic: 0.35 * Math.min(interactions.hesitations, 2),
      creator: 0.15,
      sound: 0,
      layer: "fast_only",
    });
  }

  if (impression.revisit) {
    signals.push({
      code: "REVISIT",
      label: "REVISIT",
      topic: 0.6,
      creator: 0.35,
      sound: 0.2,
      layer: "fast_and_slow",
    });
  }

  if (interactions.commentsOpened) {
    const dwellBoost = 0.45 * Math.min(interactions.commentsDwellMs / 8000, 1);
    signals.push({
      code: "COMMENTS_OPEN",
      label: "COMMENTS_OPEN",
      topic: 0.3 + dwellBoost,
      creator: 0.15,
      sound: 0,
      layer: "fast_and_slow",
    });
  }

  if (interactions.liked) {
    signals.push({
      code: "LIKE",
      label: "LIKE",
      topic: 0.75,
      creator: 0.35,
      sound: 0.25,
      layer: "fast_and_slow",
    });
  }

  if (interactions.commented) {
    signals.push({
      code: "COMMENT",
      label: "COMMENT",
      topic: 1.15,
      creator: 0.55,
      sound: 0.15,
      layer: "fast_and_slow",
    });
  }

  if (interactions.saved) {
    signals.push({
      code: "SAVE",
      label: "SAVE",
      topic: 1.35,
      creator: 0.4,
      sound: 0.3,
      layer: "fast_and_slow",
    });
  }

  if (interactions.shared) {
    signals.push({
      code: "SHARE",
      label: "SHARE",
      topic: 1.65,
      creator: 0.6,
      sound: 0.35,
      layer: "fast_and_slow",
    });
  }

  if (interactions.followed) {
    signals.push({
      code: "FOLLOW",
      label: "FOLLOW",
      topic: 0.7,
      creator: 2.4,
      sound: 0,
      layer: "fast_and_slow",
    });
  }

  if (interactions.notInterested) {
    signals.push({
      code: "NOT_INTERESTED",
      label: "NOT_INTERESTED",
      topic: -2.2,
      creator: -3.5,
      sound: -2.5,
      layer: "negative_ni",
    });
  }

  return signals;
}
