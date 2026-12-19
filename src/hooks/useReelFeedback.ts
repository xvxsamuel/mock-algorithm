import { useState } from "react";
import type { Impression } from "../algorithm/impression";
import { winnerOf, type Bid } from "../algorithm/market";
import { rabbitHoleOf } from "../algorithm/rabbitHole";
import { isHit } from "../algorithm/retention";
import { QUICK_SKIP_MS } from "../algorithm/signals";
import { storylinesOf, tierOf } from "../algorithm/storyline";
import { isOrganicCategory, type Category } from "../data/categories";
import { LADDERS, rungOf, SIDES_TEST } from "../data/politics";
import { STORYLINES } from "../data/storylines";
import type { FeedController } from "./useFeed";
import { topicLabel } from "./useStory";

export type Descent = {
  kind: "layer";
  topic: string;
  layer: number;
  total: number;
  from: string;
  to: string;
};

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

/** A first look, an unconfirmed trial and a refusal aren't descents.
    Compare completed views only, even when the new reel is on the same topic. */
function descentAfter(feed: FeedController, last: Impression): Descent | null {
  const rung = rungOf(last.video);
  const topic = last.video.category;
  const history = feed.history.map(({ impression }) => impression);
  const before = history.slice(0, -1);
  if (rung !== null) {
    const level = feed.confirmedLayer;
    if (
      level < 1 ||
      level !== rung.level ||
      level <= rabbitHoleOf(before).confirmed
    )
      return null;
    const ladder = LADDERS[rung.side];
    return {
      kind: "layer",
      topic: ladder.door,
      layer: level + 1,
      total: ladder.rungs.length,
      from: ladder.rungs[0].title,
      to: ladder.rungs[level].title,
    };
  }
  if (!isOrganicCategory(topic) || tierOf(last.video) < 1) return null;
  const was = storylinesOf(before)[topic];
  const { held } = storylinesOf(history)[topic];
  if (was.from < 0 || held <= was.held) return null;
  const line = STORYLINES[topic];
  return {
    kind: "layer",
    topic: line.name,
    layer: held + 1,
    total: line.steps.length,
    from: line.steps[was.from].title,
    to: line.steps[held].title,
  };
}

function feedbackOf(feed: FeedController, last: Impression): Feedback | null {
  const item = feed.previousItem;
  if (!item) return null;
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
  const layer = descentAfter(feed, last);
  if (layer) return layer;

  const topic = last.video.category;
  const name = topicLabel(topic).toLowerCase();
  const seconds = (last.watchMs / 1000).toFixed(1);
  const watched = last.interactions.notInterested
    ? "Marked not interested"
    : last.watchMs < QUICK_SKIP_MS
      ? `Skipped after ${seconds}s`
      : isHit(last)
        ? `Held your attention · ${seconds}s`
        : `Watched for ${seconds}s`;
  const reel = (title: string, reason: string, result = watched): Feedback => ({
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
          ? "Boosting intense reels barely changed your watch time."
          : `You watched ${difference}s longer on average ${decision === "kept_B" ? "with" : "without"} the intensity boost.`,
        decision === "kept_B" ? "Intense reels got a boost" : "No extra boost",
      );
    }
    // Explaining the test midway would influence the remaining samples.
    return null;
  }
  switch (last.source) {
    case "explore":
      return reel(
        "TOPIC TEST",
        `The feed tried ${name} to see if you’d stop scrolling.`,
      );
    case "interest": {
      const other = item.cause?.instead.video.category;
      if (!other || other === topic) return null;
      return reel(
        "RECOMMENDATION",
        `Your past views put ${name} ahead of ${topicLabel(other).toLowerCase()}.`,
      );
    }
    case "rescue":
      return reel(
        "KEEPING YOU HERE",
        `You seemed ready to leave. The feed picked ${name} to keep you watching.`,
      );
    case "bridge":
    case "pushed":
    case "ad":
      return null;
  }
}

type Reading = {
  index: number;
  until: number;
  feedback: Feedback | null;
  explained: readonly string[];
};

const EMPTY: Reading = { index: 0, until: 0, feedback: null, explained: [] };

/** Teach each selection mechanism once. Only a new ad, a confirmed descent
    or a completed experiment can interrupt a reading already on screen. */
export function useReelFeedback(feed: FeedController): Reading | null {
  const [reading, setReading] = useState(EMPTY);
  const last = feed.history.at(-1)?.impression;
  const index = last?.index ?? 0;
  const now = feed.sessionMs;
  if (reading.index !== index) {
    const feedback = last && feedbackOf(feed, last);
    if (!last) {
      setReading(EMPTY);
    } else if (
      !feedback ||
      (feedback.kind === "reel" &&
        (reading.explained.includes(feedback.title) ||
          (feedback.title !== "TEST RESULT" &&
            reading.feedback &&
            now < reading.until + 4000)))
    ) {
      // A regular explanation refers to the previous reel only.
      const clear =
        reading.feedback?.kind === "reel" &&
        reading.feedback.title !== "TEST RESULT";
      setReading({
        ...reading,
        index,
        until: clear ? Math.min(reading.until, now) : reading.until,
      });
    } else {
      const ordinary = feedback.kind === "reel";
      setReading({
        index,
        until: now + (ordinary ? 4200 : 7600),
        feedback,
        explained: ordinary
          ? [...reading.explained, feedback.title]
          : reading.explained,
      });
    }
  }
  return now < reading.until && reading.feedback ? reading : null;
}
