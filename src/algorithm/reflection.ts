import { rabbitHoleOf } from "./rabbitHole";
import {
  isOrganicCategory,
  ORGANIC_CATEGORIES,
  SHOPPING_CATEGORIES,
  type OrganicCategory,
} from "../data/categories";
import { rungOf } from "../data/politics";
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
  /** One plain sentence under the name: what you did. */
  line: string;
  /** Three numbers from your run that show it: a label and its value. */
  why: readonly (readonly [string, string])[];
  /** Scores (0 to 1) for all seven personas. */
  scores: PersonaScores;
};

export type ReflectionMetrics = {
  r_comp: number;
  r_act: number;
  r_skip: number;
  r_auto: number;
  v_pace: number;
  r_rescue: number;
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
  c_ad: number;
  c_ad_rel: number;
  c_weak: number;
  c_int: number;
  m_loop: number;
  m_insp: number;
  m_ai: number;
  k_push: number;
  k_sel: number;
  k_ni: number;
  k_ad: number;
  g_push: number;
  g_delib: number;
  trueLoopCount: number;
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
  return pHeld >= 0 ? `STEP ${pHeld + 1} OF 5` : "NO STEP YET";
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
  const iShop = iOrg.filter((i) => SHOPPING_CATEGORIES.has(i.video.category));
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
  const r_auto =
    I.filter(
      (i) =>
        i.kinematics.exitMode === "auto" ||
        (cappedWatchRatio(i) >= 0.85 &&
          cappedWatchRatio(i) <= 1.24 &&
          !hasReaction(i)),
    ).length / N;
  const videosPerMin = N / Math.max(activeMs / 60_000, 1);
  const v_pace = ramp(videosPerMin, 5.5, 14.0);
  const r_rescue = ramp(organicRescues, 0, 4);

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

  const c_ad =
    iAd.length === 0
      ? 0
      : iAd.reduce((s, i) => s + Math.min(cappedWatchRatio(i), 1.2), 0) /
        (iAd.length + 1.0);
  const c_ad_rel = iAd.length === 0 ? 0 : clamp01(c_ad - 0.55 * r_comp + 0.3);
  const c_weak = iAd.length === 0 ? 0 : ramp(avgAdPremium, 0.5, 3.0);
  const c_int = ramp(
    iAd.reduce(
      (s, i) =>
        s +
        (i.interactions.saved ? 2 : 0) +
        (i.interactions.liked ? 1.5 : 0) +
        (i.interactions.pauses > 0 ? 1 : 0) +
        (i.interactions.shared ? 1 : 0),
      0,
    ) +
      0.65 *
        iShop.reduce(
          (s, i) =>
            s +
            (i.interactions.saved ? 1.5 : 0) +
            (i.interactions.liked ? 1 : 0),
          0,
        ),
    0,
    4.5,
  );

  const trueLoopCount = I.filter(
    (i) => cappedWatchRatio(i) >= REWATCH_RATIO,
  ).length;
  const maxWatchRatio = I.reduce(
    (mx, i) => Math.max(mx, cappedWatchRatio(i)),
    0,
  );
  const m_loop = ramp(trueLoopCount / N, 0.06, 0.32);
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
    r_auto,
    v_pace,
    r_rescue,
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
    c_ad,
    c_ad_rel,
    c_weak,
    c_int,
    m_loop,
    m_insp,
    m_ai,
    k_push,
    k_sel,
    k_ni,
    k_ad,
    g_push,
    g_delib,
    trueLoopCount,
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
    pushCount: iPush.length,
    pushSkippedCount,
    organicRescues,
    avgAdPremium,
    totalVideos: I.length,
    activeMs,
  };
}

