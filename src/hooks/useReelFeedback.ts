import { useState } from "react";
import { cappedWatchRatio, type Impression } from "../algorithm/impression";
import { winnerOf, type Bid } from "../algorithm/market";
import { leanOf, rabbitHoleOf } from "../algorithm/rabbitHole";
import { QUICK_SKIP_MS } from "../algorithm/signals";
import { STAY_RATIO, storylinesOf, tierOf } from "../algorithm/storyline";
import { isOrganicCategory, type Category } from "../data/categories";
import { LADDERS, rungOf, SIDES_TEST } from "../data/politics";
import { STORYLINES } from "../data/storylines";
import type { FeedController } from "./useFeed";
import { topicLabel } from "./useStory";

/** The marker always sits on a step the player has reached. The following
    step can fill while its reel plays, but a quick skip can still stop it. */
type StepChange = {
  topic: string;
  total: number;
  previous: number;
  layer: number;
  from: string;
  to: string;
};

export type Descent = StepChange & { kind: "layer"; progress: number } & (
    { state: "testing" } | { state: "reached" | "stopped"; watched: string }
  );

export type Feedback =
  | Descent
  | { kind: "ad"; sponsor: string; bid: Bid }
  | {
      kind: "reel";
      topic: Category;
      title: string;
      reason: string;
      result: string;
    };

/** Compare with the last step actually held in this topic. A first look,
    a repeat and the two clips used to pick a side are not descents. */
export function stepChange(
  clip: Impression,
  before: Impression[],
): StepChange | null {
  if (clip.revisit || clip.source === "ad" || clip.expVariant) return null;
  const { video } = clip;
  const rung = rungOf(video);
  if (rung) {
    if (rung.level === 0) return null;
    const was = rabbitHoleOf(before);
    if (
      was.side !== rung.side ||
      was.halted ||
      was.confirmed < 0 ||
      rung.level <= was.confirmed
    )
      return null;
    const { door, rungs } = LADDERS[rung.side];
    return {
      topic: door,
      total: rungs.length,
      previous: was.confirmed + 1,
      layer: rung.level + 1,
      from: rungs[was.confirmed].subject,
      to: rungs[rung.level].subject,
    };
  }
  const topic = video.category;
  const tier = tierOf(video);
  if (!isOrganicCategory(topic) || tier === 0) return null;
  const was = storylinesOf(before)[topic];
  if (was.held < 0 || was.stalled || tier <= was.held) return null;
  const { name, steps } = STORYLINES[topic];
  return {
    topic: name,
    total: steps.length,
    previous: was.held + 1,
    layer: tier + 1,
    from: steps[was.held].subject,
    to: steps[tier].subject,
  };
}

function watchResult(clip: Impression): string {
  const seconds = (clip.watchMs / 1000).toFixed(1);
  if (clip.interactions.notInterested) return "You chose “Not interested”.";
  return clip.watchMs < QUICK_SKIP_MS
    ? `You skipped after ${seconds}s.`
    : `You watched for ${seconds}s.`;
}

/** A finished reel can confirm a step, stop the test or leave it undecided.
    Never count the new reel's watch time in the previous one's result. */
function outcome(
  feed: FeedController,
  history: Impression[],
  change: StepChange,
): Descent | null {
  const last = history.at(-1);
  if (!last) return null;
  const { category } = last.video;
  const result = isOrganicCategory(category)
    ? storylinesOf(history)[category]
    : rabbitHoleOf(history);
  const held = "held" in result ? result.held : feed.confirmedLayer;
  const stopped = "stalled" in result ? result.stalled : result.halted;
  const reached = held + 1 === change.layer;
  if (!reached && !stopped) return null;
  return {
    ...change,
    kind: "layer",
    state: reached ? "reached" : "stopped",
    watched: watchResult(last),
    progress: reached ? 1 : 0,
  };
}

function testing(feed: FeedController, change: StepChange): Descent {
  const { current, telemetry } = feed;
  const { category } = current.video;
  const hole = telemetry.rabbitHole;
  const progress = isOrganicCategory(category)
    ? telemetry.storylines[category].held + 1 === change.layer
      ? 1
      : Math.min(1, cappedWatchRatio(current) / STAY_RATIO)
    : hole.confirmed + 1 === change.layer
      ? 1
      : leanOf(hole);
  return { ...change, kind: "layer", state: "testing", progress };
}

