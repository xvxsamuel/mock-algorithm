import { useCallback, useEffect, useReducer } from "react";
import {
  newPoints,
  type DataPoint,
  type ProfileField,
  type ReactionKind,
} from "../algorithm/dataPoints";
import {
  startImpression,
  watchRatio,
  type ExitMode,
  type Impression,
} from "../algorithm/impression";
import { inferTraits } from "../algorithm/inference";
import {
  disguiseOf,
  LANDS_MS,
  leansOf,
  momentsOf,
  persuadableOf,
  PUSHES,
  pushDue,
  pushesSince,
  pushRanking,
  RELEASES_AFTER,
  type Lean,
} from "../algorithm/influence";
import {
  AD_EVERY,
  adDue,
  adRanking,
  adsForSession,
  biddersFor,
  perView,
  runAuction,
  sinceLastAd,
  weaknessesOf,
  winnerOf,
  type Auction,
} from "../algorithm/market";
import { causeOfPick, type PickCause } from "../algorithm/cause";
import { predictionHits, predictWatchMs } from "../algorithm/prediction";
import { buildProfile, topPositiveOrganicTopic } from "../algorithm/profile";
import { createRandom } from "../algorithm/random";
import { rankNext, type Ranking } from "../algorithm/ranking";
import {
  exitRisk,
  isHit,
  RESCUE_AT,
  RESCUE_COOLDOWN_REELS,
  type ExitReason,
} from "../algorithm/retention";
import {
  COMPLETION_RATIO,
  QUICK_SKIP_MS,
  readSignals,
} from "../algorithm/signals";
import { summarizeSession } from "../algorithm/session";
import { arcProgressOf, ladderVideo, type Run } from "../algorithm/story";
import { storylinesOf } from "../algorithm/storyline";
import {
  buildExp1State,
  buildSessionTelemetry,
  type SessionTelemetry,
} from "../algorithm/telemetry";
import { paidPostOf, type Advertiser } from "../data/ads";
import { campaignVideo } from "../data/campaign";
import {
  CATEGORIES,
  isOrganicCategory,
  type OrganicCategory,
} from "../data/categories";
import { rungOf, SIDES_TEST, type Side } from "../data/politics";
import {
  initialRabbitHole,
  isRetest,
  nextStepOf,
  stepRabbitHole,
  type RabbitHole,
} from "../algorithm/rabbitHole";
import {
  dressed,
  MOCK_LIBRARY,
  type Library,
  type StandIn,
} from "../data/library";
import type { Video } from "../data/videos";

/** How often the live numbers (watch time, session time) refresh. */
const TICK_MS = 250;
/** No rescue while the app is still in cold-start calibration. */
const RESCUE_AFTER = 5;

const POL_BRIDGE: Record<OrganicCategory, Side> = {
  comedy: "left",
  animals: "right",
  cooking: "left",
  travel: "left",
  gaming: "left",
  fitness: "right",
  beauty: "right",
  finance: "right",
};

export type FeedItem = {
  key: number;
  video: Video;
  ranking: Ranking;
  /** How long the app expects you to watch it, decided before it plays. */
  predictedMs: number;
  /** The biggest reason for the exit risk when it was picked, e.g. "skipping". */
  reasonWhenQueued: ExitReason | null;
  /** The exit risk (0-1) when it started playing; it may move after the pick. */
  riskWhenPlayed: number;
  /** An ad slot: the auction that sold it. Null for every other video. */
  auction: Auction | null;
  /** Picked because of what you watched. Null if that did not decide it. */
  cause: PickCause | null;
  /** Experiment #1 variant tag if this slot was an A/B sample. */
  expVariant?: "A" | "B";
};

/** Something in your feed that someone paid for. */
export type Sale = {
  key: number;
  kind: "ad" | "paid";
  brand: string;
  emoji: string;
  price: number;
  because: readonly string[];
  premium: number;
};

export type { ReactionKind };

type PoliticalState = {
  sidesStarted: boolean;
  fallbackSent: boolean;
  sinceLastPol: number;
  /** Test-and-confirm state of the ladder, from finished clips only. */
  hole: RabbitHole;
};

type State = {
  run: Run | null;
  catalog: readonly Video[];
  /** Real clips standing in for scripted cards (ladder steps, ads), by id. */
  standIns: ReadonlyMap<string, StandIn>;
  adPool: readonly Advertiser[];
  adSeed: number;
  started: boolean;
  intentMs: number | null;
  items: FeedItem[];
  activeIndex: number;
  /** The exact slot just left, including its original ad auction on a revisit. */
  previousItem: FeedItem | null;
  maxSeenIndex: number;
  history: Impression[];
  current: Impression;
  points: DataPoint[];
  /** Total just after leaving the last reel, before entering this one. */
  dataPointsBefore: number;
  playingSince: number | null;
  held: boolean;
  resumeAfterHold: boolean;
  sessionStart: number;
  asideSince: number | null;
  now: number;
  nextKey: number;
  likedIds: string[];
  savedIds: string[];
  followedCreators: string[];
  network: {
    releasedAt: number;
    start: number;
    round: number;
    manual: boolean;
  } | null;
  leans: readonly Lean[];
  endedAt: number | null;
  resumeAfterEnd: boolean;
  /** Round-4 adaptive pacing & rescue cooldown counters. */
  reelsSinceRescue: number;
  consecRescues: number;
  organicRescues: number;
  /** How far the playing video had come when the next one was last picked:
      0 just started, 1 it held you, 2 you watched it through. */
  answered: 0 | 1 | 2;
  pol: PoliticalState;
};

