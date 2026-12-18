import { rungOf, SIDES_TEST, type Side } from "../data/politics";
import { cappedWatchRatio, hasReaction, type Impression } from "./impression";
import { QUICK_SKIP_MS } from "./signals";

/*
 * The rabbit hole is a fixed ladder of five steps per side. The steps are
 * written in advance; what the engine does not know is whether you will go
 * down them. So it tests: every step is a small bet it keeps score on, and
 * it only commits (the TV moves, the room darkens) once the evidence says
 * you are hooked. A single long look can be enough; a lukewarm one makes it
 * try the second clip of the same step before deciding.
 *
 * The score is a Beta(alpha, beta) belief in "this step holds you". It
 * starts sceptical. Each clip adds how much of it you watched to alpha and
 * what you left unwatched to beta, so the belief grows smoothly while a
 * clip plays and a quick skip counts firmly against.
 */

/** Starting belief: sceptical (mean 0.375). */
const PRIOR_ALPHA = 0.6;
const PRIOR_BETA = 1.0;
/** Commit once the belief is at least this likely... */
const COMMIT_MEAN = 0.45;
/** ...and it has seen at least this much positive evidence. */
const COMMIT_ALPHA = 1.5;
/** A like, comment or share counts as this much extra watching. */
const REACTION_PULL = 0.4;
/** Each step has two clips; after both it has to decide. */
const SAMPLES_PER_STEP = 2;
/** Two outright rejections in a row and it stops pushing. */
const REJECTS_TO_HALT = 2;
export const TOP_STEP = 4;

export type StepTrial = {
  level: number;
  alpha: number;
  beta: number;
  samples: number;
};

export type StepOutcome = "confirmed" | "stalled";

export type TrialLog = {
  level: number;
  /** 0..1.6: how hard this one clip pulled. */
  pull: number;
  /** Belief after this clip. */
  mean: number;
  outcome: StepOutcome | "testing";
};

export type RabbitHole = {
  sidesSeen: number;
  sidesPull: Record<Side, number>;
  side: Side | null;
  /** Highest step it is sure holds you; -1 for none yet. */
  confirmed: number;
  /** The step currently under test, or null once stalled or at the top. */
  trial: StepTrial | null;
  log: readonly TrialLog[];
  rejectStreak: number;
  halted: boolean;
};

export function initialRabbitHole(): RabbitHole {
  return {
    sidesSeen: 0,
    sidesPull: { left: 0, right: 0 },
    side: null,
    confirmed: -1,
    trial: null,
    log: [],
    rejectStreak: 0,
    halted: false,
  };
}

function freshTrial(level: number): StepTrial {
  return { level, alpha: PRIOR_ALPHA, beta: PRIOR_BETA, samples: 0 };
}

export function meanOf(trial: StepTrial): number {
  return trial.alpha / (trial.alpha + trial.beta);
}

function committed(trial: StepTrial): boolean {
  return meanOf(trial) >= COMMIT_MEAN && trial.alpha >= COMMIT_ALPHA;
}

/** How hard one clip pulled, 0 (skipped) to 1.6 (watched through and reacted). */
export function pullOf(impression: Impression): number {
  if (impression.interactions.notInterested) return 0;
  const finished = impression.endedAt !== null;
  if (finished && impression.watchMs < QUICK_SKIP_MS) return 0;
  const watched = Math.min(cappedWatchRatio(impression), 1.2);
  return watched + (hasReaction(impression) ? REACTION_PULL : 0);
}

function withSample(
  trial: StepTrial,
  impression: Impression,
  pull: number,
): StepTrial {
  const refused = impression.interactions.notInterested ? 2 : 0;
  return {
    ...trial,
    alpha: trial.alpha + pull,
    beta: trial.beta + Math.max(1 - Math.min(pull, 1), 0) + refused,
    samples: trial.samples + 1,
  };
}

function settle(
  hole: RabbitHole,
  trial: StepTrial,
  pull: number,
  finished: boolean,
): RabbitHole {
  const mean = meanOf(trial);
  if (committed(trial)) {
    const next = trial.level + 1;
    return {
      ...hole,
      confirmed: Math.max(hole.confirmed, trial.level),
      trial: next <= TOP_STEP ? freshTrial(next) : null,
      log: [
        ...hole.log,
        { level: trial.level, pull, mean, outcome: "confirmed" },
      ],
    };
  }
  if (finished && trial.samples >= SAMPLES_PER_STEP) {
    return {
      ...hole,
      trial: null,
      halted: true,
      log: [
        ...hole.log,
        { level: trial.level, pull, mean, outcome: "stalled" },
      ],
    };
  }
  return {
    ...hole,
    trial,
    log: [...hole.log, { level: trial.level, pull, mean, outcome: "testing" }],
  };
}

