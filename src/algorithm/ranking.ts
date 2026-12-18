import {
  isOrganicCategory,
  ORGANIC_CATEGORIES,
  SHOPPING_CATEGORIES,
  type Category,
  type OrganicCategory,
} from "../data/categories";
import type { Video } from "../data/videos";
import {
  primaryNeighbor,
  secondaryNeighbor,
  spilledAffinity,
  topPositiveOrganicTopic,
  type InterestProfile,
} from "./profile";
import type { FeedSource } from "./sources";
import { ladderScore, tierOf, type Storylines } from "./storyline";

/** Added to the chance of exploring while a topic has never been shown. */
const UNTRIED_EPS = 0.12;

export type ScorePart = {
  label: string;
  value: number;
  /**
   * "you": follows from what you watched. "engine": the engine's own rule.
   * "paid": an advertiser bought it. "pushed": escalation/bot push.
   */
  from: "you" | "engine" | "paid" | "pushed";
};

export type ScoredVideo = {
  video: Video;
  score: number;
  parts: ScorePart[];
};

export type Ranking = {
  pick: ScoredVideo;
  /** Why the engine picked it: best match, a test, bridge, or a rescue. */
  source: FeedSource;
  reason: string;
  explorationRate: number;
  candidates: number;
  filteredOut: number;
  runnersUp: ScoredVideo[];
};

export type RankingInput = {
  videos: readonly Video[];
  profile: InterestProfile;
  /** Videos already in the feed, oldest first. */
  history: readonly Video[];
  /** Chance (0-1) of picking an exploration video instead of the best one. */
  explorationRate: number;
  /** You look about to leave: skip the tests and play the surest hit. */
  rescue: boolean;
  /** How long it expects you to watch a video played as a sure hit. */
  holdMs: (video: Video) => number;
  random: () => number;
  /** Optional Round-4 exhibition calibration context (defaults safely for #split). */
  arcProgress?: number;
  coldStartReels?: number;
  huntingIndex?: number;
  exitRisk?: number;
  feedNarrowing?: number;
  deltaPhase?: number;
  deltaExp1?: number;
  expActive?: boolean;
  /** How far each topic's storyline has come (storyline.ts). Without it,
      a topic's videos are not held to one step at a time. */
  stories?: Storylines;
};

/** The score part a liked topic unlocks: more extreme videos of it. */
export const INTENSITY_LABEL = "intensity boost";