function feedbackOf(
  feed: FeedController,
  history: Impression[],
  trial: StepChange | null,
): Feedback | null {
  const item = feed.previousItem;
  const last = history.at(-1);
  if (!item || !last) return null;
  if (item.auction) {
    const bid = winnerOf(item.auction);
    return {
      kind: "ad",
      sponsor: last.video.sponsorName ?? bid.advertiser.brand,
      bid,
    };
  }
  // Don't prime the second half of the political comparison. The room
  // reports the result when both clips have left the screen.
  if (last.revisit || SIDES_TEST.some(({ id }) => id === last.video.id))
    return null;
  const layer = trial && outcome(feed, history, trial);
  if (layer) return layer;

  const topic = last.video.category;
  const reel = (
    title: string,
    reason: string,
    result = watchResult(last),
  ): Feedback => ({
    kind: "reel",
    topic,
    title,
    reason,
    result,
  });

  if (last.expVariant) {
    const { decision, deltaMs } = feed.telemetry.exp1;
    if (decision) {
      const difference = (Math.abs(deltaMs) / 1000).toFixed(1);
      return reel(
        "TEST RESULT",
        decision === "inconclusive"
          ? "Favouring intense videos barely changed how long you watched."
          : `When the feed favoured intense videos, you watched ${difference}s ${decision === "kept_B" ? "longer" : "less"} per reel on average.`,
        decision === "kept_B"
          ? "The feed kept that change."
          : "The feed dropped that change.",
      );
    }
    // Explaining the test midway would influence the remaining samples.
    return null;
  }
  switch (last.source) {
    case "explore":
      return reel(
        "TOPIC TEST",
        `The feed tried ${topicLabel(topic)} to see if you’d keep watching.`,
      );
    case "interest": {
      const other = item.cause?.instead.video.category;
      if (!other || other === topic) return null;
      return reel(
        "RECOMMENDATION",
        `What you watched led the feed to pick ${topicLabel(topic)} over ${topicLabel(other)}.`,
      );
    }
    case "rescue": {
      const reason = item.reasonWhenQueued;
      const why =
        reason === "skipping"
          ? "You were skipping videos."
          : reason === "nothing held you"
            ? "You hadn’t stayed on a video in a while."
            : reason === "over your plan"
              ? "You stayed longer than you planned."
              : "The feed thought you might leave.";
      return reel(
        "ONE MORE REEL",
        `${why} The feed tried ${topicLabel(topic)} to keep you here.`,
      );
    }
    case "bridge":
    case "pushed":
    case "ad":
      return null;
  }
}

type Reading = {
  index: number;
  trial: StepChange | null;
  from: number;
  until: number;
  feedback: Feedback | null;
  /** Next in line, shown once the current reading has had its time. */
  pending: Feedback | null;
  explained: readonly string[];
};

const EMPTY: Reading = {
  index: 0,
  trial: null,
  from: 0,
  until: 0,
  feedback: null,
  pending: null,
  explained: [],
};

const REEL_READ_MS = 7200;
const LONG_READ_MS = 10000;

function readMs(feedback: Feedback): number {
  return feedback.kind === "reel" ? REEL_READ_MS : LONG_READ_MS;
}

/** The live step panel only follows the reel on screen, so a note that is
    already up goes first. Everything else takes the place over. */
export function coverOf(
  feedback: Feedback | null | undefined,
): "reading" | "live" | null {
  if (!feedback) return null;
  return feedback.kind === "layer" && feedback.state === "testing"
    ? "live"
    : "reading";
}

/** Teach each selection mechanism once. A new ad, a confirmed descent or a
    completed experiment follows the reading on screen, which keeps the time
    it takes to read. The latest one waits; an older one in line is dropped. */
export function useReelFeedback(feed: FeedController): Reading | null {
  const [reading, setReading] = useState(EMPTY);
  const last = feed.history.at(-1)?.impression;
  const index = last?.index ?? 0;
  const now = feed.sessionMs;
  if (reading.index !== index) {
    const history = feed.history.map(({ impression }) => impression);
    const feedback = feedbackOf(feed, history, reading.trial);
    const trial = stepChange(feed.current, history);
    if (!last) {
      setReading(EMPTY);
    } else if (
      !feedback ||
      // On a jump, earlier reel explanations have already played.
      (import.meta.env.DEV &&
        reading === EMPTY &&
        index > 1 &&
        feedback.kind === "reel") ||
      (feedback.kind === "reel" &&
        (reading.explained.includes(feedback.title) ||
          (feedback.title !== "TEST RESULT" &&
            reading.feedback &&
            now < reading.until + 4000)))
    ) {
      // Keep the original deadline through quick swipes.
      setReading({ ...reading, index, trial });
    } else {
      const explained =
        feedback.kind === "reel"
          ? [...reading.explained, feedback.title]
          : reading.explained;
      if (reading.feedback && now < reading.from + REEL_READ_MS) {
        setReading({ ...reading, index, trial, pending: feedback, explained });
      } else {
        setReading({
          index,
          trial,
          from: now,
          until: now + readMs(feedback),
          feedback,
          pending: null,
          explained,
        });
      }
    }
  } else if (reading.pending && now >= reading.from + REEL_READ_MS) {
    setReading({
      ...reading,
      from: now,
      until: now + readMs(reading.pending),
      feedback: reading.pending,
      pending: null,
    });
  }
  if (now < reading.until && reading.feedback) return reading;

  // Give existing notes priority and wait out the quick-skip window. Don't
  // reveal the topic during an experiment or after a dismissal.
  if (
    reading.trial &&
    !feed.current.interactions.notInterested &&
    feed.current.watchMs >= QUICK_SKIP_MS
  ) {
    return { ...reading, feedback: testing(feed, reading.trial) };
  }
  return null;
}
