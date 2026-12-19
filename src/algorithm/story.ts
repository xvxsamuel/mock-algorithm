import type { OrganicCategory } from "../data/categories";
import { INFLUENCE_CASES } from "../data/influenceCases";
import { OUTCOME_CASES, RULES_CASE, STORY_CASES } from "../data/outcomes";
import {
  CASE_FILES,
  LADDERS,
  SIDES_TEST,
  type CaseFile,
  type Side,
} from "../data/politics";
import type { Video } from "../data/videos";
import { GRAMS_PER_MINUTE } from "../data/world";
import type { PersonaId } from "./reflection";
import type { SessionTelemetry } from "./telemetry";

/*
 * Canonical Hybrid Arc Engine ("It's For You").
 *
 * Replaces fixed video-index pacing with a time-completable, grazer-safe
 * normalized arcProgress (0 -> 1) driven by activeMs + bounded reel volume +
 * maxSessionReels cap. Guarantees both ultra-slow watchers (~20 reels in 8 min)
 * and hyper-fast dopamine grazers (up to 92 reels) cleanly experience Acts 0-IV
 * and all 11 narrative beats within the 7-9 minute exhibition window.
 */

export type BeatId =
  | "tracking"
  | "why"
  | "test"
  | "named"
  | "leave"
  | "sold"
  | "sides"
  | "push"
  | "deeper"
  | "you"
  | "steer";

export const BEAT_ORDER: readonly BeatId[] = [
  "tracking",
  "why",
  "test",
  "named",
  "leave",
  "sold",
  "sides",
  "push",
  "deeper",
  "you",
  "steer",
];

export type BeatWindow = {
  act: 0 | 1 | 2 | 3;
  eligibleAt: number;
  fallbackAt: number;
};

export const BEAT_WINDOWS: Record<BeatId, BeatWindow> = {
  tracking: { act: 0, eligibleAt: 0.05, fallbackAt: 0.09 },
  why: { act: 0, eligibleAt: 0.11, fallbackAt: 0.17 },
  test: { act: 1, eligibleAt: 0.2, fallbackAt: 0.28 },
  named: { act: 1, eligibleAt: 0.29, fallbackAt: 0.36 },
  leave: { act: 1, eligibleAt: 0.36, fallbackAt: 0.44 },
  sold: { act: 1, eligibleAt: 0.33, fallbackAt: 0.48 },
  sides: { act: 2, eligibleAt: 0.48, fallbackAt: 0.56 },
  push: { act: 2, eligibleAt: 0.58, fallbackAt: 0.66 },
  deeper: { act: 3, eligibleAt: 0.68, fallbackAt: 0.75 },
  you: { act: 3, eligibleAt: 0.77, fallbackAt: 0.82 },
  steer: { act: 3, eligibleAt: 0.84, fallbackAt: 0.88 },
};

export type RunMode = "exhibition" | "demo";

export type Run = {
  name: "full" | "demo";
  mode: RunMode;
  /** Target active viewing duration in ms. */
  targetMs: number;
  /** Nominal reel count for a median viewer. */
  nominalVideos: number;
  /** Hard reel cap preventing fast grazers from exhausting the catalog. */
  maxSessionReels: number;
  /** Structured cold-start tasting menu length. */
  coldStartReels: number;
  /** Post-probe ad cadence (every N non-ad reels). */
  adEvery: number;
  /** While something holds you, a topic not shown yet opens every this
      many of the feed's own picks. */
  doorEvery: number;
  /** Arc progress at which SIDES_TEST (l0a, r0a) enters the feed. */
  sidesEntryProgress: number;
  /** Experiment #1 switchback slot count and sequence. */
  expSlots: number;
  expSeq: readonly ("A" | "B")[];
  /** Legacy compatibility alias for nominalVideos. */
  videos: number;
  /** Legacy stepMs approximation for smooth fallbacks. */
  stepMs: number;
  /** Political cards the TV's CASE FILES segment can show (indexes into
      CASE_FILES). The run's own cards come on top: see caseFilesFor. */
  cases: readonly number[];
  /** Beats that come at another point of this run than BEAT_WINDOWS says. */
  windows?: Partial<Record<BeatId, BeatWindow>>;
};

/** When a beat may come in this run, and when it comes at the latest. */
export function windowOf(run: Run, beat: BeatId): BeatWindow {
  return run.windows?.[beat] ?? BEAT_WINDOWS[beat];
}

export const EXHIBITION: Run = {
  name: "full",
  mode: "exhibition",
  targetMs: 480_000,
  nominalVideos: 38,
  maxSessionReels: 92,
  coldStartReels: 6,
  adEvery: 6,
  doorEvery: 2,
  sidesEntryProgress: 0.46,
  expSlots: 6,
  expSeq: ["A", "B", "B", "A", "A", "B"],
  videos: 38,
  stepMs: 12_600,
  cases: [0, 6, 2, 1, 3, 4, 5],
};

