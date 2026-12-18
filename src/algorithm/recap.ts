import type { Category } from "../data/categories";
import type { Impression } from "./impression";
import { QUICK_SKIP_MS } from "./signals";

/** Give leftover whole seconds to the largest fractions. The rounded
 * labels then add up to the displayed total, even for many short plays. */
export function splitSeconds(times: number[], total: number): number[] {
  const seconds = times.map((ms) => Math.floor(ms / 1000));
  const spare = Math.max(0, total - seconds.reduce((sum, n) => sum + n, 0));
  const order = times.map((ms, index) => ({ index, fraction: ms % 1000 }));
  order.sort((a, b) => b.fraction - a.fraction);
  for (const { index } of order.slice(0, spare)) seconds[index]++;
  return seconds;
}

/** Playback includes repeat visits. Feed position compares new picks only. */
export function recapOf(impressions: readonly Impression[]) {
  const plays = impressions.filter((entry) => entry.watchMs > 0);
  const videos = plays.filter((entry) => entry.source !== "ad");
  const ads = plays.filter((entry) => entry.source === "ad");
  const byTopic = new Map<Category, number>();
  let videoMs = 0;
  for (const { video, watchMs } of videos) {
    videoMs += watchMs;
    byTopic.set(video.category, (byTopic.get(video.category) ?? 0) + watchMs);
  }
  const topics = [...byTopic]
    .map(([topic, ms]) => ({ topic, ms }))
    .sort((a, b) => b.ms - a.ms);

  // An ending can interrupt the last play. It isn't a skip. Likewise,
  // reaching the next video automatically isn't a swipe.
  const exits = videos.filter(
    (entry) => entry.endedAt !== null && entry.kinematics.exitMode !== "auto",
  );
  const quick = exits.filter((entry) => entry.watchMs < QUICK_SKIP_MS).length;
  const picks = videos.filter((entry) => !entry.revisit);
  const size = Math.min(10, Math.floor(picks.length / 2));
  const top = topics[0];
  const uniqueTop = top && top.ms !== topics[1]?.ms ? top.topic : null;
  const matches = (entry: Impression) => entry.video.category === uniqueTop;
  const comparison =
    uniqueTop && size >= 4
      ? {
          topic: uniqueTop,
          first: picks.slice(0, size).map(matches),
          last: picks.slice(-size).map(matches),
        }
      : null;
  return {
    videos: videos.length,
    videoMs,
    topics,
    comparison,
    exits: exits.length,
    quick,
    ads: ads.length,
    adMs: ads.reduce((sum, entry) => sum + entry.watchMs, 0),
  };
}