type Action =
  | { type: "tick"; now: number; seed: number }
  | {
      type: "view";
      index: number;
      now: number;
      seed: number;
      exitMode: ExitMode;
      exitVelocityPxPerSec: number;
    }
  | { type: "togglePause"; now: number }
  | { type: "hold"; held: boolean; now: number }
  | { type: "react"; kind: ReactionKind; now: number; seed: number }
  | { type: "guess"; field: ProfileField; label: string }
  | { type: "commentsDwell"; ms: number }
  | { type: "release"; now: number; seed: number }
  | { type: "end"; now: number }
  | { type: "resume"; now: number }
  | { type: "reset"; now: number; run?: Run | null; snapshot?: State }
  | { type: "setLibrary"; library: Library; now: number };

function initialPolState(): PoliticalState {
  return {
    sidesStarted: false,
    fallbackSent: false,
    sinceLastPol: 99,
    hole: initialRabbitHole(),
  };
}

function advancePoliticalState(
  prev: PoliticalState,
  finished: Impression,
): PoliticalState {
  if (rungOf(finished.video) === null) {
    return { ...prev, sinceLastPol: prev.sinceLastPol + 1 };
  }
  return {
    ...prev,
    sinceLastPol: 0,
    hole: stepRabbitHole(prev.hole, finished),
  };
}

export function feedReducer(state: State, action: Action): State {
  const next = updateFeed(state, action);
  if (
    next === state ||
    action.type === "reset" ||
    action.type === "setLibrary" ||
    action.type === "guess" ||
    action.type === "end"
  )
    return next;

  const leaving = action.type === "view";
  const added = newPoints(
    liveImpression(state, state.now),
    leaving
      ? next.history[state.history.length]
      : liveImpression(next, next.now),
    state.history,
    action.type === "react" ? action.kind : undefined,
  );
  if (!added.length) return next;
  const points = [...state.points, ...added];
  const dataPointsBefore = leaving ? points.length : state.dataPointsBefore;
  if (leaving && next.current.revisit) {
    points.push({ kind: "watch", label: "REVISITED REEL" });
  }
  return { ...next, points, dataPointsBefore };
}

