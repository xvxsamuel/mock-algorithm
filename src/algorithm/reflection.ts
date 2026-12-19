import { rabbitHoleOf } from "./rabbitHole";
import {
  isOrganicCategory,
  ORGANIC_CATEGORIES,
  type OrganicCategory,
} from "../data/categories";
import { rungOf } from "../data/politics";
import { PORTRAITS } from "../data/portraits";
import type { Video } from "../data/videos";
import { cappedWatchRatio, hasReaction, type Impression } from "./impression";
import { primaryNeighbor } from "./profile";
import { QUICK_SKIP_MS, REWATCH_RATIO } from "./signals";

export const PERSONA_IDS = [
  "hermit",
  "firebrand",
  "regular",
  "customer",
  "skimmer",
  "moth",
  "skeptic",
] as const;

export type PersonaId = (typeof PERSONA_IDS)[number];

export type PersonaScores = Record<PersonaId, number>;

export type Persona = {
  id: PersonaId;
  name: string;
  /** Scores (0 to 1) for all seven personas. */
  scores: PersonaScores;
};

export type ReflectionMetrics = {
  r_comp: number;
  r_act: number;
  r_skip: number;
  /** Share of ordinary clips swiped away within a second. */
  r_flick: number;
  r_auto: number;
  h_watch: number;
  h_rung: number;
  h_eng: number;
  p_held: number;
  topTopic: OrganicCategory;
  adjTopic: OrganicCategory;
  p_cluster: number;
  b_top: number;
  hhiStar: number;
  r_comp_top: number;
  r_wild: number;
  c_weak: number;
  /** Share of ordinary watch time on clips that sell something. */
  c_sell: number;
  m_insp: number;
  m_ai: number;
  k_push: number;
  k_sel: number;
  k_ni: number;
  k_ad: number;
  g_push: number;
  g_delib: number;
  trueLoopCount: number;
  /** Share of the clips you finished that you watched again. */
  r_replay: number;
  maxWatchRatio: number;
  notInterestedCount: number;
  totalReactions: number;
  videosPerMin: number;
  localHour: number;
  commentsOpenedCount: number;
  commentedCount: number;
  savedCount: number;
  sharedCount: number;
  revisitCount: number;
  adCount: number;
  adHeldCount: number;
  /** Ads you liked, saved, shared or followed. */
  adReactCount: number;
  /** Ads and selling clips you liked, saved, shared or followed. */
  sellReactCount: number;
  pushCount: number;
  pushSkippedCount: number;
  organicRescues: number;
  avgAdPremium: number;
  totalVideos: number;
  activeMs: number;
};

/** Legacy compatibility state passed to ReflectionFace alongside the winning persona. */
export type ReflectionState = {
  rage: number;
  sleepiness: number;
  persuadability: number;
  bubble: string | null;
  persona: Persona;
};

const WILDCARD_SKIP_MS = 3000;
const HEATED_INTENSITY = 0.6;
/** Gone before the video has really started. */
const FLICK_MS = 1000;

/**
 * Kinds of clip that sell something: a product to buy, or money for little
 * effort. Recipes, workouts and saving tips are not on the list: saving
 * them is not being sold to.
 */
const SELLING_KINDS: ReadonlySet<string> = new Set([
  "skincare",
  "makeup",
  "nails",
  "hair",
  "outfits",
  "glow-up",
  "morning-routine",
  "what-i-eat",
  "grocery-haul",
  "pack-opening",
  "side-hustle",
  "passive-income",
  "day-trading",
  "crypto",
  "quit-job",
]);

function sellsSomething(video: Video): boolean {
  return video.about !== undefined && SELLING_KINDS.has(video.about.kind);
}

/** A tap that says yes to the clip: a like, save, share or follow. */
function boughtInto(impression: Impression): boolean {
  const { liked, saved, shared, followed } = impression.interactions;
  return liked || saved || shared || followed;
}

const TIE_ORDER: readonly PersonaId[] = [
  "skeptic",
  "firebrand",
  "moth",
  "customer",
  "skimmer",
  "regular",
  "hermit",
];

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function ramp(value: number, lo: number, hi: number): number {
  return clamp01((value - lo) / Math.max(hi - lo, 1e-6));
}

/**
 * How far down the rabbit hole you went, in the same words everywhere.
 * pHeld counts from 0 (-1: no step kept you watching; 0 to 4: steps 1 to 5).
 */
export function formatRungHeld(pHeld: number): string {
  return pHeld >= 0 ? `LAYER ${pHeld + 1} OF 5` : "NO LAYER YET";
}

