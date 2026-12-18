import {
  isOrganicCategory,
  ORGANIC_CATEGORIES,
  type Category,
  type OrganicCategory,
} from "../data/categories";
import type { Video } from "../data/videos";
import type { Impression } from "./impression";
import { endedByItself, PASSIVE_AFTER, readSignals } from "./signals";

/** Legacy decay export retained for causeOfPick weighting. */
export const MEMORY_DECAY = 0.9;

/** How much of the fast layer the slow one takes in, every five videos... */
const SLOW_GAIN = 0.6;
/** ...and how much the slow layer counts next to the fast one. Together they
    keep a topic you stayed on twice in mind for the whole session, also
    when ten videos of something else came in between. */
const SLOW_WEIGHT = 0.8;
/** What the last videos did fades this fast: one swipe halves it. */
const HOT_DECAY = 0.5;
/** Kinds and themes fade slowly: they are what a session is about. */
const DETAIL_DECAY = 0.95;

/** Lightweight co-watch topic adjacency matrix (8x8 organic clusters). */
export const ADJACENCY_MATRIX: Record<
  OrganicCategory,
  Partial<Record<OrganicCategory, number>>
> = {
  comedy: {
    animals: 0.42,
    cooking: 0.14,
    fitness: 0.1,
    gaming: 0.4,
    finance: 0.08,
    beauty: 0.12,
    travel: 0.16,
  },
  animals: {
    comedy: 0.42,
    cooking: 0.18,
    fitness: 0.08,
    gaming: 0.12,
    finance: 0.04,
    beauty: 0.14,
    travel: 0.28,
  },
  cooking: {
    comedy: 0.14,
    animals: 0.18,
    fitness: 0.35,
    gaming: 0.06,
    finance: 0.12,
    beauty: 0.24,
    travel: 0.45,
  },
  fitness: {
    comedy: 0.1,
    animals: 0.08,
    cooking: 0.35,
    gaming: 0.16,
    finance: 0.28,
    beauty: 0.42,
    travel: 0.2,
  },
  gaming: {
    comedy: 0.4,
    animals: 0.12,
    cooking: 0.06,
    fitness: 0.16,
    finance: 0.22,
    beauty: 0.06,
    travel: 0.08,
  },
  finance: {
    comedy: 0.08,
    animals: 0.04,
    cooking: 0.12,
    fitness: 0.28,
    gaming: 0.22,
    beauty: 0.14,
    travel: 0.26,
  },
  beauty: {
    comedy: 0.12,
    animals: 0.14,
    cooking: 0.24,
    fitness: 0.42,
    gaming: 0.06,
    finance: 0.14,
    travel: 0.36,
  },
  travel: {
    comedy: 0.16,
    animals: 0.28,
    cooking: 0.45,
    fitness: 0.2,
    gaming: 0.08,
    finance: 0.26,
    beauty: 0.36,
  },
};

const PRIMARY_NEIGHBOR: Record<OrganicCategory, OrganicCategory> = {
  comedy: "animals",
  animals: "comedy",
  cooking: "travel",
  fitness: "beauty",
  gaming: "comedy",
  finance: "fitness",
  beauty: "fitness",
  travel: "cooking",
};

const SECONDARY_NEIGHBOR: Record<OrganicCategory, OrganicCategory> = {
  comedy: "gaming",
  animals: "travel",
  cooking: "fitness",
  fitness: "cooking",
  gaming: "finance",
  finance: "travel",
  beauty: "travel",
  travel: "beauty",
};

export function primaryNeighbor(cat: OrganicCategory): OrganicCategory {
  return PRIMARY_NEIGHBOR[cat];
}

export function secondaryNeighbor(cat: OrganicCategory): OrganicCategory {
  return SECONDARY_NEIGHBOR[cat];
}

export type TopicLockout = {
  until: number;
  pen: number;
  niUntil: number;
};

/** What the algorithm believes the user likes, across fast + slow memory layers. */
export type InterestProfile = {
  /** Normalized topic affinities (-1..+1) for HUD, ranking, and legacy lenses. */
  topics: Map<Category, number>;
  creators: Map<string, number>;
  sounds: Map<string, number>;
  sFast: Record<OrganicCategory, number>;
  wFast: Record<OrganicCategory, number>;
  lSlow: Record<OrganicCategory, number>;
  wSlow: Record<OrganicCategory, number>;
  nSkip: Record<OrganicCategory, number>;
  nNi: Record<OrganicCategory, number>;
  /** What the last two or three videos did, per topic: above 0 one just
      held you, below 0 you just swiped one away. Gone within a few swipes. */
  hot: Record<OrganicCategory, number>;
  /** Kinds of video within a topic ("fitness/gym-humor") you stay on or leave. */
  kinds: Map<string, number>;
  /** Words for what the videos you stay on show ("gym", "pasta"). */
  themes: Map<string, number>;
  /** Revealed intensity comfort (0.10..0.90). */
  iota: number;
  /** Per-topic temporary suppression / Not Interested lockouts. */
  lockout: Record<OrganicCategory, TopicLockout>;
};