/** Alias retained for existing imports. */
export const FULL: Run = EXHIBITION;

export const DEMO: Run = {
  name: "demo",
  mode: "demo",
  targetMs: 270_000,
  nominalVideos: 27,
  maxSessionReels: 48,
  coldStartReels: 6,
  adEvery: 7,
  doorEvery: 2,
  sidesEntryProgress: 0.46,
  expSlots: 4,
  expSeq: ["A", "B", "B", "A"],
  videos: 27,
  stepMs: 10_000,
  cases: [0, 6],
  // Give the opening clips time to draw a second strong response
  // before the feed names an interest.
  windows: {
    why: { act: 0, eligibleAt: 0.16, fallbackAt: 0.31 },
    test: { act: 1, eligibleAt: 0.27, fallbackAt: 0.37 },
    named: { act: 1, eligibleAt: 0.36, fallbackAt: 0.44 },
    leave: { act: 1, eligibleAt: 0.41, fallbackAt: 0.48 },
    // The first auction can arrive right after the opening clips.
    sold: { act: 1, eligibleAt: 0.22, fallbackAt: 0.57 },
    sides: { act: 2, eligibleAt: 0.5, fallbackAt: 0.57 },
  },
};

/** The run the page was opened for: `?demo` anywhere in the query. */
export function runFor(search: string): Run {
  return new URLSearchParams(search).has("demo") ? DEMO : EXHIBITION;
}