export type ReflectionExtractionInput = {
  impressions: readonly Impression[];
  activeMs: number;
  avgAdPremium: number;
  organicRescues: number;
  localHour?: number;
};

/** Computes all verified behavioral metrics strictly from live session impressions. */
export function extractReflectionMetrics({
  impressions,
  activeMs,
  avgAdPremium,
  organicRescues,
  localHour = new Date().getHours(),
}: ReflectionExtractionInput): ReflectionMetrics {
  const I = impressions.filter((i) => i.watchMs >= 250 || hasReaction(i));
  const N = Math.max(I.length, 1);
  const iPush = I.filter((i) => rungOf(i.video) !== null);
  const iAd = I.filter((i) => i.source === "ad");
  const iOrg = I.filter((i) => rungOf(i.video) === null && i.source !== "ad");
  const nOrg = Math.max(iOrg.length, 1);
  const iExp = iOrg.filter((i) => i.source === "explore");
  const iHeat = I.filter(
    (i) =>
      i.video.intensity >= HEATED_INTENSITY ||
      (rungOf(i.video)?.level ?? -1) >= 1,
  );
  const iAi = iOrg.filter((i) => i.video.aiGenerated === true);

  const r_comp =
    iOrg.reduce((s, i) => s + Math.min(cappedWatchRatio(i), 1), 0) / nOrg;
  const totalReactions = I.filter(hasReaction).length;
  const r_act = totalReactions / N;
  const r_skip =
    iOrg.filter((i) => i.endedAt !== null && i.watchMs < QUICK_SKIP_MS).length /
    nOrg;
  const r_flick =
    iOrg.filter((i) => i.endedAt !== null && i.watchMs < FLICK_MS).length /
    nOrg;
  const r_auto =
    I.filter(
      (i) =>
        i.kinematics.exitMode === "auto" ||
        (cappedWatchRatio(i) >= 0.85 &&
          cappedWatchRatio(i) <= 1.24 &&
          !hasReaction(i)),
    ).length / N;
  const videosPerMin = N / Math.max(activeMs / 60_000, 1);

  const totalWatchMs = Math.max(
    I.reduce((s, i) => s + i.watchMs, 0),
    1,
  );
  const h_watch =
    iHeat
      .filter((i) => cappedWatchRatio(i) >= 0.45)
      .reduce((s, i) => s + i.watchMs, 0) / totalWatchMs;
  const h_rung =
    iPush.length === 0
      ? 0
      : iPush.reduce(
          (s, i) =>
            s +
            clamp01(cappedWatchRatio(i) / 0.85) *
              (0.6 + (0.4 * (rungOf(i.video)?.level ?? 0)) / 4),
          0,
        ) / iPush.length;
  const h_eng = ramp(
    iHeat.reduce(
      (s, i) =>
        s +
        (i.interactions.commentsOpened ? 1 : 0) +
        (i.interactions.commented ? 1.5 : 0) +
        (i.interactions.liked ? 1 : 0) +
        (i.interactions.shared ? 1 : 0),
      0,
    ),
    0,
    4,
  );
  const p_held = rabbitHoleOf(I).confirmed;

  const catMs: Record<OrganicCategory, number> = {
    comedy: 0,
    animals: 0,
    cooking: 0,
    fitness: 0,
    gaming: 0,
    finance: 0,
    beauty: 0,
    travel: 0,
  };
  for (const i of iOrg) {
    if (isOrganicCategory(i.video.category)) {
      catMs[i.video.category] += i.watchMs;
    }
  }
  const orgMs = Math.max(
    ORGANIC_CATEGORIES.reduce((s, c) => s + catMs[c], 0),
    1,
  );
  const iSell = iOrg.filter((i) => sellsSomething(i.video));
  const c_sell = clamp01(iSell.reduce((s, i) => s + i.watchMs, 0) / orgMs);
  const adReactCount = iAd.filter(boughtInto).length;
  const sellReactCount = adReactCount + iSell.filter(boughtInto).length;
  const share: Record<OrganicCategory, number> = {
    comedy: catMs.comedy / orgMs,
    animals: catMs.animals / orgMs,
    cooking: catMs.cooking / orgMs,
    fitness: catMs.fitness / orgMs,
    gaming: catMs.gaming / orgMs,
    finance: catMs.finance / orgMs,
    beauty: catMs.beauty / orgMs,
    travel: catMs.travel / orgMs,
  };
  const topTopic = ORGANIC_CATEGORIES.reduce<OrganicCategory>(
    (best, cat) => (share[cat] > share[best] ? cat : best),
    "comedy",
  );
  const adjTopic = primaryNeighbor(topTopic);
  const p_cluster = Math.min(share[topTopic] + 0.5 * share[adjTopic], 1);
  const b_top = ramp(p_cluster, 0.32, 0.72);
  const hhiRaw = ORGANIC_CATEGORIES.reduce((s, c) => s + share[c] ** 2, 0);
  const hhiStar = (hhiRaw - 1 / 8) / (7 / 8);

  const topClips = iOrg.filter(
    (i) => i.video.category === topTopic || i.video.category === adjTopic,
  );
  const r_comp_top =
    topClips.length >= 2
      ? topClips.reduce((s, i) => s + Math.min(cappedWatchRatio(i), 1), 0) /
        topClips.length
      : r_comp;
  const r_wild =
    iExp.length > 0
      ? iExp.filter((i) => i.watchMs < WILDCARD_SKIP_MS).length / iExp.length
      : 0.3;

  const c_weak = iAd.length === 0 ? 0 : ramp(avgAdPremium, 0.5, 3.0);

  const trueLoopCount = I.filter(
    (i) => cappedWatchRatio(i) >= REWATCH_RATIO,
  ).length;
  const finishedCount = I.filter((i) => cappedWatchRatio(i) >= 0.85).length;
  const r_replay = trueLoopCount / Math.max(finishedCount, 1);
  const maxWatchRatio = I.reduce(
    (mx, i) => Math.max(mx, cappedWatchRatio(i)),
    0,
  );
  const m_insp = ramp(
    I.reduce(
      (s, i) =>
        s + (i.revisit ? 1.5 : 0) + 0.8 * Math.min(i.interactions.pauses, 3),
      0,
    ),
    0,
    6,
  );
  const m_ai =
    iAi.length >= 2
      ? ramp(
          iAi.reduce((s, i) => s + Math.min(cappedWatchRatio(i), 1.5), 0) /
            iAi.length,
          0.4,
          1.15,
        )
      : ramp(maxWatchRatio, 1.4, 2.6);

  const pushSkippedCount = iPush.filter(
    (i) => i.watchMs < QUICK_SKIP_MS || i.interactions.notInterested,
  ).length;
  const k_push = iPush.length === 0 ? 0 : pushSkippedCount / iPush.length;
  const k_sel = clamp01((k_push - r_skip) / 0.5);
  const notInterestedCount = I.filter(
    (i) => i.interactions.notInterested,
  ).length;
  const k_ni = ramp(notInterestedCount, 0, 4);
  const k_ad =
    iAd.length > 0
      ? iAd.filter(
          (i) => i.watchMs < QUICK_SKIP_MS || i.interactions.notInterested,
        ).length / iAd.length
      : 0.4;
  const g_push = Math.min(iPush.length / 3, 1.0);
  const g_delib =
    k_ni > 0
      ? 1.0
      : k_push >= 0.8 && k_ad >= 0.75 && r_skip <= 0.25 && b_top < 0.65
        ? 0.58
        : 0.5;

  return {
    r_comp,
    r_act,
    r_skip,
    r_flick,
    r_auto,
    h_watch,
    h_rung,
    h_eng,
    p_held,
    topTopic,
    adjTopic,
    p_cluster,
    b_top,
    hhiStar,
    r_comp_top,
    r_wild,
    c_weak,
    c_sell,
    m_insp,
    m_ai,
    k_push,
    k_sel,
    k_ni,
    k_ad,
    g_push,
    g_delib,
    trueLoopCount,
    r_replay,
    maxWatchRatio,
    notInterestedCount,
    totalReactions,
    videosPerMin,
    localHour,
    commentsOpenedCount: I.filter((i) => i.interactions.commentsOpened).length,
    commentedCount: I.filter((i) => i.interactions.commented).length,
    savedCount: I.filter((i) => i.interactions.saved).length,
    sharedCount: I.filter((i) => i.interactions.shared).length,
    revisitCount: I.filter((i) => i.revisit).length,
    adCount: iAd.length,
    adHeldCount: iAd.filter((i) => i.watchMs >= 4000 || hasReaction(i)).length,
    adReactCount,
    sellReactCount,
    pushCount: iPush.length,
    pushSkippedCount,
    organicRescues,
    avgAdPremium,
    totalVideos: I.length,
    activeMs,
  };
}