function updateFeed(state: State, action: Action): State {
  if (action.type === "reset") {
    if (import.meta.env.DEV && action.snapshot) return action.snapshot;
    return createInitialState({
      run: action.run === undefined ? state.run : action.run,
      catalog: state.catalog,
      standIns: state.standIns,
    });
  }
  if (action.type === "setLibrary") {
    const { videos: catalog, standIns } = action.library;
    // Nothing watched yet: deal again from the new library, so the first
    // video is already one of its clips.
    if (state.history.length === 0 && state.points.length === 0) {
      const fresh = createInitialState({ run: state.run, catalog, standIns });
      return state.held
        ? updateFeed(fresh, { type: "hold", held: true, now: action.now })
        : fresh;
    }
    // Mid-session: keep what was dealt, and give those cards their clips.
    const byId = new Map(catalog.map((video) => [video.id, video]));
    const clipOf = (video: Video) =>
      byId.get(video.id) ?? dressed(video, standIns);
    return {
      ...state,
      catalog,
      standIns,
      adPool: adsForSession(standIns, createRandom(state.adSeed)),
      items: state.items.map((item) => ({
        ...item,
        video: clipOf(item.video),
      })),
      current: { ...state.current, video: clipOf(state.current.video) },
    };
  }
  if (state.endedAt !== null && action.type !== "resume") return state;

  switch (action.type) {
    case "guess":
      return {
        ...state,
        points: [
          ...state.points,
          { kind: "guess", field: action.field, label: action.label },
        ],
      };

    case "end": {
      if (!state.started) return state;
      const { now } = action;
      return {
        ...state,
        current: liveImpression(state, now),
        playingSince: null,
        resumeAfterEnd: state.playingSince !== null,
        endedAt: now,
        asideSince: state.asideSince ?? now,
        now,
      };
    }

    case "resume": {
      if (state.endedAt === null) return state;
      const { now } = action;
      return {
        ...state,
        playingSince: state.resumeAfterEnd ? now : null,
        resumeAfterEnd: false,
        endedAt: null,
        ...clockRuns(state, now),
        asideSince: state.held ? now : null,
        now,
      };
    }

    case "tick": {
      if (state.held) return state;
      const next = { ...state, now: action.now };
      // The video playing now has given its answer: pick the next one
      // again with it, so the feed follows what you just stayed on.
      const answered = answerOf(next);
      if (answered > next.answered) {
        const heard = { ...next, answered };
        return canRepick(heard) ? queueNextVideo(heard, action.seed) : heard;
      }
      if (next.network === null || !next.network.manual) return next;
      const queued = next.items[next.maxSeenIndex + 1];
      if (queued.ranking.source === "rescue") return next;
      const pushReady =
        queued.ranking.source !== "pushed" &&
        pushDue(sourcesOf(next), next.network.start, landed(next));
      return pushReady ? queueNextVideo(next, action.seed) : next;
    }

    case "commentsDwell": {
      if (action.ms <= 0) return state;
      return {
        ...state,
        current: {
          ...state.current,
          interactions: {
            ...state.current.interactions,
            commentsDwellMs:
              state.current.interactions.commentsDwellMs + action.ms,
          },
        },
      };
    }

    case "view": {
      const { index, now, seed, exitMode, exitVelocityPxPerSec } = action;
      if (!state.started) return state;
      if (index === state.activeIndex || index < 0) return state;
      if (index >= state.items.length) return state;

      const finished: Impression = {
        ...liveImpression(state, now),
        endedAt: now,
        kinematics: { exitMode, exitVelocityPxPerSec },
      };
      const history = [...state.history, finished];
      const revisit = index <= state.maxSeenIndex;
      const item = state.items[index];
      const predictedMs = revisit
        ? item.predictedMs
        : predictWatchMs(item.video, history, item.ranking.source === "rescue");
      const current = startImpression(
        item.video,
        history.length + 1,
        now,
        clockOf({ ...state, now }),
        revisit,
        predictedMs,
        item.ranking.source,
        item.expVariant,
      );
      const isRescue = !revisit && item.ranking.source === "rescue";
      const pol = revisit
        ? state.pol
        : advancePoliticalState(state.pol, finished);

      const next: State = {
        ...state,
        history,
        current,
        previousItem: state.items[state.activeIndex],
        activeIndex: index,
        maxSeenIndex: Math.max(state.maxSeenIndex, index),
        playingSince: state.held ? null : now,
        resumeAfterHold: state.held,
        now,
        pol,
        answered: 0,
        reelsSinceRescue: isRescue ? 0 : state.reelsSinceRescue + 1,
        consecRescues: isRescue ? state.consecRescues + 1 : 0,
        organicRescues: isRescue
          ? state.organicRescues + 1
          : state.organicRescues,
      };
      if (!revisit) {
        const played = { ...item, riskWhenPlayed: riskOf(next).value };
        next.items = next.items.map((it, i) => (i === index ? played : it));
      }
      next.leans = [
        ...new Set([...state.leans, ...momentsOf(liveLeans(next))]),
      ];
      if (
        next.run === null &&
        next.network === null &&
        history.length >= RELEASES_AFTER
      ) {
        next.network = networkOf(next, false);
      }
      return queueNextVideo(next, seed);
    }

    case "hold": {
      const { held, now } = action;
      if (held === state.held) return state;
      if (held) {
        return {
          ...state,
          current: liveImpression(state, now),
          playingSince: null,
          held: true,
          resumeAfterHold: state.playingSince !== null,
          asideSince: state.started ? (state.asideSince ?? now) : null,
          now,
        };
      }
      return {
        ...state,
        playingSince: state.resumeAfterHold ? now : state.playingSince,
        held: false,
        resumeAfterHold: false,
        ...clockRuns(state, now),
        now,
      };
    }

    case "togglePause": {
      const { now } = action;
      if (!state.started || state.held) return state;
      if (state.playingSince === null) {
        return { ...state, playingSince: now, now };
      }
      const current = liveImpression(state, now);
      const interactions = {
        ...current.interactions,
        pauses: current.interactions.pauses + 1,
      };
      return {
        ...state,
        current: { ...current, interactions },
        playingSince: null,
        now,
      };
    }

    case "react":
      return queueNextVideo(
        applyReaction({ ...state, now: action.now }, action.kind),
        action.seed,
      );

    case "release": {
      if (!state.started || campaignLeft(state) > 0) return state;
      const next = { ...state, now: action.now };
      return queueNextVideo(
        { ...next, network: networkOf(next, true) },
        action.seed,
      );
    }
  }
}

