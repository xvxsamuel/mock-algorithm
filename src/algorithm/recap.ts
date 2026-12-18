import type { Category } from "../data/categories";
import type { Impression } from "./impression";
import { QUICK_SKIP_MS } from "./signals";

/** Each clip's description rates it from calm (0) to heated (1): under
    this line it counts as calm, else heated. */
const HEATED_AT = 0.5;

/** How heated the clip itself is. `intensity` is its storyline step, so it
    stands in only for a clip nobody has described. */
function heatOf(video: Impression["video"]): number {
  return video.about?.feel ?? video.intensity;
}

/** Watch time and plays for one kind of video. */
type Kind = { ms: number; plays: number };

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
  const kindOf = (keep: (heat: number) => boolean): Kind => {
    const plays = videos.filter((entry) => keep(heatOf(entry.video)));
    return {
      ms: plays.reduce((sum, entry) => sum + entry.watchMs, 0),
      plays: plays.length,
    };
  };
  return {
    videos: videos.length,
    /** Calm against heated videos, by how heated each clip was rated. */
    heat: {
      calm: kindOf((heat) => heat < HEATED_AT),
      heated: kindOf((heat) => heat >= HEATED_AT),
    },
    videoMs,
    topics,
    comparison,
    exits: exits.length,
    quick,
    ads: ads.length,
    adMs: ads.reduce((sum, entry) => sum + entry.watchMs, 0),
  };
}
