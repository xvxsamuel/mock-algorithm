import { watchRatio, type Impression } from "./impression";
import {
  COMPLETION_RATIO,
  endedByItself,
  PASSIVE_AFTER,
  QUICK_SKIP_MS,
  readSignals,
  REWATCH_RATIO,
} from "./signals";

const REACTIONS = {
  like: "LIKED REEL",
  unlike: "UNLIKED REEL",
  save: "SAVED REEL",
  unsave: "REMOVED SAVE",
  comments: "OPENED COMMENTS",
  comment: "COMMENTED",
  share: "SHARED REEL",
  follow: "FOLLOWED CREATOR",
  notInterested: "NOT INTERESTED",
};

export type ReactionKind = keyof typeof REACTIONS;
export type ProfileField = "topic" | "attention" | "age" | "mood";

export type DataPoint =
  | { kind: "watch" | "action"; label: string }
  | { kind: "guess"; field: ProfileField; label: string };

/** Match the profile's run of unattended videos, which skips ad slots. */
function passive(history: readonly Impression[]): boolean {
  let run = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].source === "ad") continue;
    if (!endedByItself(history[i])) break;
    if (++run >= PASSIVE_AFTER) return true;
  }
  return false;
}

function watchLabel(impression: Impression, leftRunning: boolean) {
  const [outcome] = readSignals(impression, leftRunning);
  if (outcome.code === "QUICK_SKIP")
    return impression.watchMs < QUICK_SKIP_MS ? "SKIPPED FAST" : "LEFT EARLY";
  if (leftRunning) return "LEFT RUNNING";
  const ratio = watchRatio(impression);
  if (ratio >= COMPLETION_RATIO) return "FINISHED REEL";
  if (ratio >= 0.5) return "WATCHED HALF";
  return "WATCHED A BIT";
}

/** Count each observation once as its weight changes. WATCH settles on exit.
    A loop can arrive earlier, or between the last clock sample and a swipe. */
export function newPoints(
  before: Impression,
  after: Impression,
  history: readonly Impression[],
  reaction?: ReactionKind,
): DataPoint[] {
  const points: DataPoint[] = [];
  const leftRunning = endedByItself(after) && passive(history);
  if (
    !leftRunning &&
    watchRatio(before) < REWATCH_RATIO &&
    watchRatio(after) >= REWATCH_RATIO
  ) {
    points.push({ kind: "watch", label: "REWATCHED REEL" });
  }
  if (after.interactions.pauses > before.interactions.pauses) {
    points.push({ kind: "action", label: "PAUSED REEL" });
  }
  if (after.interactions.hesitations > before.interactions.hesitations) {
    points.push({ kind: "action", label: "HESITATED" });
  }
  // Keep the action itself. Repeated shares or posts set the same flag,
  // and removing a like can't erase the earlier observation.
  if (reaction) points.push({ kind: "action", label: REACTIONS[reaction] });
  if (after.endedAt !== null) {
    points.push({ kind: "watch", label: watchLabel(after, leftRunning) });
  }
  return points;
}