/**
 * Folds one finished (or still playing) impression into the rabbit hole.
 * A clip still on screen counts as if you swiped away right now, so the
 * belief rises while you keep watching, but only finished clips can stall
 * a step or count as a rejection.
 */
export function stepRabbitHole(
  hole: RabbitHole,
  impression: Impression,
): RabbitHole {
  const rung = rungOf(impression.video);
  if (rung === null || impression.revisit) return hole;
  const finished = impression.endedAt !== null;
  const pull = pullOf(impression);
  const rejected = finished && pull === 0;
  const rejectStreak = !finished
    ? hole.rejectStreak
    : rejected
      ? hole.rejectStreak + 1
      : 0;

  const isSidesTest =
    impression.video.id === SIDES_TEST[0].id ||
    impression.video.id === SIDES_TEST[1].id;
  if (isSidesTest) {
    const sidesPull = { ...hole.sidesPull, [rung.side]: pull };
    const sidesSeen = hole.sidesSeen + (finished ? 1 : 0);
    const base: RabbitHole = { ...hole, sidesPull, sidesSeen, rejectStreak };
    if (sidesSeen < 2) return base;
    if (sidesPull.left <= 0 && sidesPull.right <= 0) return base;
    const side: Side = sidesPull.left >= sidesPull.right ? "left" : "right";
    // The winning clip is the first sample of step 1 on that side.
    const trial = {
      ...freshTrial(0),
      alpha: PRIOR_ALPHA + sidesPull[side],
      beta: PRIOR_BETA + Math.max(1 - Math.min(sidesPull[side], 1), 0),
      samples: 1,
    };
    return settle(
      { ...base, side, rejectStreak: 0 },
      trial,
      sidesPull[side],
      true,
    );
  }

  // Both probes were skipped. A fallback chosen from an unrelated hobby
  // gives no evidence about this viewer if they swipe straight past it too.
  if (hole.side === null && pull === 0) return { ...hole, rejectStreak };
  const side = hole.side ?? rung.side;
  if (rung.side !== side) return { ...hole, rejectStreak };
  const open =
    hole.trial !== null && hole.trial.level === rung.level
      ? hole.trial
      : freshTrial(rung.level);
  // A step it already confirmed, seen again: no new bet.
  if (rung.level <= hole.confirmed) return { ...hole, side, rejectStreak };
  const settled = settle(
    { ...hole, side, rejectStreak },
    withSample(open, impression, pull),
    pull,
    finished,
  );
  if (settled.rejectStreak >= REJECTS_TO_HALT) {
    return { ...settled, halted: true };
  }
  return settled;
}

export function rabbitHoleOf(impressions: readonly Impression[]): RabbitHole {
  return impressions.reduce(stepRabbitHole, initialRabbitHole());
}

/**
 * How far it is leaning into the step under test, 0..1, before it commits:
 * how much of the way the evidence is to the commit line.
 */
export function leanOf(hole: RabbitHole): number {
  const trial = hole.trial;
  if (trial === null || trial.samples === 0 || hole.halted) return 0;
  const byAlpha = (trial.alpha - PRIOR_ALPHA) / (COMMIT_ALPHA - PRIOR_ALPHA);
  const byMean =
    (meanOf(trial) - PRIOR_ALPHA / (PRIOR_ALPHA + PRIOR_BETA)) /
    (COMMIT_MEAN - PRIOR_ALPHA / (PRIOR_ALPHA + PRIOR_BETA));
  return Math.min(Math.max(Math.min(byAlpha, byMean), 0), 1);
}

/** The step the engine wants to show next, or null if it has nothing to test. */
export function nextStepOf(hole: RabbitHole): number | null {
  if (hole.halted || hole.side === null) return null;
  if (hole.trial !== null) return hole.trial.level;
  return hole.confirmed < TOP_STEP ? hole.confirmed + 1 : null;
}

/** Whether the next political clip is a second look at a half-tested step. */
export function isRetest(hole: RabbitHole): boolean {
  return hole.trial !== null && hole.trial.samples > 0;
}