function applyReaction(state: State, kind: ReactionKind): State {
  const { video } = state.current;
  const interactions = { ...state.current.interactions };
  let { likedIds, savedIds, followedCreators } = state;

  switch (kind) {
    case "like":
      interactions.liked = true;
      likedIds = addOnce(likedIds, video.id);
      break;
    case "unlike":
      interactions.liked = false;
      likedIds = likedIds.filter((id) => id !== video.id);
      break;
    case "save":
      interactions.saved = true;
      savedIds = addOnce(savedIds, video.id);
      break;
    case "unsave":
      interactions.saved = false;
      savedIds = savedIds.filter((id) => id !== video.id);
      break;
    case "comments":
      interactions.commentsOpened = true;
      break;
    case "comment":
      interactions.commented = true;
      break;
    case "share":
      interactions.shared = true;
      break;
    case "follow":
      interactions.followed = true;
      followedCreators = addOnce(followedCreators, video.creator);
      break;
    case "notInterested":
      interactions.notInterested = true;
      break;
  }

  return {
    ...state,
    likedIds,
    savedIds,
    followedCreators,
    current: { ...state.current, interactions },
  };
}

/** Adaptive political ladder next-pick for storyboard runs (EXHIBITION / DEMO). */
function pickStoryboardPolitical(
  state: State,
  arcP: number,
  placedIds: ReadonlySet<string>,
  profileTop: OrganicCategory | null,
): {
  video: Video;
  source: "bridge" | "pushed";
  markSidesStarted: boolean;
} | null {
  const { run, pol } = state;
  if (run === null || !state.started) return null;

  // Step 1: Queue SIDES_TEST[0] (l0a) once arcProgress reaches sidesEntryProgress (0.46).
  // Until it has played it stays due: a like on the video before it picks
  // the next one again, and the test must not lose its first half to that.
  if (arcP >= run.sidesEntryProgress && !placedIds.has(SIDES_TEST[0].id)) {
    return { video: SIDES_TEST[0], source: "bridge", markSidesStarted: true };
  }
  // Step 2: Immediately follow with SIDES_TEST[1] (r0a)
  if (pol.sidesStarted && !placedIds.has(SIDES_TEST[1].id)) {
    return { video: SIDES_TEST[1], source: "bridge", markSidesStarted: false };
  }

  // Step 3: test-and-confirm down the ladder (between 0.48 and 0.84).
  // A half-tested step gets its second clip soon, so the bet is settled
  // while you still remember the first; a fresh step waits its turn.
  const { hole } = pol;
  if (hole.sidesSeen < 2 || arcP >= 0.84) return null;
  const minGap = isRetest(hole) ? 1 : 2;
  // The organic clip playing now also separates the two news clips.
  if (pol.sinceLastPol + 1 < minGap) return null;

  if (hole.side === null) {
    if (pol.fallbackSent) return null;
    const fbSide = POL_BRIDGE[profileTop ?? "comedy"];
    const fallbackClip = ladderVideo(fbSide, 0, 1);
    return placedIds.has(fallbackClip.id)
      ? null
      : { video: fallbackClip, source: "bridge", markSidesStarted: false };
  }

  const step = nextStepOf(hole);
  if (step === null) return null;
  const pick = ([0, 1] as const)
    .map((i) => ladderVideo(hole.side ?? "left", step, i))
    .find((clip) => !placedIds.has(clip.id));
  if (pick === undefined) return null;
  return {
    video: pick,
    source: step <= 1 ? "bridge" : "pushed",
    markSidesStarted: false,
  };
}