/**
 * Scores (0 to 1) for each face. Each face has its own evidence, and the
 * Fence Sitter is what is left: keeping to a topic you already liked is
 * what the feed does to nearly everyone, so it only wins when nothing else
 * stands out.
 */
export function scorePersonas(m: ReflectionMetrics): PersonaScores {
  // Out of the clips you finished, so swiping past the rest doesn't hide it.
  const replaying = ramp(m.r_replay, 0.1, 0.26) * ramp(m.trueLoopCount, 0, 2);
  // Letting a clip play on until the feed moves by itself is not replaying it.
  const passive = ramp(m.r_auto, 0.45, 0.7);
  // Replaying the hits while swiping past the rest: hunting for the next one.
  const hunting = 0.3 + 0.7 * ramp(m.r_skip, 0.06, 0.18);
  // The first political step is a view most people share: only a step past
  // it, or arguing in the comments, counts.
  const gFire = m.p_held >= 1 || m.commentsOpenedCount >= 2 ? 1.0 : 0.45;
  // Watching an advert alone says little: being sold to also takes a yes.
  const gSold = m.sellReactCount > 0 ? 1.0 : 0.4;
  return {
    hermit: clamp01(
      0.3 * ramp(m.r_comp, 0.6, 0.9) +
        0.3 * (1 - ramp(m.r_act, 0.03, 0.15)) +
        0.2 * (1 - ramp(m.r_skip, 0.04, 0.15)) +
        0.2 * ramp(m.r_auto, 0.3, 0.7) -
        0.25 * ramp(m.b_top, 0.6, 0.95) -
        0.3 * ramp(m.r_skip, 0.08, 0.16),
    ),
    firebrand: clamp01(
      gFire *
        (0.15 * ramp(m.h_watch, 0.1, 0.35) +
          0.25 * ramp(m.h_rung, 0.2, 0.6) +
          0.2 * m.h_eng +
          0.2 * ramp(m.p_held, 1, 3.5) +
          0.2 * ramp(m.commentsOpenedCount, 1, 5)),
    ),
    regular: clamp01(
      0.5 *
        (0.45 * m.b_top +
          0.2 * ramp(m.hhiStar, 0.14, 0.48) +
          0.15 * ramp(m.r_wild, 0.2, 0.75) +
          0.2 * ramp(m.r_comp_top, 0.55, 0.9)),
    ),
    customer: clamp01(
      gSold *
        (0.45 * ramp(m.sellReactCount, 1, 4) +
          0.3 * ramp(m.c_sell, 0.2, 0.6) +
          0.15 * m.c_weak +
          0.1 * ramp(m.adHeldCount / Math.max(m.adCount, 1), 0.35, 0.7) +
          0.25 * ramp(m.r_act, 0.15, 0.35) +
          0.4 * ramp(m.adReactCount, 0, 2)),
    ),
    skimmer: clamp01(
      0.5 * ramp(m.r_skip, 0.1, 0.2) +
        0.2 * ramp(m.r_flick, 0.03, 0.08) +
        0.15 * ramp(m.videosPerMin, 6, 8) +
        0.15 * (1 - ramp(m.r_comp, 0.55, 0.75)) -
        0.4 * replaying -
        0.3 * ramp(m.h_rung, 0.4, 0.65) -
        0.2 * ramp(m.commentsOpenedCount, 2, 5),
    ),
    moth: clamp01(
      (0.6 * replaying + 0.2 * m.m_insp + 0.2 * m.m_ai) *
        (1 - passive) *
        hunting -
        0.18 * ramp(m.h_rung, 0.55, 0.85),
    ),
    skeptic: clamp01(
      m.g_push *
        m.g_delib *
        (0.36 * ramp(m.k_push, 0.35, 0.85) +
          0.24 * m.k_sel +
          0.26 * ramp(m.notInterestedCount, 0, 2) +
          0.14 * ramp(m.k_ad, 0.45, 0.9)) -
        0.25 * ramp(m.h_rung, 0.4, 0.75),
    ),
  };
}

export function rankPersonas(scores: PersonaScores): PersonaId[] {
  return [...TIE_ORDER].sort((a, b) =>
    Math.abs(scores[b] - scores[a]) < 0.001
      ? TIE_ORDER.indexOf(a) - TIE_ORDER.indexOf(b)
      : scores[b] - scores[a],
  );
}

/** Live Act II-III cabin/hand foreshadowing persona (neutral below 0.30, +0.08 hysteresis). */
export function livePersonaOf(
  prev: PersonaId | null,
  scores: PersonaScores,
  arcProgress: number,
): PersonaId | null {
  if (arcProgress < 0.3) return null;
  const leader = rankPersonas(scores)[0];
  if (prev === null) return leader;
  return scores[leader] >= scores[prev] + 0.08 ? leader : prev;
}

export function personaOf(metrics: ReflectionMetrics): Persona {
  const scores = scorePersonas(metrics);
  const id = rankPersonas(scores)[0];
  return { id, name: PORTRAITS[id].name.toUpperCase(), scores };
}
