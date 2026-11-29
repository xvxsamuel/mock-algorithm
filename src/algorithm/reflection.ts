/**
 * What your reflection in the dead phone should look like. Today the face
 * is one neutral placeholder; later each number drives a variant (tired
 * eyes from sleepiness, a tight mouth from rage, the bubble's colour cast
 * on the face). See docs/deferred.md.
 */
export type ReflectionState = {
  /** 0 to 1: how much heated content held you. */
  rage: number;
  /** 0 to 1: how long you scrolled, against a 10 minute run. */
  sleepiness: number;
  /** 0 to 1: how easy to move it guessed you are. */
  persuadability: number;
  /** The topic the feed narrowed you into, or null. */
  bubble: string | null;
  /** 0 to 1: share of the real fakes you watched for a while. */
  realFakesBelieved: number;
};

export type ReflectionInput = {
  heatedHeldMs: number;
  totalWatchMs: number;
  sessionMs: number;
  persuadable: number;
  topTopic: string | null;
  fakesWatched: number;
  fakesTotal: number;
};

export function getReflectionState(input: ReflectionInput): ReflectionState {
  const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
  return {
    rage: clamp(input.heatedHeldMs / Math.max(input.totalWatchMs, 1)),
    sleepiness: clamp(input.sessionMs / 600_000),
    persuadability: clamp(input.persuadable),
    bubble: input.topTopic,
    realFakesBelieved:
      input.fakesTotal === 0 ? 0 : clamp(input.fakesWatched / input.fakesTotal),
  };
}