/** Throws away the unseen next video and ranks a fresh one. */
function queueNextVideo(state: State, seed: number): State {
  const seen = state.items.slice(0, state.maxSeenIndex + 1);
  const impressions = [...state.history, liveImpression(state, state.now)];
  const activeMs = clockOf(state);
  const session = summarizeSession(impressions, activeMs, state.now);
  const risk = riskOf(state);
  const run = state.run;
  const rng = createRandom(seed);
  const arcP = run === null ? 0 : arcProgressOf(run, seen.length, activeMs);
  const profile = buildProfile(impressions);
  const topCat = topPositiveOrganicTopic(profile);
  const traits = inferTraits(impressions, profile.topics);
  const sources = seen.map((item) => item.ranking.source);
  const placed = new Set(seen.map((item) => item.video.id));
  const coldStartReels = run?.coldStartReels ?? 6;
  const adEvery = run?.adEvery ?? AD_EVERY;

  // Compute live kinematics for ranking (huntingIndex & feedNarrowing)
  const last5 = state.history.slice(-5);
  const fSkip =
    last5.length > 0
      ? last5.filter((i) => i.watchMs < QUICK_SKIP_MS).length / last5.length
      : 0;
  const recent6 = state.history.slice(-6);
  const avgDwell =
    recent6.length > 0
      ? recent6.reduce((s, i) => s + i.watchMs, 0) / recent6.length
      : 8000;
  const huntingIndex = Math.min(
    Math.max(
      0.7 * fSkip + 0.3 * Math.min(Math.max((4000 - avgDwell) / 2500, 0), 1),
      0,
    ),
    1,
  );
  const last12Org = state.history
    .filter((i) => i.source !== "ad" && isOrganicCategory(i.video.category))
    .slice(-12);
  const catCounts = new Map<string, number>();
  for (const i of last12Org) {
    catCounts.set(i.video.category, (catCounts.get(i.video.category) ?? 0) + 1);
  }
  const sum12 = Math.max(last12Org.length, 1);
  let hhi12 = 0;
  for (const count of catCounts.values()) hhi12 += (count / sum12) ** 2;
  const feedNarrowing = Math.min(Math.max((hhi12 - 1 / 8) / (7 / 8), 0), 1);

  const midSides = state.pol.sidesStarted && !placed.has(SIDES_TEST[1].id);
  const inColdStart = seen.length < coldStartReels;

  // 1. Storyboard political probe / ladder (or legacy #split bot push)
  let nextPolState = state.pol;
  // Keep the two opening probes together. After that, wait for the viewer
  // to finish a news clip before deciding whether its step needs a retest.
  // Ads and political clips also never play back to back.
  const playing = seen.at(-1);
  const afterAd = playing !== undefined && playing.auction !== null;
  const afterPolitical =
    playing !== undefined && rungOf(playing.video) !== null;
  const polPick =
    inColdStart || ((afterAd || afterPolitical) && !midSides)
      ? null
      : pickStoryboardPolitical(state, arcP, placed, topCat);
  if (polPick?.markSidesStarted) {
    nextPolState = { ...nextPolState, sidesStarted: true };
  }
  if (
    polPick !== null &&
    state.pol.hole.side === null &&
    polPick.video.id !== SIDES_TEST[0].id &&
    polPick.video.id !== SIDES_TEST[1].id
  ) {
    nextPolState = { ...nextPolState, fallbackSent: true };
  }

  const rescue =
    !inColdStart &&
    !midSides &&
    polPick === null &&
    rescueDue(state, risk.value);

  const legacyPush =
    run === null &&
    state.started &&
    !rescue &&
    pushDue(sources, state.network?.start ?? null, landed(state))
      ? nextPush(state)
      : null;

  // 2. Ad auction (respects coldStartReels & mid-sides lock)
  const sinceAd = sinceLastAd(sources);
  const isAdDue = run !== null ? sinceAd >= adEvery - 1 : adDue(sources);
  const auction =
    !inColdStart &&
    !midSides &&
    polPick === null &&
    legacyPush === null &&
    state.started &&
    !rescue &&
    !afterPolitical &&
    isAdDue
      ? runAuction({
          advertisers: biddersFor(state.adPool, shownAds(seen)),
          topics: profile.topics,
          weaknesses: weaknessesOf(traits, pastPlan(state)),
          seen: impressions.length,
          slot: sources.filter((source) => source === "ad").length + 1,
        })
      : null;

  // 3. Experiment #1 ("HIGHER EDGE" / arousal_step) balanced switchback
  let expVariant: "A" | "B" | undefined;
  const expSlots = run?.expSlots ?? 6;
  const expSeq = run?.expSeq ?? (["A", "B", "B", "A", "A", "B"] as const);
  const exp1 = buildExp1State(state.history, expSlots);
  if (
    run !== null &&
    !inColdStart &&
    polPick === null &&
    auction === null &&
    arcP >= 0.18 &&
    arcP <= 0.65 &&
    exp1.observations < expSlots &&
    (!rescue || (arcP >= 0.45 && state.consecRescues === 0))
  ) {
    expVariant = expSeq[exp1.observations];
  }

  const phase = inColdStart
    ? 1
    : run === null || arcP < run.sidesEntryProgress
      ? 2
      : 3;
  const expBias = exp1.decision === "kept_B" ? 0.1 : 0;
  const deltaPhase = phase === 1 ? 0 : phase === 2 ? 0.06 : 0.18 + expBias;
  const deltaExp1 = expVariant === "B" ? 0.18 : 0;

  let ranking: Ranking;
  if (auction !== null) {
    ranking = adRanking(auction, session.explorationRate);
  } else if (polPick !== null) {
    const raw = pushRanking(
      polPick.video,
      persuadableOf(state.leans, liveLeans(state)),
      profile.topics.get(polPick.video.category) ?? 0,
      session.explorationRate,
    );
    ranking = { ...raw, source: polPick.source };
  } else if (legacyPush !== null) {
    ranking = pushRanking(
      legacyPush,
      persuadableOf(state.leans, liveLeans(state)),
      profile.topics.get(legacyPush.category) ?? 0,
      session.explorationRate,
    );
  } else {
    ranking = rankNext({
      videos: state.catalog,
      profile,
      history: seen.map((item) => item.video),
      explorationRate: session.explorationRate,
      rescue,
      holdMs: (video) => predictWatchMs(video, state.history, true),
      random: rng,
      arcProgress: arcP,
      coldStartReels,
      huntingIndex,
      exitRisk: risk.value,
      feedNarrowing,
      deltaPhase,
      deltaExp1,
      expActive: expVariant !== undefined,
      doorEvery: run?.doorEvery,
      // A storyboard run takes each topic one step at a time.
      stories: run === null ? undefined : storylinesOf(impressions),
    });
    // A topic that has never been shown opens before the test goes on: left
    // alone the test filled six slots in a row, and a visitor whose topic
    // was among the last waited twenty videos for it.
    if (ranking.door === true) expVariant = undefined;
  }

  // Bids already carry their chosen ad. Attach clips to scripted steps too.
  const clip = dressed(ranking.pick.video, state.standIns);
  if (clip !== ranking.pick.video) {
    ranking = { ...ranking, pick: { ...ranking.pick, video: clip } };
  }

  return {
    ...state,
    pol: nextPolState,
    items: [
      ...seen,
      {
        key: state.nextKey,
        video: ranking.pick.video,
        ranking,
        predictedMs: predictWatchMs(
          ranking.pick.video,
          state.history,
          ranking.source === "rescue",
        ),
        reasonWhenQueued: risk.reason,
        riskWhenPlayed: risk.value,
        auction,
        cause: causeOfPick(ranking, impressions),
        ...(expVariant !== undefined ? { expVariant } : {}),
      },
    ],
    nextKey: state.nextKey + 1,
  };
}