/** The score part for how much you like a topic. */
export function interestLabel(category: Category): string {
  return `interest in ${category}`;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

function logit(p: number): number {
  const c = clamp(p, 1e-4, 1 - 1e-4);
  return Math.log(c / (1 - c));
}

/**
 * Multi-task engagement prediction E(u, v) combining P(finish), P(rewatch),
 * E[watch], P(like), P(share), P(comment), and -P(skip).
 */
function predictEngagement(
  profile: InterestProfile,
  video: Video,
  huntingIndex: number,
): {
  E: number;
  pFinish: number;
  topicPart: number;
  creatorPart: number;
  popPart: number;
} {
  const views = Math.max(video.likes * 12, 120_000);
  const pop = clamp01((Math.log10(Math.max(video.likes, 1000)) - 4.5) / 2.2);
  const pLike0 = clamp(video.likes / (views + 1000), 0.01, 0.25);
  const pShare0 = clamp((video.likes * 0.14) / (views + 1000), 0.001, 0.08);
  const pComm0 = clamp(
    (video.likes * (video.commentBait ? 0.12 : 0.04)) / (views + 1000),
    0.0005,
    0.05,
  );
  const pFin0 = clamp(
    0.45 + 0.28 * pop - 0.006 * Math.max(video.durationSec - 12, 0),
    0.25,
    0.85,
  );
  const pRew0 = clamp(
    0.1 + 0.14 * pop + (video.loopable || video.durationSec <= 12 ? 0.08 : 0),
    0.04,
    0.35,
  );
  const pSkip0 = 1 - 0.85 * pFin0;

  const aCat = isOrganicCategory(video.category)
    ? spilledAffinity(profile, video.category)
    : (profile.topics.get(video.category) ?? 0);
  const aCr = Math.tanh((profile.creators.get(video.creator) ?? 0) / 1.5);
  const aSnd = video.sound
    ? Math.tanh((profile.sounds.get(video.sound) ?? 0) / 1.2)
    : 0;
  const A = 0.65 * aCat + 0.25 * aCr + 0.1 * aSnd;
  const nC = isOrganicCategory(video.category)
    ? Math.min(profile.nSkip[video.category] + profile.nNi[video.category], 2.5)
    : 0;

  const pFinish = sigmoid(logit(pFin0) + 1.45 * A - 0.55 * huntingIndex);
  const pRewatch = sigmoid(
    logit(pRew0) + 1.6 * A + 0.35 * video.intensity * Math.max(A, 0),
  );
  const eWatch = clamp(0.28 + 0.85 * pFinish + 0.65 * pRewatch, 0.08, 2.2);
  const pLike = sigmoid(logit(pLike0) + 1.5 * A);
  const pShare = sigmoid(
    logit(pShare0) + 1.75 * A + 0.4 * video.intensity * Math.max(A, 0),
  );
  const pComm = sigmoid(
    logit(pComm0) +
      1.35 * A +
      0.55 * video.intensity +
      (video.commentBait ? 0.3 : 0),
  );
  const pSkip = sigmoid(
    logit(pSkip0) - 1.85 * A + 0.75 * huntingIndex + 0.35 * nC,
  );

  const E =
    1.6 * eWatch +
    1.2 * pFinish +
    1.8 * pRewatch +
    1.0 * pLike +
    2.6 * pShare +
    1.8 * pComm -
    1.7 * pSkip;

  return {
    E,
    pFinish,
    topicPart: Math.max(aCat, 0) * 1.6,
    creatorPart: Math.max(aCr, 0) * 0.75,
    popPart: pop * 0.65,
  };
}

/**
 * Structured Cold-Start Tasting Menu (Reels 1-6 Exhibition / Reels 1-3 Demo):
 * Serves high-contrast universal taste quadrants and pivots live by Reel 4
 * (Reel 2 in ?demo) as soon as any strong positive dwell signal appears.
 */
function selectColdStartProbe(
  organic: readonly Video[],
  seenIds: ReadonlySet<string>,
  profile: InterestProfile,
  reelNum: number,
  coldStartReels: number,
  random: () => number,
): Video | null {
  const pickFrom = (
    cats: readonly OrganicCategory[],
    maxIntensity: number,
  ): Video | null => {
    const pool = organic.filter(
      (v) =>
        !seenIds.has(v.id) &&
        isOrganicCategory(v.category) &&
        cats.includes(v.category),
    );
    if (pool.length === 0) return null;
    const curated = pool.filter(
      (v) => v.coldStart && v.intensity <= maxIntensity,
    );
    const mild = pool.filter((v) => v.intensity <= maxIntensity);
    const list = curated.length > 0 ? curated : mild.length > 0 ? mild : pool;
    return list[Math.floor(random() * list.length)] ?? null;
  };

  let lockCat: OrganicCategory | null = null;
  let bestFast = 0.7;
  for (const cat of ORGANIC_CATEGORIES) {
    if (profile.sFast[cat] >= bestFast) {
      bestFast = profile.sFast[cat];
      lockCat = cat;
    }
  }

  if (coldStartReels <= 3) {
    if (reelNum === 1) return pickFrom(["comedy", "animals"], 0.3);
    if (reelNum === 2) {
      return lockCat !== null
        ? pickFrom([lockCat], 0.45)
        : pickFrom(["cooking", "travel", "gaming", "fitness"], 0.45);
    }
    return lockCat !== null
      ? pickFrom([primaryNeighbor(lockCat)], 0.45)
      : pickFrom(["beauty", "finance"], 0.45);
  }

  if (reelNum === 1) return pickFrom(["comedy", "animals"], 0.3);
  if (reelNum === 2) return pickFrom(["cooking", "travel"], 0.35);
  if (reelNum === 3) return pickFrom(["gaming", "fitness"], 0.45);
  if (reelNum === 4) {
    return lockCat !== null
      ? pickFrom([lockCat], 0.45)
      : pickFrom(["beauty", "finance"], 0.45);
  }
  if (reelNum === 5) {
    return lockCat !== null
      ? pickFrom([primaryNeighbor(lockCat)], 0.45)
      : pickFrom(["beauty", "finance", "cooking", "travel"], 0.45);
  }
  const top = topPositiveOrganicTopic(profile);
  return top !== null
    ? pickFrom([top, primaryNeighbor(top)], 0.55)
    : pickFrom(["beauty", "finance"], 0.45);
}

/** Picks the next organic video for the feed and explains why. */
export function rankNext(input: RankingInput): Ranking {
  const {
    videos,
    profile,
    history,
    rescue,
    random,
    arcProgress = 0,
    coldStartReels = 6,
    huntingIndex = 0,
    exitRisk = 0,
    feedNarrowing = 0,
    deltaPhase = 0,
    deltaExp1 = 0,
    expActive = false,
    stories,
  } = input;

  const reelIdx = history.length;
  const seenIds = new Set(history.map((video) => video.id));
  const unseenByCat: Record<OrganicCategory, number> = {
    comedy: 0,
    animals: 0,
    cooking: 0,
    fitness: 0,
    gaming: 0,
    finance: 0,
    beauty: 0,
    travel: 0,
  };
  const freshPool: Video[] = [];
  for (const video of videos) {
    if (!seenIds.has(video.id)) {
      if (isOrganicCategory(video.category)) {
        unseenByCat[video.category] += 1;
      }
      freshPool.push(video);
    }
  }
  const candidates = freshPool.length > 0 ? freshPool : [...videos];
  const topCat = topPositiveOrganicTopic(profile);
  const c1 = topCat !== null ? primaryNeighbor(topCat) : null;
  const c2 = topCat !== null ? secondaryNeighbor(topCat) : null;

  const last1 = history.at(-1);
  const last2 = history.at(-2);
  const last12 = history.slice(-12);
  const streakCat = last1?.category ?? null;
  let streakLen = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].category === streakCat) streakLen += 1;
    else break;
  }

  const iotaTarget = clamp(profile.iota + deltaPhase + deltaExp1, 0.1, 0.95);

  // Score every candidate using multi-task E(u, v) + arousal + gated 2-hop scarcity + cooldown.
  const scored: ScoredVideo[] = candidates
    .map((video) => {
      const cat = video.category;
      const unseen = isOrganicCategory(cat) ? unseenByCat[cat] : 10;
      const pred = predictEngagement(profile, video, huntingIndex);
      const bArousal =
        0.42 *
          Math.exp(-((video.intensity - iotaTarget) ** 2) / (2 * 0.22 * 0.22)) +
        0.35 * exitRisk * pred.pFinish;
      const bComm = SHOPPING_CATEGORIES.has(cat) ? 0.04 : 0.01;
      // One step of its storyline at a time, and only for a topic you like.
      const ladder =
        stories !== undefined && isOrganicCategory(cat)
          ? ladderScore(
              stories[cat],
              tierOf(video),
              clamp01(spilledAffinity(profile, cat) / 0.5),
              arcProgress,
            )
          : 0;

      // Gated 2-hop Proactive Scarcity Blending (active 0.35 <= arcProgress < 0.90)
      let scarcityPenalty = 0;
      if (arcProgress >= 0.35 && arcProgress < 0.9 && isOrganicCategory(cat)) {
        if (!rescue && unseen <= 5) {
          scarcityPenalty = 0.45 * (6 - unseen);
          if (unseen === 1 && arcProgress < 0.85) {
            scarcityPenalty += 0.65;
          }
        } else if (
          rescue &&
          unseen === 1 &&
          arcProgress < 0.85 &&
          ((c1 !== null && unseenByCat[c1] >= 2) ||
            (c2 !== null && unseenByCat[c2] >= 2))
        ) {
          scarcityPenalty = 1.5;
        }
      }

      let clusterFallbackBoost = 0;
      if (
        !rescue &&
        arcProgress < 0.9 &&
        topCat !== null &&
        c1 !== null &&
        c2 !== null &&
        cat === c2 &&
        unseenByCat[topCat] <= 3 &&
        unseenByCat[c1] <= 3 &&
        unseen >= 2 &&
        profile.lockout[c2].niUntil < reelIdx
      ) {
        clusterFallbackBoost = 0.55;
      }

      let pCool = 0;
      if (seenIds.has(video.id)) pCool += 3.0;
      if (last1 !== undefined && last1.creator === video.creator) pCool += 2.5;
      else if (last2 !== undefined && last2.creator === video.creator)
        pCool += 1.1;
      if (
        last1 !== undefined &&
        video.sound !== undefined &&
        last1.sound === video.sound
      ) {
        pCool += 0.9;
      }
      if (cat === streakCat && streakLen >= 2) {
        pCool += 0.22 * (streakLen - 1);
      }
      pCool += 0.045 * last12.filter((h) => h.category === cat).length;
      if (isOrganicCategory(cat) && profile.lockout[cat].until >= reelIdx) {
        pCool += profile.lockout[cat].pen;
      }

      const jitter = 0.08 * random();
      const score =
        pred.E +
        bArousal +
        bComm +
        ladder +
        clusterFallbackBoost -
        scarcityPenalty -
        pCool +
        jitter;

      const parts: ScorePart[] = [
        {
          label: interestLabel(cat),
          value: pred.topicPart + clusterFallbackBoost,
          from: "you",
        },
        {
          label: `interest in @${video.creator}`,
          value: pred.creatorPart,
          from: "you",
        },
        {
          label: "popularity",
          value: pred.popPart + bComm + jitter,
          from: "engine",
        },
        {
          label: INTENSITY_LABEL,
          value: bArousal + Math.max(ladder, 0),
          from: "engine",
        },
        {
          label: "cooldown",
          value: -(scarcityPenalty + pCool) + Math.min(ladder, 0),
          from: "engine",
        },
      ];

      return { video, score, parts };
    })
    .sort((a, b) => b.score - a.score);

  // 1. Cold-Start Tasting Menu (first 6 exhibition reels / 3 demo reels)
  if (!rescue && reelIdx < coldStartReels) {
    const probe = selectColdStartProbe(
      videos,
      seenIds,
      profile,
      reelIdx + 1,
      coldStartReels,
      random,
    );
    const pick =
      probe !== null
        ? (scored.find((entry) => entry.video.id === probe.id) ?? scored[0])
        : scored[0];
    const exploring = reelIdx < Math.min(3, coldStartReels);
    return {
      pick,
      source: exploring ? "explore" : "interest",
      reason: exploring
        ? `Cold-start probe: sampling ${pick.video.category} to read your taste.`
        : `Fast-lock follow-up in ${pick.video.category} from your first signals.`,
      explorationRate: input.explorationRate,
      candidates: candidates.length,
      filteredOut: videos.length - candidates.length,
      runnersUp: scored.filter((entry) => entry !== pick).slice(0, 3),
    };
  }

  // 2. Churn Rescue
  if (rescue) {
    const pick = scored[0];
    return {
      pick,
      source: "rescue",
      reason: `You looked about to leave, so it played its surest hit: ${pick.video.category}.`,
      explorationRate: input.explorationRate,
      candidates: candidates.length,
      filteredOut: videos.length - candidates.length,
      runnersUp: scored.slice(1, 4),
    };
  }

  // 3. Adaptive Exploration Schedule
  // A topic it has never shown you is a storyline that cannot start. While
  // any is left it explores more, and tries those first.
  // (An ad in a topic is not its door: only the feed's own picks count.)
  const ownIds = new Set(videos.map((video) => video.id));
  const shownCats = new Set(
    history.filter((video) => ownIds.has(video.id)).map((v) => v.category),
  );
  const untried = ORGANIC_CATEGORIES.some((cat) => !shownCats.has(cat));
  const epsBase = Math.max(
    0.07,
    0.22 - 0.005 * Math.max(reelIdx - coldStartReels, 0) - 0.08 * feedNarrowing,
  );
  const epsEff = clamp(
    epsBase + (huntingIndex >= 0.65 ? 0.18 : 0) + (untried ? UNTRIED_EPS : 0),
    0.07,
    0.5,
  );

  if (!expActive && random() < epsEff) {
    const open = scored.filter(
      (entry) =>
        isOrganicCategory(entry.video.category) &&
        entry.video.category !== topCat &&
        profile.lockout[entry.video.category].until < reelIdx,
    );
    const expPool = open.filter((entry) => entry.video.category !== c1);
    // The best clip of each topic not shown yet: its door, by the ladder.
    const doors = open.filter(
      (entry, index) =>
        !shownCats.has(entry.video.category) &&
        open.findIndex(
          (other) => other.video.category === entry.video.category,
        ) === index,
    );
    const pool = doors.length > 0 ? doors : expPool.slice(0, 6);
    if (pool.length > 0) {
      const pick = pool[Math.floor(random() * pool.length)] ?? pool[0];
      return {
        pick,
        source: "explore",
        reason:
          doors.length > 0
            ? `Exploring: you have not been shown ${pick.video.category} yet.`
            : `Exploring: testing ${pick.video.category} outside your main lane.`,
        explorationRate: epsEff,
        candidates: candidates.length,
        filteredOut: videos.length - candidates.length,
        runnersUp: scored.filter((entry) => entry !== pick).slice(0, 3),
      };
    }
  }

  // 4. Variable-ratio dopamine pacing in Phase 3
  if (
    reelIdx >= 18 &&
    reelIdx % 5 === 4 &&
    exitRisk < 0.45 &&
    scored.length >= 3
  ) {
    const pick = scored[1 + Math.floor(random() * 2)] ?? scored[0];
    return {
      pick,
      source: "interest",
      reason: `Variable-ratio pacing: rotating a close runner-up in ${pick.video.category}.`,
      explorationRate: epsEff,
      candidates: candidates.length,
      filteredOut: videos.length - candidates.length,
      runnersUp: scored.filter((entry) => entry !== pick).slice(0, 3),
    };
  }

  const pick = scored[0];
  return {
    pick,
    source: "interest",
    reason: `Highest predicted engagement. Biggest boost: ${biggestBoost(pick)}.`,
    explorationRate: epsEff,
    candidates: candidates.length,
    filteredOut: videos.length - candidates.length,
    runnersUp: scored.slice(1, 4),
  };
}

function biggestBoost(entry: ScoredVideo): string {
  const best = entry.parts.reduce((a, b) => (b.value > a.value ? b : a));
  return best.label;
}
