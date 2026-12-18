import {
  isOrganicCategory,
  ORGANIC_CATEGORIES,
  SHOPPING_CATEGORIES,
  type Category,
  type OrganicCategory,
} from "../data/categories";
import type { Video, VideoAbout } from "../data/videos";
import {
  affinityOf,
  kindAffinity,
  primaryNeighbor,
  secondaryNeighbor,
  spilledAffinity,
  themeAffinity,
  topPositiveOrganicTopic,
  type InterestProfile,
} from "./profile";
import type { FeedSource } from "./sources";
import {
  ladderScore,
  tierOf,
  TOP_TIER,
  type Storylines,
  type TopicStory,
} from "./storyline";

/** The share of tests that go to the topics shown the fewest times. */
const LEAST_KNOWN = 0.5;
/** Until this many videos in, a clip that is rough to open with stays out. */
const SMOOTH_START = 10;
/** A describer names a near-copy by the last digits of its id. */
const TWIN_ID = 6;
/** What a near-copy of a clip already shown loses. */
const COPY = 2;
/** A creator does not come back within this many videos, ads included. */
const CREATOR_GAP = 4;
/** … nor within this many of the feed's own picks. */
const CREATOR_OWN_GAP = 3;
/** What a topic gains while it has been shown this few times and went well. */
const SECOND_LOOK = 0.9;
const SECOND_LOOKS = 2;
/** What liking a topic adds to each of its videos, on top of what the
    engagement guess makes of it. */
const TASTE = 1.4;
/** How well a clip must fit its step to be a topic's first clip. */
const CLEAR_FIT = 0.8;
/** A topic counts as liked from this affinity: two of it in a row are fine. */
const PROVEN = 0.2;
/** The cold-start menu, in the order it is served: one topic of each pair. */
const TASTING: readonly (readonly OrganicCategory[])[] = [
  ["comedy", "animals"],
  ["cooking", "travel"],
  ["gaming", "fitness"],
  ["beauty", "finance"],
];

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
  /** The pick opens a topic that had not been shown yet. */
  door?: boolean;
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
  /** While something holds you, a topic not shown yet opens every this
      many of the feed's own picks (2: every other one). */
  doorEvery?: number;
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

/** Two clips of one kind that show nearly the same things. */
function sameTrend(a: VideoAbout, b: VideoAbout): boolean {
  if (a.kind !== b.kind) return false;
  const shared = a.themes.filter((word) => b.themes.includes(word)).length;
  const fewer = Math.min(a.themes.length, b.themes.length);
  return fewer > 0 && shared / fewer >= 0.75;
}

/**
 * A storyline as far as it can still be told: a step with no clip left to
 * show counts as taken, or the steps after it could never come.
 */
function reachOf(
  story: TopicStory,
  unseenOnStep: readonly number[],
): TopicStory {
  let { held } = story;
  while (held >= 0 && held < TOP_TIER - 1 && unseenOnStep[held + 1] === 0) {
    held += 1;
  }
  return held === story.held ? story : { ...story, held };
}

/** A clip fit to be one of the first: says what it is at once, easy to watch. */
function opensWell(video: Video): boolean {
  return video.about === undefined || !video.about.rough;
}

/**
 * Cold-start tasting menu.
 * It serves one topic of each pair of opposites, and reads the answer as it
 * comes: a topic you stayed on is back on the next free pick, and a topic
 * next to one you swiped away at once waits for later.
 */