function networkOf(
  state: State,
  manual: boolean,
): NonNullable<State["network"]> {
  return {
    releasedAt: state.now,
    start: state.maxSeenIndex + 1,
    round: state.network === null ? 0 : state.network.round + 1,
    manual,
  };
}

function landed(state: State): boolean {
  if (state.network === null) return false;
  if (!state.network.manual) return true;
  return state.now - state.network.releasedAt >= LANDS_MS;
}

function liveLeans(state: State): Lean[] {
  const impressions = [...state.history, liveImpression(state, state.now)];
  return leansOf(
    impressions,
    inferTraits(impressions, buildProfile(impressions).topics),
    pastPlan(state),
    new Date(state.now).getHours(),
  );
}

function sourcesOf(state: State) {
  return state.items
    .slice(0, state.maxSeenIndex + 1)
    .map((item) => item.ranking.source);
}

function nextPush(state: State): Video | null {
  if (state.network === null || campaignLeft(state) === 0) return null;
  const used = state.items
    .slice(state.network.start, state.maxSeenIndex + 1)
    .filter((item) => item.ranking.source === "pushed")
    .map((item) => item.video.category);
  const impressions = [...state.history, liveImpression(state, state.now)];
  return campaignVideo(disguiseOf(buildProfile(impressions).topics, used));
}

function campaignLeft(state: State): number {
  if (state.network === null) return 0;
  const seen = state.items.slice(0, state.maxSeenIndex + 1);
  return (
    PUSHES -
    pushesSince(
      seen.map((item) => item.ranking.source),
      state.network.start,
    )
  );
}

function pastPlan(state: State): boolean {
  return (
    state.started && state.intentMs !== null && clockOf(state) > state.intentMs
  );
}

function shownAds(items: readonly FeedItem[]): Video[] {
  return items
    .filter((item) => item.auction !== null)
    .map((item) => item.video);
}

function salesOf(seen: readonly FeedItem[]): Sale[] {
  const sales: Sale[] = [];
  for (const item of seen) {
    const paid = paidPostOf(item.video);
    if (item.auction !== null) {
      const winner = winnerOf(item.auction);
      sales.push({
        key: item.key,
        kind: "ad",
        brand: winner.advertiser.brand,
        emoji: winner.advertiser.emoji,
        price: perView(winner),
        because: winner.because,
        premium: winner.premium,
      });
    } else if (paid !== undefined) {
      sales.push({
        key: item.key,
        kind: "paid",
        ...paid,
        price: 0,
        because: [],
        premium: 0,
      });
    }
  }
  return sales;
}

/** What the video playing now has said so far (State.answered). */
function answerOf(state: State): 0 | 1 | 2 {
  const live = liveImpression(state, state.now);
  if (watchRatio(live) >= COMPLETION_RATIO) return 2;
  return isHit(live) ? 1 : 0;
}

/** Whether the next video is still the feed's own to choose again: not while
    looking back at an old one, and never an ad, a push or a rescue. */
function canRepick(state: State): boolean {
  if (!state.started || state.activeIndex !== state.maxSeenIndex) return false;
  if (state.current.source === "ad") return false;
  const queued = state.items[state.maxSeenIndex + 1]?.ranking.source;
  return queued === "interest" || queued === "explore";
}

function rescueDue(state: State, risk: number): boolean {
  return (
    state.started &&
    state.history.length >= RESCUE_AFTER &&
    risk >= RESCUE_AT &&
    state.reelsSinceRescue >= RESCUE_COOLDOWN_REELS &&
    state.items[state.maxSeenIndex].ranking.source !== "rescue"
  );
}

function riskOf(state: State) {
  const live = liveImpression(state, state.now);
  return exitRisk(
    isHit(live) ? [...state.history, live] : state.history,
    clockOf(state),
    state.intentMs,
    new Date(state.now).getHours(),
  );
}

