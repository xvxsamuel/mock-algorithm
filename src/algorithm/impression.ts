import type { Video } from "../data/videos";
import type { FeedSource } from "./sources";

/** Cap dwell ratios so a forgotten tab never blows up averages. */
export const MAX_DWELL_RATIO = 3.0;

/** What the user did while a video was on screen. */
export type Interactions = {
  liked: boolean;
  saved: boolean;
  shared: boolean;
  commentsOpened: boolean;
  commentsDwellMs: number;
  commented: boolean;
  followed: boolean;
  notInterested: boolean;
  pauses: number;
  hesitations: number;
};

export type ExitMode = "swipe" | "wheel" | "key" | "auto";

export type ImpressionKinematics = {
  exitMode: ExitMode;
  exitVelocityPxPerSec: number;
};

/** One video being on screen once. This is the raw data the app logs. */
export type Impression = {
  /** Position in the session: the 1st, 2nd, 3rd... video watched. */
  index: number;
  video: Video;
  startedAt: number;
  /** The session clock when it started: time given to the feed, not
      counting time the clock stood still. */
  clockAt: number;
  /** null while the video is still on screen. */
  endedAt: number | null;
  /** Time actually spent watching (pauses not included). */
  watchMs: number;
  /** The user scrolled back up to watch this again. */
  revisit: boolean;
  /** How long the app predicted you would watch, before it played. */
  predictedMs: number;
  /** Who put this video in the feed. */
  source: FeedSource;
  /** Experiment #1 variant tag if this slot was part of an A/B trial. */
  expVariant?: "A" | "B";
  interactions: Interactions;
  kinematics: ImpressionKinematics;
};

export function startImpression(
  video: Video,
  index: number,
  now: number,
  clockAt: number,
  revisit: boolean,
  predictedMs: number,
  source: FeedSource,
  expVariant?: "A" | "B",
): Impression {
  return {
    index,
    video,
    startedAt: now,
    clockAt,
    endedAt: null,
    watchMs: 0,
    revisit,
    predictedMs,
    source,
    ...(expVariant !== undefined ? { expVariant } : {}),
    interactions: {
      liked: false,
      saved: false,
      shared: false,
      commentsOpened: false,
      commentsDwellMs: 0,
      commented: false,
      followed: false,
      notInterested: false,
      pauses: 0,
      hesitations: 0,
    },
    kinematics: {
      exitMode: "swipe",
      exitVelocityPxPerSec: 0,
    },
  };
}

/** 1 = watched once fully, 2.5 = watched it two and a half times. */
export function watchRatio(impression: Impression): number {
  return (
    impression.watchMs / Math.max(impression.video.durationSec * 1000, 1000)
  );
}

/** Capped dwell ratio (0 to MAX_DWELL_RATIO = 3.0). */
export function cappedWatchRatio(impression: Impression): number {
  return Math.min(Math.max(watchRatio(impression), 0), MAX_DWELL_RATIO);
}

/** Expected completion ratio drops gently for longer videos (length-normalized dwell). */
export function expectedWatchRatio(durationSec: number): number {
  return Math.min(
    Math.max(0.9 - 0.009 * Math.max(durationSec - 10, 0), 0.45),
    0.9,
  );
}

/** Length-normalized dwell ratio relative to expected completion for this clip's length. */
export function relativeWatchRatio(impression: Impression): number {
  return Math.min(
    cappedWatchRatio(impression) /
      expectedWatchRatio(impression.video.durationSec),
    MAX_DWELL_RATIO,
  );
}

/** Did the user actively react (not just watch)? */
export function hasReaction(impression: Impression): boolean {
  const { liked, saved, shared, commentsOpened, commented, followed } =
    impression.interactions;
  return liked || saved || shared || commentsOpened || commented || followed;
}
