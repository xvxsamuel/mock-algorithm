import { rungOf, SIDES_TEST, type Side } from "../data/politics";
import type { Community } from "../data/videos";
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

/** How much watching it takes before the lean reaches half strength. */
const LEAN_PRIOR = 1.5;
/** A clip tagged left- or right-coded (political comedy, say) counts for
    half a political video. */
const CODED_WEIGHT = 0.5;
/** A clip mostly watched by men or by women counts for this much. Feeds
    show men more right-wing politics and women more left-wing (research
    note "Gender and political lean in short-video feeds"), but nobody has
    measured by how much, so it stays a nudge... */
const AUDIENCE_WEIGHT = 0.12;
/** ...and all of it together never counts for more than half a video. */
const AUDIENCE_CAP = 0.5;
/** Below this the audience is not worth naming on the board. */
const AUDIENCE_NAMED = 0.15;

/** Which way a community's clips tip the scales. An audience (men, women)
    only nudges; political coding counts as watching that side. */
const COMMUNITY_PULL: Record<Community, { side: Side; audience: boolean }> = {
  "left-coded": { side: "left", audience: false },
  "right-coded": { side: "right", audience: false },
  "female-coded": { side: "left", audience: true },
  "male-coded": { side: "right", audience: true },
};

export type PoliticalLean = {
  /** From -1 (all left) to 1 (all right). */
  lean: number;
  /** The audience whose clips nudged it, or null if they hardly did. */
  audience: "male-coded" | "female-coded" | null;
};

/**
 * The feed's read of your political lean, or null before any video that
 * says something about it. It is the gap between how hard each side's
 * videos pulled you (see pullOf), over all that watching plus some doubt.
 * So it moves a little with every video: watching tips it, and a finished
 * political video you skipped steadies it. It never reaches 1, and each
 * video adds less than the one before. This follows Qin et al. (2023): in
 * a survey of 525 young adults, more frequent short-video use went with
 * more trust in it and a stronger political identity.
 */
export function politicalLeanOf(
  impressions: readonly Impression[],
): PoliticalLean | null {
  const pulled: Record<Side, number> = { left: 0, right: 0 };
  let audience = 0;
  let doubt = 0;
  let seen = false;
  for (const impression of impressions) {
    if (impression.revisit) continue;
    const rung = rungOf(impression.video);
    const community = impression.video.community;
    const pull = pullOf(impression);
    if (rung === null) {
      if (community === undefined) continue;
      seen = true;
      const { side, audience: byAudience } = COMMUNITY_PULL[community];
      if (byAudience) {
        audience += (side === "right" ? 1 : -1) * AUDIENCE_WEIGHT * pull;
      } else {
        pulled[side] += CODED_WEIGHT * pull;
      }
      continue;
    }
    seen = true;
    pulled[rung.side] += pull;
    // Doubt only counts once a video is over, or the scale would dip back
    // at the start of every one you go on to watch.
    if (impression.endedAt !== null) {
      doubt +=
        Math.max(1 - Math.min(pull, 1), 0) +
        (impression.interactions.notInterested ? 2 : 0);
    }
  }
  if (!seen) return null;
  const nudge = Math.min(Math.max(audience, -AUDIENCE_CAP), AUDIENCE_CAP);
  const right = pulled.right + Math.max(nudge, 0);
  const left = pulled.left + Math.max(-nudge, 0);
  return {
    lean: (right - left) / (left + right + doubt + LEAN_PRIOR),
    audience:
      Math.abs(nudge) < AUDIENCE_NAMED
        ? null
        : nudge > 0
          ? "male-coded"
          : "female-coded",
  };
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