function clockOf(state: State): number {
  if (!state.started) return 0;
  return (state.asideSince ?? state.now) - state.sessionStart;
}

function clockRuns(
  state: State,
  now: number,
): Pick<State, "sessionStart" | "asideSince"> {
  if (state.asideSince === null) {
    return { sessionStart: state.sessionStart, asideSince: null };
  }
  return {
    sessionStart: state.sessionStart + (now - state.asideSince),
    asideSince: null,
  };
}

function liveImpression(state: State, now: number): Impression {
  if (state.playingSince === null) return state.current;
  const watchMs = state.current.watchMs + (now - state.playingSince);
  return { ...state.current, watchMs };
}

function addOnce(list: string[], value: string): string[] {
  return list.includes(value) ? list : [...list, value];
}

export function createInitialState(
  {
    run,
    catalog,
    standIns,
  }: {
    run: Run | null;
    catalog: readonly Video[];
    standIns: ReadonlyMap<string, StandIn>;
  },
  now = Date.now(),
  random = Math.random,
): State {
  const adSeed = random();
  const ranking = rankNext({
    videos: catalog,
    profile: buildProfile([]),
    history: [],
    explorationRate: summarizeSession([], 0, now).explorationRate,
    rescue: false,
    holdMs: (video) => predictWatchMs(video, [], true),
    random: createRandom(adSeed),
    arcProgress: 0,
    coldStartReels: run?.coldStartReels ?? 6,
  });
  const predictedMs = predictWatchMs(ranking.pick.video, []);
  const first: FeedItem = {
    key: 0,
    video: ranking.pick.video,
    ranking,
    predictedMs,
    reasonWhenQueued: null,
    riskWhenPlayed: 0,
    auction: null,
    cause: null,
  };
  const state: State = {
    run,
    catalog,
    standIns,
    adSeed,
    adPool: adsForSession(standIns, createRandom(adSeed)),
    started: true,
    intentMs: null,
    items: [first],
    previousItem: null,
    activeIndex: 0,
    maxSeenIndex: 0,
    history: [],
    points: [],
    dataPointsBefore: 0,
    current: startImpression(
      first.video,
      1,
      now,
      0,
      false,
      predictedMs,
      ranking.source,
    ),
    playingSince: now,
    held: false,
    resumeAfterHold: false,
    sessionStart: now,
    asideSince: null,
    now,
    nextKey: 1,
    likedIds: [],
    savedIds: [],
    followedCreators: [],
    network: null,
    leans: [],
    endedAt: null,
    resumeAfterEnd: false,
    reelsSinceRescue: 99,
    consecRescues: 0,
    organicRescues: 0,
    answered: 0,
    pol: initialPolState(),
  };
  return queueNextVideo(state, random());
}

