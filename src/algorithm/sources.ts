/**
 * Who put a video in your feed.
 * - interest: your own past behaviour (the "best match")
 * - explore: the engine testing you with something new
 * - rescue: the engine noticed you were about to leave and played a sure hit
 * - bridge: a gentle adjacent or entry-rung probe testing if you cross over
 * - ad: an advertiser bought the slot
 * - pushed: escalated rabbit-hole push or bot-amplified clip
 */
export type FeedSource =
  "interest" | "explore" | "rescue" | "bridge" | "ad" | "pushed";

/** Short names for the legend and tooltips. */
export const SOURCE_LABELS: Record<FeedSource, string> = {
  interest: "your interests",
  explore: "testing you",
  rescue: "keeping you",
  bridge: "testing your side",
  ad: "sold",
  pushed: "pushed",
};

export const SOURCE_ORDER: readonly FeedSource[] = [
  "interest",
  "explore",
  "rescue",
  "bridge",
  "ad",
  "pushed",
];