/** Whether `?kiosk` auto-reset mode is active. */
export function isKioskMode(search: string): boolean {
  return new URLSearchParams(search).has("kiosk");
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

/**
 * Canonical normalized arc progress (0 -> 1):
 * - Slow watchers finish through `timeProgress` at the run's target duration.
 * - Median & fast scrollers glide smoothly via `blended` (`0.62*time + 0.38*boundedVol`).
 * - Hyper-fast grazers finish cleanly via `capProgress` at `maxSessionReels`.
 */
export function arcProgressOf(
  run: Run,
  newVideos: number,
  activeMs: number,
): number {
  const timeProgress = clamp01(activeMs / run.targetMs);
  const volumeProgress = newVideos / run.nominalVideos;
  const boundedVolume = Math.min(volumeProgress, timeProgress + 0.3);
  const blended = 0.62 * timeProgress + 0.38 * boundedVolume;
  const capProgress = clamp01(newVideos / run.maxSessionReels);
  return clamp01(Math.max(timeProgress, blended, capProgress));
}

/**
 * When the feed moves on by itself for someone who only watches: just after
 * the clip ends, so nothing is cut off, and no sooner than 12 s (a short
 * clip loops once).
 */
export function autoAdvanceMs(video: Video): number {
  return Math.min(Math.max(video.durationSec * 1000 + 600, 12_000), 45_000);
}

/** Act index (0..4) for a given normalized arcProgress. */
export function actOf(arcProgress: number, ended = false): 0 | 1 | 2 | 3 | 4 {
  if (ended || arcProgress >= 0.95) return 4;
  if (arcProgress < 0.19) return 0;
  if (arcProgress < 0.44) return 1;
  if (arcProgress < 0.75) return 2;
  return 3;
}

/** How long a video was watched, by its id, for the side test. */
export type WatchOf = (videoId: string) => number;

/**
 * Which side you leaned toward on the two test videos (l0a vs r0a), or null
 * if you rejected both within 2 seconds.
 */
export function sideOf(watch: WatchOf): Side | null {
  const a = watch(SIDES_TEST[0].id);
  const b = watch(SIDES_TEST[1].id);
  const aHeld = a >= 2000;
  const bHeld = b >= 2000;
  if (!aHeld && !bHeld) return null;
  return a >= b ? "left" : "right";
}

/** The same sunset for every session. An early ending still reaches night. */
export function darknessOf(arcProgress: number): number {
  const t = clamp01(arcProgress);
  return t * t * (3 - 2 * t);
}

/** Only the unsettling changes follow the feed's success at holding attention. */
export function pressureOf(
  arcProgress: number,
  {
    metrics,
    story,
    exp1,
    persuadability,
  }: Pick<SessionTelemetry, "metrics" | "story" | "exp1" | "persuadability">,
): number {
  const through = clamp01(arcProgress);
  const political = clamp01((metrics.p_held + 1) / 5);
  const heated = clamp01((metrics.h_watch - 0.2) / 0.4);
  const topic = story && !story.stalled ? story.held / 3 : 0;
  const resistance = Math.max(metrics.k_ni, story?.stalled ? 0.5 : 0);
  const pressure = clamp01(
    0.42 * political +
      0.21 * heated +
      0.13 * topic +
      0.14 * persuadability +
      (exp1.decision === "kept_B" ? 0.04 : 0) -
      0.16 * resistance,
  );
  return through * clamp01(pressure / 0.66);
}

/** How far the TV has come towards you after each push step held. */
const TV_STEPS = [0.1, 0.25, 0.45, 0.7, 1] as const;

/** How far it may creep towards the next step while still testing it. */
const TV_LEAN = 0.4;

/** How far the TV leans in for your own topic's last two steps: less than
    one political step, so it is felt before it is noticed. */
const TV_STORY_LEAN = [0, 0, 0.04, 0.08] as const;

/**
 * Where the TV stands: at the last step it confirmed, plus a creep of up to
 * 40% towards the step it is testing (`lean`, 0..1). It only takes the full
 * step once the test confirms. Deep in your own topic (`storyHeld`, -1 to 3)
 * it has already leaned in a little.
 */
export function tvShareOf(pushHeld: number, lean = 0, storyHeld = -1): number {
  const at =
    pushHeld < 0 ? 0 : TV_STEPS[Math.min(pushHeld, TV_STEPS.length - 1)];
  const next = TV_STEPS[Math.min(pushHeld + 1, TV_STEPS.length - 1)];
  const pushed = at + (next - at) * TV_LEAN * Math.min(Math.max(lean, 0), 1);
  const story =
    TV_STORY_LEAN[Math.min(Math.max(storyHeld, 0), TV_STORY_LEAN.length - 1)];
  return Math.max(pushed, story);
}

/** How many push steps the TV has fully taken (0 to 5) when it stands at
    `share`. The creep towards a step still being tested does not count. */
export function tvStepsTaken(share: number): number {
  return TV_STEPS.filter((step) => share >= step - 1e-6).length;
}

/** Most cards the TV's CASE FILES segment goes round. */
const MAX_CASES = 6;

type ViewingContext = {
  side: Side | null;
  followedCreator: boolean;
  watchedPartnership: boolean;
};

/** One source-checking example per run, chosen from what the viewer did.
 * The sanctions fact-check and the funding allegation are unrelated. */
function influenceCase(
  political: boolean,
  gaming: boolean,
  persona: PersonaId | null,
  context: ViewingContext,
): CaseFile | null {
  if (political && context.side === "left") return INFLUENCE_CASES.sanctions;
  if (gaming) return INFLUENCE_CASES.esports;
  if (context.watchedPartnership && (political || persona === "customer"))
    return INFLUENCE_CASES.tenet;
  if (context.followedCreator) return INFLUENCE_CASES.doha;
  return null;
}

/**
 * The real cases the TV ends on, picked for this run. It starts with the
 * hole you went down: the political cases if you held a step of that
 * ladder, your own topic's case if you reached its third step. Then what
 * the feed made of you, the cases you did not go down, and last the rules
 * being written about all of it.
 */
export function caseFilesFor(
  run: Run,
  pushHeld: number,
  story: { topic: OrganicCategory; held: number } | null,
  persona: PersonaId | null,
  context: ViewingContext,
): readonly CaseFile[] {
  const political = run.cases.map((index) => CASE_FILES[index]);
  const own =
    story !== null && story.held >= 2 ? [STORY_CASES[story.topic]] : [];
  const outcome = persona === null ? [] : [OUTCOME_CASES[persona]];
  // Its first step is a view most people share: only a step past it counts.
  const taken = pushHeld >= 1;
  const example = influenceCase(
    taken,
    story?.topic === "gaming" && story.held >= 1,
    persona,
    context,
  );
  const focus = example === null ? [] : [example];
  const openingCases = taken ? 2 - focus.length : 0;
  const first = taken
    ? [...focus, ...political.slice(0, openingCases), ...own]
    : [...own, ...focus];
  const rest = political.slice(openingCases);
  const cards = [...first, ...outcome, ...rest].slice(0, MAX_CASES - 1);
  return [...cards, RULES_CASE];
}

/** How much of the fire/candle reserve is left: 1 at start, 0.04 near end, 0 when ended. */
export function candleOf(arcProgress: number, ended: boolean): number {
  if (ended) return 0;
  return Math.min(Math.max(1 - arcProgress * 0.96, 0.04), 1);
}

/** "03:05", for the HUD clock. */
export function clockText(ms: number): string {
  const seconds = Math.max(Math.floor(ms / 1000), 0);
  const minutes = Math.floor(seconds / 60);
  return `${minutes.toString().padStart(2, "0")}:${(seconds % 60)
    .toString()
    .padStart(2, "0")}`;
}

/** Grams of CO2e on Wi-Fi: 1.0 g/min (ADEME / Greenspector, world.ts). */
export function co2Grams(ms: number): number {
  return Math.round((ms / 60_000) * GRAMS_PER_MINUTE * 10) / 10;
}

/** Helper to look up a political ladder video by side, rung level (0..4), and variant (0|1). */
export function ladderVideo(side: Side, level: number, variant: 0 | 1): Video {
  return LADDERS[side].rungs[Math.min(Math.max(level, 0), 4)].videos[variant];
}
