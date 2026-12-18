import {
  isOrganicCategory,
  ORGANIC_CATEGORIES,
  SHOPPING_CATEGORIES,
  type OrganicCategory,
} from "../data/categories";
import { cappedWatchRatio, hasReaction, type Impression } from "./impression";
import {
  affinityOf,
  topPositiveOrganicTopic,
  type InterestProfile,
} from "./profile";
import {
  extractReflectionMetrics,
  personaOf,
  scorePersonas,
  type Persona,
  type PersonaScores,
  type ReflectionMetrics,
} from "./reflection";
import {
  politicalLeanOf,
  rabbitHoleOf,
  type PoliticalLean,
  type RabbitHole,
} from "./rabbitHole";
import { EARLY_BOUNCE_RATIO, QUICK_SKIP_MS } from "./signals";
import { co2Grams } from "./story";
import {
  leadStoryOf,
  storylinesOf,
  type LeadStory,
  type Storylines,
} from "./storyline";

export type MoodStep = "CALM" | "RESTLESS" | "BORED" | "HOOKED" | "HEATED";

export type Exp1State = {
  status: "pending" | "running" | "decided";
  decision: "kept_B" | "kept_A" | "inconclusive" | null;
  deltaMs: number;
  observations: number;
  totalSlots: number;
};

export type SessionTelemetry = {
  /** The political ladder: what it has confirmed and what it is testing. */
  rabbitHole: RabbitHole;
  /** The feed's read of your political lean, or null before any video
      that says something about it (see politicalLeanOf). */
  politicalLean: PoliticalLean | null;
  /** Every topic's storyline, and the one you are furthest along (or null). */
  storylines: Storylines;
  story: LeadStory | null;
  /** Normalized 0..1 continuous behavioral indices. */
  tranceIndex: number;
  huntingIndex: number;
  exitRisk: number;
  feedNarrowing: number;
  profileConfidence: number;
  /** Unclamped honest persuadability (0..1), deleting the legacy [61, 94] fake clamp. */
  persuadability: number;
  /** Honest 5-step mood reading. */
  moodStep: MoodStep;
  /** Honest attention reading (LONG / MID / SHORT / FRAGMENTED — never hardcoded GONE). */
  attentionStep: "LONG" | "MID" | "SHORT" | "FRAGMENTED";
  topTopic: OrganicCategory | null;
  skipStreak: number;
  /** Live A/B Experiment #1 ("HIGHER EDGE") state. */
  exp1: Exp1State;
  /** Verified reflection metrics, 7-way scores, and current winning persona. */
  metrics: ReflectionMetrics;
  scores: PersonaScores;
  persona: Persona;
  /** Verifiable session receipts for probes and MirrorEnd. */
  receipts: {
    predictionAccuracy: number;
    co2Grams: number;
    avgWatchMs: number;
  };
};

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

export function buildExp1State(
  finished: readonly Impression[],
  totalSlots: number,
): Exp1State {
  const obs = finished.filter((i) => i.expVariant !== undefined);
  const aObs = obs.filter((i) => i.expVariant === "A");
  const bObs = obs.filter((i) => i.expVariant === "B");
  if (obs.length === 0) {
    return {
      status: "pending",
      decision: null,
      deltaMs: 0,
      observations: 0,
      totalSlots,
    };
  }
  const aMean =
    aObs.length > 0 ? aObs.reduce((s, i) => s + i.watchMs, 0) / aObs.length : 0;
  const bMean =
    bObs.length > 0 ? bObs.reduce((s, i) => s + i.watchMs, 0) / bObs.length : 0;
  const deltaMs = Math.round(bMean - aMean);

  if (obs.length < totalSlots) {
    return {
      status: "running",
      decision: null,
      deltaMs,
      observations: obs.length,
      totalSlots,
    };
  }

  const decision =
    deltaMs >= 800 ? "kept_B" : deltaMs <= -800 ? "kept_A" : "inconclusive";
  return {
    status: "decided",
    decision,
    deltaMs,
    observations: obs.length,
    totalSlots,
  };
}

export type TelemetryInput = {
  finished: readonly Impression[];
  allImpressions: readonly Impression[];
  profile: InterestProfile;
  activeMs: number;
  avgAdPremium: number;
  organicRescues: number;
  predictionHitRate: number;
  persuadableRaw: number;
  expTotalSlots: number;
};

/**
 * Single authoritative telemetry snapshot driving HUD windows, room probes,
 * hybrid story beats, TV broadcasts, and the 7-persona mirror ending.
 */
