import { createRandom } from "../algorithm/random";
import { QUICK_SKIP_MS } from "../algorithm/signals";
import { arcProgressOf, type Run } from "../algorithm/story";
import type { Library } from "../data/library";
import { rungOf } from "../data/politics";
import { createInitialState, feedReducer } from "./useFeed";
import { stepChange } from "./useReelFeedback";

export const MOMENTS = {
  start: "Start",
  feed: "Feed + HUD",
  ad: "Ad",
  receipt: "Why this ad?",
  rabbit: "Rabbit hole",
  tv: "TV news",
  report: "TV source",
  end: "End screen",
  sources: "Sources",
} as const;

export type Moment = keyof typeof MOMENTS;

/** Play one repeatable viewer through the real reducer. Only the final
 * frame mounts, so skipped reels never download or play their audio. */
export function replay(moment: Moment, run: Run, library: Library) {
  const random = createRandom(0.37);
  const start = Date.now() - run.targetMs;
  let state = createInitialState(
    {
      run,
      catalog: library.videos,
      standIns: library.standIns,
    },
    start,
    random,
  );
  const end = moment === "end" || moment === "sources";
  while (state.items.length <= run.maxSessionReels) {
    const { current, activeIndex, history, previousItem } = state;
    const elapsed = state.now - start;
    const progress = arcProgressOf(run, activeIndex + 1, elapsed);
    if (
      (moment === "feed" &&
        progress >= 0.39 &&
        current.source !== "ad" &&
        !previousItem?.auction) ||
      (moment === "ad" && current.source === "ad") ||
      (moment === "receipt" && previousItem?.auction) ||
      (moment === "rabbit" &&
        !previousItem?.auction &&
        stepChange(current, history)) ||
      ((moment === "tv" || moment === "report") && progress >= 0.4) ||
      progress >= 1
    )
      break;

    // Stay on the news and most recommendations, with a few quick skips.
    const news = rungOf(current.video);
    const dwell = news
      ? current.video.durationSec * 1000
      : activeIndex % 5 === 1
        ? 800
        : 13_000;
    const now = Math.min(start + run.targetMs, state.now + dwell);
    state = feedReducer(state, { type: "tick", now, seed: random() });
    if (now >= start + run.targetMs) break;
    state = feedReducer(state, {
      type: "view",
      now,
      seed: random(),
      index: activeIndex + 1,
      exitMode: "swipe",
      exitVelocityPxPerSec: 600,
    });
  }
  if (end) return feedReducer(state, { type: "end", now: state.now });

  // The funnel appears only after the viewer has stayed past a quick skip.
  if (moment === "rabbit") {
    state = feedReducer(state, {
      type: "tick",
      now: state.now + QUICK_SKIP_MS,
      seed: random(),
    });
  }

  // Resume on the real clock, excluding the gap since the last replayed swipe.
  state = feedReducer(state, { type: "hold", held: true, now: state.now });
  return feedReducer(state, { type: "hold", held: false, now: Date.now() });
}