function zeroOrganic(): Record<OrganicCategory, number> {
  return {
    comedy: 0,
    animals: 0,
    cooking: 0,
    fitness: 0,
    gaming: 0,
    finance: 0,
    beauty: 0,
    travel: 0,
  };
}

function emptyLockout(): Record<OrganicCategory, TopicLockout> {
  return {
    comedy: { until: -1, pen: 0, niUntil: -1 },
    animals: { until: -1, pen: 0, niUntil: -1 },
    cooking: { until: -1, pen: 0, niUntil: -1 },
    fitness: { until: -1, pen: 0, niUntil: -1 },
    gaming: { until: -1, pen: 0, niUntil: -1 },
    finance: { until: -1, pen: 0, niUntil: -1 },
    beauty: { until: -1, pen: 0, niUntil: -1 },
    travel: { until: -1, pen: 0, niUntil: -1 },
  };
}

function rawMu(
  sFast: Record<OrganicCategory, number>,
  wFast: Record<OrganicCategory, number>,
  lSlow: Record<OrganicCategory, number>,
  wSlow: Record<OrganicCategory, number>,
  nSkip: Record<OrganicCategory, number>,
  nNi: Record<OrganicCategory, number>,
  cat: OrganicCategory,
): number {
  return (
    (sFast[cat] + SLOW_WEIGHT * lSlow[cat]) /
      (1.2 + wFast[cat] + SLOW_WEIGHT * wSlow[cat]) -
    0.65 * Math.min(nSkip[cat] + nNi[cat], 2.5)
  );
}

/** Smooth normalized affinity (-1..+1) for an organic category. */
export function affinityOf(
  profile: InterestProfile,
  cat: OrganicCategory,
): number {
  return Math.tanh(
    rawMu(
      profile.sFast,
      profile.wFast,
      profile.lSlow,
      profile.wSlow,
      profile.nSkip,
      profile.nNi,
      cat,
    ) / 1.15,
  );
}

/** Affinity plus lightweight co-watch spillover from adjacent liked topics. */
export function spilledAffinity(
  profile: InterestProfile,
  cat: OrganicCategory,
): number {
  let num = 0;
  let den = 0.5;
  for (const other of ORGANIC_CATEGORIES) {
    if (other === cat) continue;
    const w = ADJACENCY_MATRIX[other][cat] ?? 0;
    if (w <= 0) continue;
    num += w * Math.max(affinityOf(profile, other), 0);
    den += w;
  }
  return affinityOf(profile, cat) + 0.35 * (num / den);
}

/** The name a video's kind is remembered under: kinds belong to a topic. */
function kindKey(video: Video): string | null {
  return video.about === undefined
    ? null
    : `${video.category}/${video.about.kind}`;
}

/** How much you take to this kind of video, -1 to 1. 0 if it has no kind. */
export function kindAffinity(profile: InterestProfile, video: Video): number {
  const key = kindKey(video);
  return key === null ? 0 : Math.tanh((profile.kinds.get(key) ?? 0) / 1.2);
}

/**
 * How much of what a video shows you have stayed on before, -1 to 1: its
 * two strongest words. "gym" learned from jokes carries over to workouts.
 */
export function themeAffinity(profile: InterestProfile, video: Video): number {
  if (video.about === undefined) return 0;
  const known = video.about.themes
    .map((word) => profile.themes.get(word) ?? 0)
    .sort((a, b) => Math.abs(b) - Math.abs(a))
    .slice(0, 2);
  if (known.length === 0) return 0;
  return Math.tanh(known.reduce((sum, value) => sum + value, 0) / 1.6);
}

/** Highest-affinity organic category strictly above 0.25, or null. */
export function topPositiveOrganicTopic(
  profile: InterestProfile,
): OrganicCategory | null {
  let best: OrganicCategory | null = null;
  let bestVal = 0.25;
  for (const cat of ORGANIC_CATEGORIES) {
    const val = affinityOf(profile, cat);
    if (val > bestVal) {
      bestVal = val;
      best = cat;
    }
  }
  return best;
}

/**
 * Reconstructs the canonical two-speed Bayesian/EMA profile from impressions:
 * - Fast session layer (gamma = 0.90) adapts after every swipe.
 * - Slow consolidated layer (gamma = 0.985 every 5 non-ad impressions) retains core taste.
 * - Separate negative decay prevents accidental skip erasure while keeping NI lockouts firm.
 */
