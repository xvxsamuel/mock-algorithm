import { forwardRef, useState } from "react";
import { watchRatio, type Impression } from "../algorithm/impression";
import type { FeedController } from "../hooks/useFeed";

/** A tick stays this long. */
const TICK_MS = 2600;
/** Only the newest signal shows; the same one again adds to its count. */
const MAX_TICKS = 1;

type Tick = {
  id: number;
  label: string;
  /** How much it counts: 1 to 5, or below 0 for a signal against. */
  weight: number;
  /** How many times in a row it happened. */
  count: number;
  at: number;
};

/** What a video you just left told it, by how long you stayed. */
function watchTick(impression: Impression): [string, number] {
  if (impression.watchMs < 1500) return ["SKIPPED FAST", -2];
  const ratio = watchRatio(impression);
  if (ratio >= 1.6) return ["WATCHED TWICE", 5];
  if (ratio >= 0.9) return ["WATCHED TO THE END", 4];
  if (ratio >= 0.4) return ["WATCHED HALF", 2];
  return ["WATCHED A BIT", 1];
}

/** What you did on the video on screen, since the last look. */
function actionTicks(
  before: Impression["interactions"],
  now: Impression["interactions"],
): [string, number][] {
  const ticks: [string, number][] = [];
  if (now.shared && !before.shared) ticks.push(["SHARED", 4]);
  if (now.followed && !before.followed) ticks.push(["FOLLOWED", 4]);
  if (now.commented && !before.commented) ticks.push(["COMMENTED", 3]);
  if (now.saved && !before.saved) ticks.push(["SAVED", 3]);
  if (now.liked && !before.liked) ticks.push(["LIKED", 2]);
  if (now.commentsOpened && !before.commentsOpened)
    ticks.push(["READ THE COMMENTS", 2]);
  if (now.pauses > before.pauses) ticks.push(["PAUSED ON IT", 1]);
  if (now.notInterested && !before.notInterested)
    ticks.push(["NOT INTERESTED", -3]);
  return ticks;
}

type Seen = {
  count: number;
  index: number;
  key: string;
  interactions: Impression["interactions"];
  ticks: Tick[];
  next: number;
};

type SignalTicksProps = { feed: FeedController; now: number };

/**
 * Every thing you do pops out under the phone as a signal, with a meter
 * for how much it counts. One at a time: the same signal again adds to
 * its count instead of stacking. The weights are only an example: watching to the end
 * and rewatching count most, a like counts less than you think, and a
 * fast skip counts against.
 */
const SignalTicks = forwardRef<HTMLDivElement, SignalTicksProps>(
  function SignalTicks({ feed, now }, ref) {
    const current = feed.current;
    const key = JSON.stringify(current.interactions);
    const [seen, setSeen] = useState<Seen>({
      count: feed.history.length,
      index: current.index,
      key,
      interactions: current.interactions,
      ticks: [],
      next: 1,
    });

    // New signals since the last render: kept as state, the React way.
    const changed =
      feed.history.length !== seen.count ||
      current.index !== seen.index ||
      key !== seen.key;
    if (changed) {
      const fresh: [string, number][] = [];
      if (feed.history.length > seen.count) {
        const last = feed.history.at(-1)?.impression;
        if (last) fresh.push(watchTick(last));
      }
      if (current.index === seen.index) {
        fresh.push(...actionTicks(seen.interactions, current.interactions));
      }
      let next = seen.next;
      const ticks = [...seen.ticks];
      for (const [label, weight] of fresh) {
        const last = ticks.at(-1);
        const again = last?.label === label && now - last.at < TICK_MS * 2;
        ticks.push({
          id: next++,
          label,
          weight,
          count: again && last ? last.count + 1 : 1,
          at: now,
        });
      }
      ticks.splice(0, Math.max(ticks.length - MAX_TICKS, 0));
      setSeen({
        count: feed.history.length,
        index: current.index,
        key,
        interactions: current.interactions,
        ticks,
        next,
      });
    }

    const live = seen.ticks.filter((tick) => now - tick.at < TICK_MS);
    return (
      <div className="scan-ticks" ref={ref} aria-live="polite">
        {live.map((tick) => {
          const against = tick.weight < 0;
          return (
            <div
              key={tick.id}
              className={against ? "scan-tick is-red" : "scan-tick"}
            >
              <span>
                {tick.label}
                {tick.count > 1 && <b> x{tick.count}</b>}
              </span>
              <span className="scan-tick-weight" aria-hidden="true">
                {Array.from({ length: 5 }, (_, i) => (
                  <i
                    key={i}
                    className={i < Math.abs(tick.weight) ? "is-on" : undefined}
                  />
                ))}
              </span>
              <small>{against ? "COUNTS AGAINST IT" : "COUNTS FOR IT"}</small>
            </div>
          );
        })}
      </div>
    );
  },
);

export default SignalTicks;