function selectColdStartProbe(
  organic: readonly Video[],
  seenIds: ReadonlySet<string>,
  profile: InterestProfile,
  reelNum: number,
  shown: ReadonlySet<Category>,
  playing: Category | null,
  stale: (video: Video) => boolean,
  random: () => number,
): Video | null {
  const pickFrom = (
    cats: readonly OrganicCategory[],
    maxIntensity: number,
  ): Video | null => {
    const unseen = organic.filter(
      (v) =>
        !seenIds.has(v.id) &&
        isOrganicCategory(v.category) &&
        cats.includes(v.category),
    );
    if (unseen.length === 0) return null;
    // Not the creator you just saw, nor a near-copy, while there is a choice.
    const fresh = unseen.filter((v) => !stale(v));
    const pool = fresh.length > 0 ? fresh : unseen;
    const mild = pool.filter((v) => v.intensity <= maxIntensity);
    const easy = mild.filter(opensWell);
    // A topic's first clip shows the topic at once: pixel art drawn on
    // paper is filed under gaming, but a gamer swipes it as something else.
    const clear = easy.filter((v) => (v.about?.fit ?? 1) >= CLEAR_FIT);
    const smooth = clear.length > 0 ? clear : easy;
    const curated = smooth.filter((v) => v.coldStart);
    // Too few curated openers and every session starts the same way.
    const hooks = smooth.filter((v) => (v.about?.hook ?? 0) >= 0.7);
    const wide = [...new Set([...curated, ...hooks])];
    const list =
      curated.length >= 6
        ? curated
        : wide.length > 0
          ? wide
          : smooth.length > 0
            ? smooth
            : mild.length > 0
              ? mild
              : pool;
    // Of a topic you stayed on: the kind you stayed on, if there is more.
    const alike = list.filter((v) => kindAffinity(profile, v) > 0.3);
    const from = alike.length > 0 ? alike : list;
    return from[Math.floor(random() * from.length)] ?? null;
  };

  if (reelNum === 1) return pickFrom(TASTING[0], 0.3);

  // Something held you: more of it, unless that is what is playing now.
  let lockCat: OrganicCategory | null = null;
  let best = 0.7;
  for (const cat of ORGANIC_CATEGORIES) {
    if (profile.sFast[cat] >= best && profile.hot[cat] > 0) {
      best = profile.sFast[cat];
      lockCat = cat;
    }
  }
  if (lockCat !== null && lockCat !== playing) {
    return pickFrom([lockCat], 0.45);
  }

  // Otherwise the next pair nothing was served from, then what is left.
  const cold = (cat: OrganicCategory) =>
    ORGANIC_CATEGORIES.some(
      (other) =>
        profile.hot[other] < -0.3 &&
        (primaryNeighbor(other) === cat || primaryNeighbor(cat) === other),
    );
  const pair = TASTING.find((cats) => cats.every((cat) => !shown.has(cat)));
  const untried = (pair ?? ORGANIC_CATEGORIES).filter((cat) => !shown.has(cat));
  const warm = untried.filter((cat) => !cold(cat));
  const from = warm.length > 0 ? warm : untried;
  if (from.length === 0) return null;
  if (pair !== undefined) return pickFrom(from, 0.45);
  // The other halves: nearest to what you took to first.
  const nearest = [...from].sort(
    (a, b) => spilledAffinity(profile, b) - spilledAffinity(profile, a),
  )[0];
  return pickFrom([nearest], 0.45);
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
    doorEvery = 2,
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
  // What has been shown and what those clips are near-copies of, by the
  // end of the id (which is how a describer names a twin).
  const copiesSeen = new Set<string>();
  for (const video of history) {
    copiesSeen.add(video.id.slice(-TWIN_ID));
    if (video.about?.twin !== undefined) copiesSeen.add(video.about.twin);
  }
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
  // Unseen clips left on each step of each topic's storyline.
  const unseenOnStep: Record<OrganicCategory, number[]> = {
    comedy: [0, 0, 0, 0],
    animals: [0, 0, 0, 0],
    cooking: [0, 0, 0, 0],
    fitness: [0, 0, 0, 0],
    gaming: [0, 0, 0, 0],
    finance: [0, 0, 0, 0],
    beauty: [0, 0, 0, 0],
    travel: [0, 0, 0, 0],
  };
  const freshPool: Video[] = [];
  for (const video of videos) {
    if (!seenIds.has(video.id)) {
      if (isOrganicCategory(video.category)) {
        unseenByCat[video.category] += 1;
        unseenOnStep[video.category][tierOf(video)] += 1;
      }
      freshPool.push(video);
    }
  }
  const candidates = freshPool.length > 0 ? freshPool : [...videos];
  const topCat = topPositiveOrganicTopic(profile);
  const c1 = topCat !== null ? primaryNeighbor(topCat) : null;
  const c2 = topCat !== null ? secondaryNeighbor(topCat) : null;

  const last1 = history.at(-1);
  const isCopy = (video: Video) =>
    copiesSeen.has(video.id.slice(-TWIN_ID)) ||
    (video.about?.twin !== undefined && copiesSeen.has(video.about.twin));
  const last12 = history.slice(-12);
  // The run of one topic, counted over the feed's own picks: an ad in
  // between does not make six cooking videos feel like fewer.
  // (An ad in a topic is not its door either: only the feed's own picks count.)
  const ownIds = new Set(videos.map((video) => video.id));
  const own = history.filter((video) => ownIds.has(video.id));
  const streakCat = own.at(-1)?.category ?? null;
  // An ad or a political clip in between does not make a creator's second
  // clip feel further away, so the feed's own last few count as well.
  const recentCreators = new Set(
    [...history.slice(-CREATOR_GAP), ...own.slice(-CREATOR_OWN_GAP)].map(
      (video) => video.creator,
    ),
  );
  const shownTimes = new Map<Category, number>();
  for (const video of own) {
    shownTimes.set(video.category, (shownTimes.get(video.category) ?? 0) + 1);
  }
  // A strong reaction to a new topic can crowd out one the viewer kept
  // coming back to. After four other picks, give the familiar topic
  // another chance. Ads and news don't count towards that gap.
  const recentTopics = new Set(own.slice(-4).map((video) => video.category));
  let streakLen = 0;
  for (let i = own.length - 1; i >= 0; i--) {
    if (own[i].category === streakCat) streakLen += 1;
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
              reachOf(stories[cat], unseenOnStep[cat]),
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
      // The same creator again within a few videos reads as a repeat,
      // however much you liked the first one.
      if (last1 !== undefined && last1.creator === video.creator) pCool += 2.5;
      else if (recentCreators.has(video.creator)) pCool += 2.2;
      if (
        last1 !== undefined &&
        video.sound !== undefined &&
        last1.sound === video.sound
      ) {
        pCool += 0.9;
      }
      // A run of one topic gets harder to extend with every video: three
      // in a row is a feed that knows you, six is a broken record.
      if (cat === streakCat && streakLen >= 2) {
        pCool += 0.35 * (streakLen - 1) ** 2;
      }
      pCool += 0.045 * last12.filter((h) => h.category === cat).length;
      // A swipe shuts a topic out for a few videos, the less so the more
      // of it you have stayed on: one food fight swiped away is no reason
      // to hold back the recipes. "Not interested" holds whatever you liked.
      if (isOrganicCategory(cat) && profile.lockout[cat].until >= reelIdx) {
        const lock = profile.lockout[cat];
        const proven =
          lock.niUntil >= reelIdx ? 0 : clamp01(affinityOf(profile, cat) / 0.6);
        pCool += lock.pen * (1 - 0.8 * proven);
      }

      // What the last videos did, and whether this is the kind and the
      // subject you stay on: the feed answers the swipe before last.
      const organicCat = isOrganicCategory(cat) ? cat : null;
      const heat = organicCat !== null ? Math.tanh(profile.hot[organicCat]) : 0;
      // A topic you have shown you like comes first: it has to beat a
      // popular clip of a topic you never cared for, every time.
      const taste =
        organicCat !== null
          ? TASTE * Math.max(spilledAffinity(profile, organicCat), 0)
          : 0;
      // A second look: a topic that went well the once or twice it was
      // shown comes back soon, before the feed settles on whichever topic
      // happened to land first. Two samples say little about a taste.
      const tries = shownTimes.get(cat) ?? 0;
      const again =
        organicCat !== null &&
        tries >= 1 &&
        tries <= SECOND_LOOKS &&
        affinityOf(profile, organicCat) > 0.1
          ? SECOND_LOOK / tries
          : 0;
      const returnTo =
        organicCat !== null &&
        tries >= 2 &&
        !recentTopics.has(cat) &&
        profile.lockout[organicCat].until < reelIdx
          ? 2 * clamp01((affinityOf(profile, organicCat) - 0.3) / 0.4)
          : 0;
      const likeThis =
        taste +
        again +
        returnTo +
        1.0 * heat +
        0.9 * kindAffinity(profile, video) +
        0.45 * themeAffinity(profile, video);

      // A clip that says what it is at once and shows what its step is about.
      const { about } = video;
      const craft =
        about === undefined
          ? 0
          : 0.9 * (about.hook - 0.6) + 0.8 * (about.fit - 0.75);

      // The run of videos: nothing rough before you have settled in, no
      // leap in how heated it feels, no lovely clip straight into an
      // upsetting one, and a topic twice running only once you like it
      // (the video playing now has not been judged yet).
      let pFlow = 0;
      if (about?.rough === true) pFlow += reelIdx < SMOOTH_START ? 1.4 : 0.3;
      const before = last1?.about;
      if (about !== undefined && before !== undefined) {
        const leap = Math.abs(about.feel - before.feel);
        if (leap > 0.3) pFlow += 1.6 * (leap - 0.3);
        const drop = before.tone - about.tone;
        if (drop > 0.7) pFlow += 1.2 * (drop - 0.7);
        // The same trend twice running reads as a repeat.
        if (sameTrend(about, before)) pFlow += 1.2;
      }
      // A near-copy of something already shown reads as the feed running out.
      if (!seenIds.has(video.id) && isCopy(video)) pFlow += COPY;
      if (
        organicCat !== null &&
        cat === streakCat &&
        affinityOf(profile, organicCat) < PROVEN &&
        profile.hot[organicCat] <= 0.3
      ) {
        pFlow += 0.8;
      }

      const jitter = 0.08 * random();
      const score =
        pred.E +
        bArousal +
        bComm +
        ladder +
        likeThis +
        craft +
        clusterFallbackBoost -
        scarcityPenalty -
        pCool -
        pFlow +
        jitter;

      const parts: ScorePart[] = [
        {
          label: interestLabel(cat),
          value: pred.topicPart + clusterFallbackBoost + likeThis,
          from: "you",
        },
        {
          label: `interest in @${video.creator}`,
          value: pred.creatorPart,
          from: "you",
        },
        {
          label: "popularity",
          value: pred.popPart + bComm + craft + jitter,
          from: "engine",
        },
        {
          label: INTENSITY_LABEL,
          value: bArousal + Math.max(ladder, 0),
          from: "engine",
        },
        {
          label: "cooldown",
          value: -(scarcityPenalty + pCool + pFlow) + Math.min(ladder, 0),
          from: "engine",
        },
      ];

      return { video, score, parts };
    })
    .sort((a, b) => b.score - a.score);

  // A topic it has never shown you is a storyline that cannot start.
  const shownCats = new Set(own.map((video) => video.category));

  // 1. Try a mix of topics at the start of the run.
  if (!rescue && reelIdx < coldStartReels) {
    const probe = selectColdStartProbe(
      videos,
      seenIds,
      profile,
      reelIdx + 1,
      shownCats,
      streakCat,
      (video) => recentCreators.has(video.creator) || isCopy(video),
      random,
    );
    const pick =
      probe !== null
        ? (scored.find((entry) => entry.video.id === probe.id) ?? scored[0])
        : scored[0];
    const exploring = !shownCats.has(pick.video.category);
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
  const epsBase = Math.max(
    0.07,
    0.22 - 0.005 * Math.max(reelIdx - coldStartReels, 0) - 0.08 * feedNarrowing,
  );
  const epsEff = clamp(epsBase + (huntingIndex >= 0.65 ? 0.18 : 0), 0.07, 0.5);
  const open = scored.filter(
    (entry) =>
      isOrganicCategory(entry.video.category) &&
      entry.video.category !== topCat &&
      profile.lockout[entry.video.category].until < reelIdx,
  );

  // While a topic is still unopened, every other pick opens one (every
  // pick while nothing holds you): the nearest to what you like first. Its
  // best clip is its door, by the ladder. The A/B test waits its turn.
  const doors = open.filter(
    (entry, index) =>
      !shownCats.has(entry.video.category) &&
      open.findIndex(
        (other) => other.video.category === entry.video.category,
      ) === index,
  );
  // A topic that holds you right now gets the run's share of the picks; one
  // you clearly liked a while ago every other pick (a long stay cools within
  // a few videos, and that is not "nothing works"); with neither, every pick
  // opens a topic.
  const holding = ORGANIC_CATEGORIES.some((cat) => profile.hot[cat] > 0.6);
  const liked = ORGANIC_CATEGORIES.some(
    (cat) => affinityOf(profile, cat) >= PROVEN,
  );
  const cadence = holding ? doorEvery : liked ? 2 : 1;
  // An ad or news story already broke the run. If a topic still
  // stands out after two or more clips, let the highest-ranked clip
  // play before trying another unfamiliar topic.
  const resume =
    last1 !== undefined &&
    !ownIds.has(last1.id) &&
    topCat !== null &&
    (shownTimes.get(topCat) ?? 0) >= 2 &&
    profile.lockout[topCat].until < reelIdx;
  let sinceDoor = 0;
  const entered = new Set<Category>();
  for (const video of own) {
    sinceDoor = entered.has(video.category) ? sinceDoor + 1 : 0;
    entered.add(video.category);
  }
  if (!resume && doors.length > 0 && sinceDoor >= cadence - 1) {
    const near = (entry: ScoredVideo) =>
      isOrganicCategory(entry.video.category)
        ? spilledAffinity(profile, entry.video.category)
        : 0;
    const pick = doors.reduce((a, b) => (near(b) > near(a) ? b : a));
    return {
      pick,
      source: "explore",
      reason: `Exploring: you have not been shown ${pick.video.category} yet.`,
      explorationRate: epsEff,
      candidates: candidates.length,
      filteredOut: videos.length - candidates.length,
      runnersUp: scored.filter((entry) => entry !== pick).slice(0, 3),
      door: true,
    };
  }

  if (!resume && !expActive && random() < epsEff) {
    // Half the tests go where the feed knows least: the best clip of the
    // topics it has shown the fewest times. One swipe on one clip says
    // little about a topic, and without this it never gets a second try.
    const perTopic = open.filter(
      (entry, index) =>
        open.findIndex(
          (other) => other.video.category === entry.video.category,
        ) === index,
    );
    const fewest = Math.min(
      ...perTopic.map((entry) => shownTimes.get(entry.video.category) ?? 0),
    );
    const least = perTopic.filter(
      (entry) => (shownTimes.get(entry.video.category) ?? 0) === fewest,
    );
    const pool =
      doors.length > 0
        ? doors
        : least.length > 0 && random() < LEAST_KNOWN
          ? least
          : open.filter((entry) => entry.video.category !== c1).slice(0, 6);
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