export function buildProfile(
  impressions: readonly Impression[],
): InterestProfile {
  const sFast = zeroOrganic();
  const wFast = zeroOrganic();
  const lSlow = zeroOrganic();
  const wSlow = zeroOrganic();
  const nSkip = zeroOrganic();
  const nNi = zeroOrganic();
  const lockout = emptyLockout();
  const hot = zeroOrganic();
  const kinds = new Map<string, number>();
  const themes = new Map<string, number>();
  const creators = new Map<string, number>();
  const sounds = new Map<string, number>();
  const recentSkips: { cat: OrganicCategory; idx: number }[] = [];
  let iota = 0.3;
  let nonAdCount = 0;
  let newsScore = 0;

  // Videos in a row that ended by themselves: one or two is someone
  // watching to the end, more is a feed nobody is steering.
  let passiveRun = 0;

  impressions.forEach((impression, idx) => {
    if (impression.source === "ad") return;
    const signals = readSignals(impression, passiveRun >= PASSIVE_AFTER);
    if (impression.endedAt !== null) {
      passiveRun = endedByItself(impression) ? passiveRun + 1 : 0;
    }
    let pos = 0;
    let skipNeg = 0;
    let niNeg = 0;
    let cDelta = 0;
    let sDelta = 0;
    for (const s of signals) {
      if (s.layer === "fast_and_slow" || s.layer === "fast_only") {
        pos += Math.max(s.topic, 0);
      } else if (s.layer === "negative_skip") {
        skipNeg += -s.topic;
      } else if (s.layer === "negative_ni") {
        niNeg += -s.topic;
      }
      cDelta += s.creator;
      sDelta += s.sound;
    }

    nonAdCount += 1;
    for (const k of ORGANIC_CATEGORIES) {
      sFast[k] *= 0.9;
      wFast[k] *= 0.9;
      nSkip[k] *= 0.933;
      nNi[k] *= 0.962;
      hot[k] *= HOT_DECAY;
    }
    for (const [key, value] of kinds) kinds.set(key, value * DETAIL_DECAY);
    for (const [key, value] of themes) themes.set(key, value * DETAIL_DECAY);
    newsScore *= 0.92;

    const cat = impression.video.category;
    if (isOrganicCategory(cat)) {
      sFast[cat] += pos;
      wFast[cat] += 1;
      nSkip[cat] += skipNeg;
      nNi[cat] += niNeg;
      // What it just learned counts double for the next video or two.
      const felt = pos - 1.4 * skipNeg - niNeg;
      hot[cat] += felt;
      const key = kindKey(impression.video);
      if (key !== null) add(kinds, key, felt);
      for (const word of impression.video.about?.themes ?? []) {
        add(themes, word, 0.6 * felt);
      }

      if (impression.interactions.notInterested) {
        lockout[cat] = { until: idx + 10, pen: 3.2, niUntil: idx + 10 };
      } else if (skipNeg > 0) {
        // Two brief glances with no reaction are a useful rejection too.
        // Leave space for intervening ads and the pair of news clips.
        recentSkips.push({ cat, idx });
        const recentSame = recentSkips.filter(
          (entry) => entry.cat === cat && idx - entry.idx <= 8,
        ).length;
        if (recentSame >= 2) {
          lockout[cat] = {
            ...lockout[cat],
            until: Math.max(lockout[cat].until, idx + 8),
            pen: Math.max(lockout[cat].pen, 2.6),
          };
        } else if (skipNeg >= 0.45) {
          lockout[cat] = {
            ...lockout[cat],
            until: Math.max(lockout[cat].until, idx + 3),
            pen: Math.max(lockout[cat].pen, 1.8),
          };
        }
      }
    } else {
      newsScore += pos - skipNeg - niNeg;
    }

    if (nonAdCount % 5 === 0) {
      for (const k of ORGANIC_CATEGORIES) {
        lSlow[k] = 0.985 * lSlow[k] + SLOW_GAIN * sFast[k];
        wSlow[k] = 0.985 * wSlow[k] + SLOW_GAIN * wFast[k];
      }
    }

    if (pos >= 0.45) {
      iota = Math.min(
        Math.max(0.75 * iota + 0.25 * impression.video.intensity, 0.1),
        0.9,
      );
    }

    add(creators, impression.video.creator, cDelta);
    if (impression.video.sound) {
      add(sounds, impression.video.sound, sDelta);
    }
  });

  const topics = new Map<Category, number>();
  for (const cat of ORGANIC_CATEGORIES) {
    topics.set(
      cat,
      Math.tanh(rawMu(sFast, wFast, lSlow, wSlow, nSkip, nNi, cat) / 1.15),
    );
  }
  if (Math.abs(newsScore) > 0.001) {
    topics.set("news", Math.tanh(newsScore / 2));
  }

  return {
    topics,
    creators,
    sounds,
    sFast,
    wFast,
    lSlow,
    wSlow,
    nSkip,
    nNi,
    hot,
    kinds,
    themes,
    iota,
    lockout,
  };
}

function add<K>(map: Map<K, number>, key: K, value: number) {
  map.set(key, (map.get(key) ?? 0) + value);
}