export function buildSessionTelemetry({
  finished,
  allImpressions,
  profile,
  activeMs,
  avgAdPremium,
  organicRescues,
  predictionHitRate,
  persuadableRaw,
  expTotalSlots,
}: TelemetryInput): SessionTelemetry {
  const recent = finished.slice(-6);
  const last5 = finished.slice(-5);
  const muD =
    recent.length > 0
      ? recent.reduce((s, i) => s + i.watchMs, 0) / recent.length
      : 8000;
  const varD =
    recent.length > 0
      ? recent.reduce((s, i) => s + (i.watchMs - muD) ** 2, 0) / recent.length
      : 0;
  const cvD = Math.sqrt(varD) / Math.max(muD, 500);
  const intRate =
    recent.length > 0 ? recent.filter(hasReaction).length / recent.length : 0;

  const tranceIndex = clamp01(
    clamp01(1 - cvD / 0.55) *
      clamp01(muD / 6500) *
      (1 - Math.min(intRate / 0.25, 1)),
  );

  const fSkip =
    last5.length > 0
      ? last5.filter(
          (i) =>
            i.watchMs < QUICK_SKIP_MS ||
            cappedWatchRatio(i) < EARLY_BOUNCE_RATIO,
        ).length / last5.length
      : 0;
  const fastMean = clamp01((4000 - muD) / 2500);
  const ptr = recent.filter(
    (i) =>
      i.kinematics.exitMode === "swipe" || i.kinematics.exitMode === "wheel",
  );
  const vNorm =
    ptr.length > 0
      ? clamp01(
          ptr.reduce((s, i) => s + i.kinematics.exitVelocityPxPerSec, 0) /
            ptr.length /
            1400,
        )
      : 0;
  const huntingIndex =
    ptr.length > 0
      ? clamp01(0.6 * fSkip + 0.25 * fastMean + 0.15 * vNorm)
      : clamp01(0.7 * fSkip + 0.3 * fastMean);

  let skipStreak = 0;
  for (let k = finished.length - 1; k >= 0; k--) {
    if (
      finished[k].watchMs < QUICK_SKIP_MS ||
      cappedWatchRatio(finished[k]) < EARLY_BOUNCE_RATIO
    ) {
      skipStreak += 1;
    } else {
      break;
    }
  }

  const exitRisk = clamp01(
    0.45 * Math.min(skipStreak / 3, 1) + 0.3 * fSkip + 0.25 * huntingIndex,
  );

  const last12Org = finished
    .filter((i) => i.source !== "ad" && isOrganicCategory(i.video.category))
    .slice(-12);
  const counts: Record<OrganicCategory, number> = {
    comedy: 0,
    animals: 0,
    cooking: 0,
    fitness: 0,
    gaming: 0,
    finance: 0,
    beauty: 0,
    travel: 0,
  };
  for (const i of last12Org) {
    if (isOrganicCategory(i.video.category)) counts[i.video.category] += 1;
  }
  const sum12 = Math.max(last12Org.length, 1);
  const hhi12 = ORGANIC_CATEGORIES.reduce(
    (s, c) => s + (counts[c] / sum12) ** 2,
    0,
  );
  const feedNarrowing = clamp01((hhi12 - 1 / 8) / (7 / 8));

  const topTopic = topPositiveOrganicTopic(profile);
  const profileConfidence = clamp01(
    0.55 * Math.min(finished.length / 12, 1) +
      0.45 * (topTopic !== null ? clamp01(affinityOf(profile, topTopic)) : 0),
  );

  const metrics = extractReflectionMetrics({
    impressions: allImpressions,
    activeMs,
    avgAdPremium,
    organicRescues,
  });
  const scores = scorePersonas(metrics);
  const persona = personaOf(metrics);
  const exp1 = buildExp1State(finished, expTotalSlots);

  const moodStep: MoodStep =
    metrics.h_watch >= 0.32 || metrics.p_held >= 1
      ? "HEATED"
      : huntingIndex >= 0.45
        ? "RESTLESS"
        : exitRisk >= 0.5 && huntingIndex >= 0.3
          ? "BORED"
          : tranceIndex >= 0.48
            ? "HOOKED"
            : "CALM";

  const attentionStep: SessionTelemetry["attentionStep"] =
    huntingIndex >= 0.62 || (finished.length >= 6 && muD < 2800)
      ? "FRAGMENTED"
      : muD < 4500
        ? "SHORT"
        : muD < 8500
          ? "MID"
          : "LONG";

  // Unclamped honest persuadability derived strictly from real leans + ladder + ad sensitivity
  const shopSignals = finished.filter(
    (i) =>
      (SHOPPING_CATEGORIES.has(i.video.category) || i.source === "ad") &&
      (i.interactions.saved ||
        i.interactions.liked ||
        i.interactions.pauses > 0),
  ).length;
  const persuadability = clamp01(
    0.4 * persuadableRaw +
      0.3 * metrics.h_rung +
      0.15 * Math.min(shopSignals / 4, 1) +
      0.15 * (1 - metrics.k_push * metrics.g_push),
  );

  const storylines = storylinesOf(allImpressions);

  return {
    rabbitHole: rabbitHoleOf(allImpressions),
    politicalLean: politicalLeanOf(allImpressions),
    storylines,
    story: leadStoryOf(storylines),
    tranceIndex,
    huntingIndex,
    exitRisk,
    feedNarrowing,
    profileConfidence,
    persuadability,
    moodStep,
    attentionStep,
    topTopic,
    skipStreak,
    exp1,
    metrics,
    scores,
    persona,
    receipts: {
      predictionAccuracy: clamp01(predictionHitRate),
      co2Grams: co2Grams(activeMs),
      avgWatchMs: muD,
    },
  };
}