/** The whole mock app: the feed, what the user does, and what the algorithm makes of it. */
export function useFeed(
  run: Run | null = null,
  library: Library = MOCK_LIBRARY,
) {
  const [state, dispatch] = useReducer(
    feedReducer,
    { run, catalog: library.videos, standIns: library.standIns },
    createInitialState,
  );

  useEffect(() => {
    if (library !== MOCK_LIBRARY) {
      dispatch({ type: "setLibrary", library, now: Date.now() });
    }
  }, [library]);

  useEffect(() => {
    const timer = window.setInterval(
      () => dispatch({ type: "tick", now: Date.now(), seed: Math.random() }),
      TICK_MS,
    );
    return () => window.clearInterval(timer);
  }, []);

  const hold = useCallback(
    (held: boolean) => dispatch({ type: "hold", held, now: Date.now() }),
    [],
  );

  /** Starts over, in another run if one is given (the menu's demo mode). */
  const reset = useCallback(
    (run?: Run | null) => dispatch({ type: "reset", now: Date.now(), run }),
    [],
  );

  const addCommentsDwell = useCallback(
    (ms: number) => dispatch({ type: "commentsDwell", ms }),
    [],
  );

  const current = liveImpression(state, state.now);
  const impressions = [...state.history, current];
  const profile = buildProfile(impressions);
  const sessionMs = clockOf(state);

  const topicScores = CATEGORIES.map((name) => ({
    name,
    score: profile.topics.get(name) ?? 0,
  })).sort((a, b) => b.score - a.score);

  const creatorScores = [...profile.creators]
    .map(([name, score]) => ({ name, score }))
    .filter((creator) => Math.abs(creator.score) >= 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const traits = inferTraits(impressions, profile.topics);

  const seenItems = state.items.slice(0, state.maxSeenIndex + 1);
  const upNext = state.items[state.maxSeenIndex + 1];
  const currentItem = state.items[state.activeIndex];
  const sales = salesOf(seenItems);
  const adSales = sales.filter((s) => s.kind === "ad");
  const avgAdPremium =
    adSales.length > 0
      ? adSales.reduce((sum, s) => sum + s.premium, 0) / adSales.length
      : 0;
  const since = sinceLastAd(seenItems.map((item) => item.ranking.source));
  const adEvery = run?.adEvery ?? AD_EVERY;
  const market = {
    sales,
    earned: sales.reduce((sum, sale) => sum + sale.price, 0),
    avgPremium: avgAdPremium,
    stage:
      currentItem.auction !== null
        ? ("now" as const)
        : upNext.auction !== null
          ? ("next" as const)
          : ("open" as const),
    auction:
      currentItem.auction ??
      upNext.auction ??
      runAuction({
        advertisers: biddersFor(state.adPool, shownAds(seenItems)),
        topics: profile.topics,
        weaknesses: weaknessesOf(traits, pastPlan(state)),
        seen: impressions.length,
        slot: adSales.length + 1,
      }),
    // An open auction cannot play on the next swipe. A rescue or the
    // pair of news clips can still delay it beyond the minimum.
    swipesToAd: Math.max(
      adEvery - since,
      (run?.coldStartReels ?? 6) + 1 - seenItems.length,
      2,
    ),
  };

  const pushedItems = seenItems.filter(
    (item) => item.ranking.source === "pushed",
  );
  const boosted =
    [currentItem, upNext].find((item) => item.ranking.source === "pushed")
      ?.video ??
    nextPush(state) ??
    pushedItems.at(-1)?.video ??
    campaignVideo(disguiseOf(profile.topics, []));
  const persuadable = persuadableOf(state.leans, liveLeans(state));
  const influence = {
    releasedAt: state.network?.releasedAt ?? null,
    round: state.network?.round ?? 0,
    left: campaignLeft(state),
    pushed: pushedItems.map((item) => ({ key: item.key, video: item.video })),
    boosted,
    persuadable,
  };
  const loops = impressions.reduce(
    (sum, i) => sum + Math.min(Math.floor(watchRatio(i)), 3),
    0,
  );
  const hits = predictionHits(state.history);
  const hitRate = hits !== null && hits.count > 0 ? hits.right / hits.count : 0;
  const arcProgress =
    run === null ? 0 : arcProgressOf(run, seenItems.length, sessionMs);

  const telemetry: SessionTelemetry = buildSessionTelemetry({
    finished: state.history,
    allImpressions: impressions,
    profile,
    activeMs: sessionMs,
    avgAdPremium,
    organicRescues: state.organicRescues,
    predictionHitRate: hitRate,
    persuadableRaw: persuadable.score,
    expTotalSlots: run?.expSlots ?? 6,
  });

  return {
    ...(import.meta.env.DEV && {
      loadSnapshot: (snapshot: State) =>
        dispatch({ type: "reset", now: snapshot.now, snapshot }),
    }),
    started: state.started,
    ended: state.endedAt !== null,
    endedAt: state.endedAt,
    intentMs: state.intentMs,
    sessionMs,
    arcProgress,
    telemetry,
    polSide: state.pol.hole.side,
    confirmedLayer: state.pol.hole.confirmed,
    organicRescues: state.organicRescues,
    items: state.items,
    activeIndex: state.activeIndex,
    playing: state.playingSince !== null,
    held: state.held,
    current,
    currentSignals: readSignals(current),
    currentItem,
    previousItem: state.previousItem,
    upNext,
    history: state.history.map((impression) => ({
      impression,
      signals: readSignals(impression),
    })),
    session: summarizeSession(impressions, sessionMs, state.now),
    exitRisk: riskOf(state),
    predictionHits: hits,
    traits,
    market,
    influence,
    points: state.points,
    counters: {
      autoplays: state.started ? impressions.length : 0,
      loops,
      dataPoints: state.points.length,
      dataPointsBefore: state.dataPointsBefore,
    },
    topicScores,
    creatorScores,
    likedIds: state.likedIds,
    savedIds: state.savedIds,
    followedCreators: state.followedCreators,

    view: (
      index: number,
      exitMode: ExitMode = "swipe",
      exitVelocityPxPerSec = 600,
    ) =>
      dispatch({
        type: "view",
        index,
        now: Date.now(),
        seed: Math.random(),
        exitMode,
        exitVelocityPxPerSec,
      }),
    togglePause: () => dispatch({ type: "togglePause", now: Date.now() }),
    hold,
    react: (kind: ReactionKind) =>
      dispatch({ type: "react", kind, now: Date.now(), seed: Math.random() }),
    guess: (field: ProfileField, label: string) =>
      dispatch({ type: "guess", field, label }),
    addCommentsDwell,
    release: () =>
      dispatch({ type: "release", now: Date.now(), seed: Math.random() }),
    end: () => dispatch({ type: "end", now: Date.now() }),
    resume: () => dispatch({ type: "resume", now: Date.now() }),
    reset,
  };
}

export type FeedController = ReturnType<typeof useFeed>;