/** Round-4 verified 7-way orthogonal persona scoring equations (0..1 each). */
export function scorePersonas(m: ReflectionMetrics): PersonaScores {
  const gFire = m.p_held >= 0 || m.commentsOpenedCount >= 2 ? 1.0 : 0.45;
  return {
    hermit: clamp01(
      0.36 * ramp(m.r_comp, 0.55, 0.94) +
        0.28 * (1 - ramp(m.r_act, 0.04, 0.28)) +
        0.2 * (1 - ramp(m.r_skip, 0.06, 0.38)) +
        0.16 * ramp(m.r_auto, 0.2, 0.72) -
        0.22 * ramp(m.h_watch, 0.32, 0.65) -
        0.24 * ramp(m.b_top, 0.42, 0.78) -
        0.18 * m.m_loop,
    ),
    firebrand: clamp01(
      gFire *
        (0.38 * ramp(m.h_watch, 0.22, 0.62) +
          0.34 * ramp(m.h_rung, 0.25, 0.82) +
          0.18 * m.h_eng +
          0.1 * ramp(m.p_held, 1.5, 4.0)),
    ),
    regular: clamp01(
      0.38 * m.b_top +
        0.24 * ramp(m.hhiStar, 0.14, 0.48) +
        0.2 * ramp(m.r_wild, 0.2, 0.75) +
        0.18 * ramp(m.r_comp_top, 0.55, 0.9) -
        0.18 * ramp(m.h_rung, 0.25, 0.7) -
        0.16 * ramp(m.c_ad_rel, 0.55, 0.85) -
        0.22 * ramp(m.r_auto, 0.35, 0.75),
    ),
    customer: clamp01(
      (0.36 * ramp(m.c_ad_rel, 0.25, 0.82) +
        0.34 * m.c_int +
        0.18 * m.c_weak +
        0.12 * ramp(m.c_ad, 0.4, 0.9)) *
        (m.c_int > 0 ? 1.0 : 0.5),
    ),
    skimmer: clamp01(
      0.42 * ramp(m.r_skip, 0.36, 0.74) +
        0.26 * m.v_pace +
        0.18 * m.r_rescue +
        0.14 * (1 - ramp(m.r_comp, 0.22, 0.58)) -
        0.22 * ramp(m.r_comp_top, 0.72, 0.95) * ramp(m.p_cluster, 0.45, 0.75),
    ),
    moth: clamp01(
      0.4 * m.m_loop +
        0.3 * m.m_insp +
        0.3 * m.m_ai -
        0.18 * ramp(m.h_rung, 0.55, 0.85),
    ),
    skeptic: clamp01(
      m.g_push *
        m.g_delib *
        (0.36 * ramp(m.k_push, 0.35, 0.85) +
          0.24 * m.k_sel +
          0.26 * m.k_ni +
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

function pct(value: number): string {
  return `${Math.round(clamp01(value) * 100)}%`;
}

const TOPIC_CAPS: Record<OrganicCategory, string> = {
  comedy: "COMEDY",
  animals: "ANIMALS",
  cooking: "COOKING",
  fitness: "FITNESS",
  gaming: "GAMING",
  finance: "MONEY",
  beauty: "BEAUTY",
  travel: "TRAVEL",
};

/** "3 TIMES", "ONCE", "NEVER". */
function times(count: number): string {
  return count === 0 ? "NEVER" : count === 1 ? "ONCE" : `${count} TIMES`;
}

/**
 * Picks the persona your run fits best and says why: one plain sentence
 * about what you did, and three numbers from your own run.
 */
export function personaOf(metrics: ReflectionMetrics): Persona {
  const scores = scorePersonas(metrics);
  const id = rankPersonas(scores)[0];

  switch (id) {
    case "hermit":
      return {
        id,
        name: "THE HERMIT",
        line: "You let the videos play and hardly touched the screen.",
        why: [
          ["LET PLAY TO THE END", pct(metrics.r_auto)],
          ["WATCHED PER VIDEO", pct(metrics.r_comp)],
          [
            "VIDEOS YOU REACTED TO",
            `${metrics.totalReactions} OF ${metrics.totalVideos}`,
          ],
        ],
        scores,
      };
    case "firebrand":
      return {
        id,
        name: "THE FIREBRAND",
        line: "You skipped the calm videos quickly and stayed on the angry ones.",
        why: [
          ["TIME ON ANGRY VIDEOS", pct(metrics.h_watch)],
          ["RABBIT HOLE", formatRungHeld(metrics.p_held)],
          ["OPENED THE COMMENTS", times(metrics.commentsOpenedCount)],
        ],
        scores,
      };
    case "regular":
      return {
        id,
        name: "THE REGULAR",
        line: "You kept going back to the topic you already liked.",
        why: [
          ["FAVOURITE TOPIC", TOPIC_CAPS[metrics.topTopic]],
          ["NEW TOPICS SKIPPED", pct(metrics.r_wild)],
          ["WATCHED PER FAVOURITE", pct(metrics.r_comp_top)],
        ],
        scores,
      };
    case "customer":
      return {
        id,
        name: "THE CUSTOMER",
        line: "You watched the ads almost as closely as the videos.",
        why: [
          ["ADS YOU WATCHED", `${metrics.adHeldCount} OF ${metrics.adCount}`],
          ["VIDEOS YOU SAVED", `${metrics.savedCount}`],
          // Bids are per 1,000 views; one ad is one view.
          ["EXTRA PAID PER AD", `€${(metrics.avgAdPremium / 1000).toFixed(3)}`],
        ],
        scores,
      };
    case "skimmer":
      return {
        id,
        name: "THE SKIMMER",
        line: "You moved on from most videos before they had really started.",
        why: [
          ["SKIPPED WITHIN 2 SECONDS", pct(metrics.r_skip)],
          ["VIDEOS A MINUTE", metrics.videosPerMin.toFixed(1)],
          ["IT TRIED TO KEEP YOU", times(metrics.organicRescues)],
        ],
        scores,
      };
    case "moth":
      return {
        id,
        name: "THE MOTH",
        line: "You kept rewatching the same videos instead of moving on.",
        why: [
          ["VIDEOS REWATCHED", `${metrics.trueLoopCount}`],
          [
            "LONGEST REWATCH",
            `${metrics.maxWatchRatio.toFixed(1)} TIMES ITS LENGTH`,
          ],
          ["SCROLLED BACK", times(metrics.revisitCount)],
        ],
        scores,
      };
    case "skeptic":
      return {
        id,
        name: "THE SKEPTIC",
        line: "You skipped what it pushed at you, and it wrote that down too.",
        why: [
          [
            "POLITICAL VIDEOS SKIPPED",
            `${metrics.pushSkippedCount} OF ${metrics.pushCount}`,
          ],
          ["ADS SKIPPED", pct(metrics.k_ad)],
          ["TAPPED NOT INTERESTED", times(metrics.notInterestedCount)],
        ],
        scores,
      };
  }
}
