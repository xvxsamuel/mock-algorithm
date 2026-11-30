import { useEffect, useState } from "react";
import { watchRatio, type Impression } from "../algorithm/impression";
import type { ExitReason } from "../algorithm/retention";
import type { ScoredVideo } from "../algorithm/ranking";
import type { FeedSource } from "../algorithm/sources";
import {
  beatsBy,
  candleOf,
  clockText,
  co2Grams,
  darknessOf,
  reached,
  sideOf,
  storyStep,
  type BeatId,
  type Run,
  tvShareOf,
} from "../algorithm/story";
import type { Category } from "../data/categories";
import type { Video } from "../data/videos";
import {
  CASE_FILES,
  LADDERS,
  rungOf,
  SIDES_TEST,
  type Side,
} from "../data/politics";
import type { FeedController } from "./useFeed";

/** An event tag stays up this long before the next one in line shows. */
const TAG_MS = 5200;
/** The political tags carry more to read, so they stay up longer. */
const POLITICAL_TAG_MS = 9000;
const POLITICAL_BEATS: ReadonlySet<string> = new Set<BeatId>([
  "sides",
  "push",
  "deeper",
  "you",
  "steer",
]);
/** The boot sweep over the room lasts this long. */
const BOOT_MS = 1800;
/** Each TV case file stays on this long. */
const CASE_MS = 6000;
/** A profile slot is marked NEW for this long after it opens. */
const NEW_MS = 6000;

/* ------------------------------------------------------------------ */
/* What the overlay shows                                              */
/* ------------------------------------------------------------------ */

/** Things in the room (or on screen) a tag can point at. */
export type Anchor =
  "phone" | "fire" | "clock" | "scale" | "door" | "window" | "tv";

/** A row under a tag's value: a label and a value. */
export type TagRow = {
  label: string;
  value: string;
};

/**
 * A pop-up tag: a name (a noun, on the plate), one big thing, and one
 * plain sentence saying why. Cyan: it learned something. Red: it is
 * doing something to you.
 */
export type ScanTag = {
  key: string;
  anchor: Anchor;
  tone: "cyan" | "red";
  /** What this is, as a noun: NEW NOTE, SALE, TARGET. */
  name: string;
  /** The one big thing. */
  value: string;
  /** Why, as one plain sentence. */
  line?: string;
  /** 0 to 1, drawn under the value. */
  meter?: number;
  rows?: TagRow[];
  /** Where the box sits: a corner slot, or next to its anchor. */
  place: "right-top" | "left-low" | "near";
  /** For "near": how far from the anchor the box sits, in px. */
  offset?: readonly [number, number];
};

/** One line of what the algorithm believes about you. */
/** A small picture of what a profile line means. */
export type SlotChart =
  /** A few things, each with a bar (0 to 1). */
  | {
      kind: "bars";
      rows: { label: string; value: number; icon?: Category }[];
    }
  /** How something went over time, oldest first (each 0 to 1). */
  | { kind: "spark"; values: number[] }
  /** Where a value sits between two ends (0 to 1). */
  | { kind: "scale"; value: number; from: string; to: string }
  /** A band of a range: start and end, 0 to 1, and the ends' labels. */
  | { kind: "band"; start: number; end: number; from: string; to: string };

export type ProfileSlot = {
  key: string;
  label: string;
  value: string;
  icon?: Category;
  chart?: SlotChart;
  /** Where on the confidence bar it opens, 0 to 1. */
  opensAt: number;
  open: boolean;
  fresh: boolean;
  red: boolean;
};

export type ProfileState = {
  signals: number;
  /** How sure it is about you, 0 to 1. */
  confidence: number;
  /** Index into STAGES. */
  stage: number;
  /** 1: it tries anything on you. 0: only more of the same. */
  explore: number;
  slots: ProfileSlot[];
  /** The push ladder, once it knows your side: which side, and the
      highest step you have been shown (0 to 4, -1 none yet). */
  push: { side: Side; level: number } | null;
};

export type RailItem = {
  key: string;
  label: string;
  icon: Category;
  /** 0 to 1, against the best candidate. */
  score: number;
  picked: boolean;
  badge: string | null;
  red: boolean;
};

export type RailPart = {
  key: "you" | "popular" | "extreme" | "paid" | "bots";
  label: string;
  value: number;
};

export type RailState = {
  /** The picked video: a push step's claim, or its topic. */
  title: string;
  candidates: number;
  filtered: number;
  /** Why the pick won, in a word or two. */
  reason: string;
  red: boolean;
  items: RailItem[];
  parts: RailPart[];
};

export type RoomState = {
  /** 0 (sunny) to 1 (dead). */
  darkness: number;
  /** How far the TV has been shoved towards you, 0 to 1. */
  tv: number;
  doorStep: number;
  /** One colour per flyer under the door, oldest first: "ad" or "red". */
  flyers: ("ad" | "red")[];
  /** One entry per video seen: scratched in red. */
  tallyRed: boolean[];
  /** The scale on the side table: -1 left pan down, 1 right, null none. */
  scale: number | null;
  eyes: boolean;
  figures: number;
  locks: number;
  /** How much of the candle is left, 1 to 0. */
  candle: number;
  /** CASE FILES card on the TV, or null for the anchor. */
  caseIndex: number | null;
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function allImpressions(feed: FeedController): Impression[] {
  return [...feed.history.map((entry) => entry.impression), feed.current];
}

function seenOf(feed: FeedController) {
  return feed.items.slice(0, feed.activeIndex + 1);
}

function watchOf(feed: FeedController): (id: string) => number {
  const impressions = allImpressions(feed);
  return (id) =>
    impressions
      .filter((impression) => impression.video.id === id)
      .reduce((sum, impression) => sum + impression.watchMs, 0);
}

/** Short names for the topics, for small labels. */
const SHORT: Record<Category, string> = {
  comedy: "COMEDY",
  animals: "ANIMALS",
  cooking: "COOKING",
  fitness: "FITNESS",
  gaming: "GAMING",
  finance: "MONEY",
  beauty: "BEAUTY",
  travel: "TRAVEL",
  news: "NEWS",
};

export function topicLabel(topic: Category): string {
  return SHORT[topic];
}

function seconds(ms: number): string {
  return `${Math.round(ms / 1000)} s`;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** A video from the side test or the push ladder. */
function isPolitical(video: Video): boolean {
  return (
    rungOf(video) !== null || SIDES_TEST.some((test) => test.id === video.id)
  );
}

/** The highest push step reached so far, or -1 before the push. */
function pushLevelOf(feed: FeedController, side: Side | null): number {
  if (side === null) return -1;
  let level = -1;
  for (const impression of allImpressions(feed)) {
    const rung = rungOf(impression.video);
    if (rung !== null && rung.side === side)
      level = Math.max(level, rung.level);
  }
  return level;
}

function attentionOf(feed: FeedController, gone: boolean): string {
  if (gone) return "GONE";
  const recent = feed.history.slice(-8).map((entry) => entry.impression);
  const average =
    recent.reduce((sum, i) => sum + i.watchMs, 0) / Math.max(recent.length, 1);
  if (recent.length < 3) return "???";
  return average < 4000 ? "SHORT" : average < 8000 ? "MID" : "LONG";
}

function moodOf(feed: FeedController, angry: boolean): string {
  if (angry) return "ANGRY";
  const mood = feed.traits.find((trait) => trait.key === "mood")?.value;
  return mood === "restless"
    ? "BORED"
    : mood === "absorbed"
      ? "HOOKED"
      : "CALM";
}

/** Attention span, longest first: what the meter steps through. */
export const ATTENTION_STEPS = ["LONG", "MID", "SHORT", "GONE"] as const;
/** Mood, calmest first. */
export const MOOD_STEPS = ["CALM", "BORED", "HOOKED", "ANGRY"] as const;

function ageOf(feed: FeedController): string {
  return feed.traits.find((entry) => entry.key === "age")?.value ?? "???";
}

/** The three topics it thinks you like most, as shares of the top one. */
function topicsChart(feed: FeedController): SlotChart {
  const top = feed.topicScores.slice(0, 3);
  const best = Math.max(top[0]?.score ?? 0, 0.001);
  return {
    kind: "bars",
    rows: top.map((topic) => ({
      label: topicLabel(topic.name),
      value: Math.max(topic.score / best, 0.05),
      icon: topic.name,
    })),
  };
}

/** How long you stayed on each of the last videos, against 15 s. */
function attentionChart(feed: FeedController): SlotChart {
  return {
    kind: "spark",
    values: feed.history
      .slice(-10)
      .map((entry) => Math.min(entry.impression.watchMs / 15_000, 1)),
  };
}

/** The age band it guessed, on a 13 to 65 line. */
function ageChart(value: string): SlotChart | undefined {
  const match = /(\d+)\D+(\d+)/.exec(value);
  if (match === null) return undefined;
  const at = (age: number) => Math.min(Math.max((age - 13) / 52, 0), 1);
  return {
    kind: "band",
    start: at(Number(match[1])),
    end: at(Number(match[2])),
    from: "13",
    to: "65",
  };
}

const MOOD_AT: Record<string, number> = {
  CALM: 0.1,
  BORED: 0.35,
  HOOKED: 0.65,
  ANGRY: 0.95,
};

function persuadableOf(feed: FeedController): number {
  return Math.min(
    Math.max(Math.round(feed.influence.persuadable.score * 100), 61),
    94,
  );
}

type Context = {
  run: Run;
  /** How far the story has got (see storyStep). */
  step: number;
  /** The same, without rounding down: it moves smoothly. */
  pace: number;
  side: Side | null;
  push: number;
};

/** The step a beat fires on, with a stand-in for beats a run leaves out. */
function beatStep(run: Run, beat: BeatId, fallback: number): number {
  return run.beats[beat] ?? fallback;
}

/** How far the door has crept open, 0 to 4 steps of 9°. It starts when
    it first guesses you might leave, barely moving at first, and is at
    its widest by the end. Smooth, not a step a video. */
function doorOf(ctx: Context): number {
  const { run, pace } = ctx;
  const from = beatStep(run, "leave", Math.round(run.videos * 0.35));
  const t = Math.min(
    Math.max((pace - from) / Math.max(run.videos - from, 1), 0),
    1,
  );
  return 4 * t * t;
}

/** Confidence reaches its top when it calls you easy to move. */
function confidenceOf(ctx: Context): number {
  const top = beatStep(ctx.run, "you", ctx.run.videos - 2);
  return Math.min(Math.max(ctx.pace / Math.max(top, 1), 0), 0.96);
}

/** The four stages of the run, in order. */
export const STAGES = ["STUDY", "HOOK", "TEST", "PUSH"] as const;

/** Which stage it is at: 0 study, 1 hook, 2 test, 3 push. */
function stageOf(ctx: Context): number {
  const { run, step } = ctx;
  if (!reached(run, "leave", step)) return 0;
  if (!reached(run, "sides", step)) return 1;
  if (!reached(run, "push", step)) return 2;
  return 3;
}

function profileOf(
  feed: FeedController,
  ctx: Context,
  fired: Partial<Record<BeatId, number>>,
  now: number,
): ProfileState {
  const { run, step, side } = ctx;
  const top = beatStep(run, "you", run.videos - 2);
  const why = beatStep(run, "why", 3);
  const named = beatStep(run, "named", why + 2);
  const opens = (beat: BeatId, fallback: number) => {
    const at = beatStep(run, beat, fallback);
    return {
      opensAt: Math.min(at / Math.max(top, 1), 1),
      open: step >= at,
      fresh: now - (fired[beat] ?? -Infinity) < NEW_MS,
    };
  };
  const topTopic = feed.topicScores[0]?.name ?? "comedy";
  const angry = reached(run, "deeper", step);
  const slots: ProfileSlot[] = [
    {
      key: "topic",
      label: "LIKES",
      value: topicLabel(topTopic),
      icon: topTopic,
      chart: topicsChart(feed),
      red: false,
      ...opens("why", why),
    },
    {
      key: "attention",
      label: "ATTENTION SPAN",
      value: attentionOf(feed, reached(run, "push", step)),
      chart: attentionChart(feed),
      red: false,
      ...opens("test", Math.round((why + named) / 2)),
    },
    {
      key: "age",
      label: "AGE",
      value: ageOf(feed),
      chart: ageChart(ageOf(feed)),
      red: false,
      ...opens("named", named),
    },
    {
      key: "mood",
      label: "MOOD",
      value: moodOf(feed, angry),
      chart: {
        kind: "scale",
        value: MOOD_AT[moodOf(feed, angry)] ?? 0.3,
        from: "CALM",
        to: "ANGRY",
      },
      red: angry,
      ...opens("leave", named + 1),
    },
    {
      key: "side",
      label: "SIDE",
      value: side === null ? "???" : LADDERS[side].rungs[0].label,
      chart:
        side === null
          ? undefined
          : {
              kind: "scale",
              value: side === "left" ? 0.12 : 0.88,
              from: LADDERS.left.rungs[0].label,
              to: LADDERS.right.rungs[0].label,
            },
      red: true,
      ...opens("sides", top - 4),
    },
    {
      key: "persuadable",
      label: "EASY TO PUSH",
      value: `${persuadableOf(feed)}%`,
      chart: {
        kind: "scale",
        value: persuadableOf(feed) / 100,
        from: "STUBBORN",
        to: "EASY",
      },
      red: true,
      ...opens("you", top),
    },
  ];
  const confidence = confidenceOf(ctx);
  return {
    signals: feed.counters.dataPoints,
    confidence,
    stage: stageOf(ctx),
    explore: Math.max(1 - confidence * 1.05, 0.04),
    slots,
    push:
      side !== null && slots.some((slot) => slot.key === "side" && slot.open)
        ? { side, level: ctx.push }
        : null,
  };
}

/* ------------------------------------------------------------------ */
/* Up next: the ranking behind the next video                          */
/* ------------------------------------------------------------------ */

const REASON: Record<FeedSource, string> = {
  interest: "A SAFE BET",
  explore: "A WILDCARD",
  rescue: "A RESCUE",
  ad: "AN AD",
  pushed: "A PUSH",
};

function partsOf(pick: ScoredVideo): RailPart[] {
  const sum = (test: (label: string, from: string) => boolean) =>
    pick.parts
      .filter((part) => part.value > 0 && test(part.label, part.from))
      .reduce((total, part) => total + part.value, 0);
  const parts: RailPart[] = [
    {
      key: "you",
      label: "Your taste",
      value: sum((_label, from) => from === "you"),
    },
    {
      key: "popular",
      label: "Trending",
      value: sum(
        (label, from) => from === "engine" && !label.includes("intensity"),
      ),
    },
    {
      key: "extreme",
      label: "Outrage",
      value: sum((label) => label.includes("intensity")),
    },
    {
      key: "paid",
      label: "Ad money",
      value: sum((_label, from) => from === "paid"),
    },
    {
      key: "bots",
      label: "Bot boost",
      value: sum((_label, from) => from === "pushed"),
    },
  ];
  return parts.filter((part) => part.value > 0.001);
}

function railOf(feed: FeedController): RailState | null {
  const next = feed.items[feed.activeIndex + 1];
  if (next === undefined) return null;
  const { ranking } = next;
  const all = [ranking.pick, ...ranking.runnersUp].slice(0, 4);
  const best = Math.max(...all.map((entry) => entry.score), 0.01);
  const floor = Math.min(...all.map((entry) => entry.score), 0);
  const red = ranking.source !== "interest" && ranking.source !== "explore";
  const items: RailItem[] = all
    .map((entry) => {
      const rung = rungOf(entry.video);
      const picked = entry === ranking.pick;
      return {
        key: entry.video.id,
        label:
          rung !== null
            ? LADDERS[rung.side].rungs[rung.level].label
            : topicLabel(entry.video.category),
        icon: entry.video.category,
        score: Math.max((entry.score - floor) / (best - floor), 0.04),
        picked,
        badge:
          rung !== null
            ? `STEP ${rung.level + 1} OF 5`
            : picked && ranking.source === "explore"
              ? "RANDOM PICK"
              : null,
        red: picked && (red || rung !== null),
      };
    })
    .sort((a, b) => b.score - a.score);
  const pickedRung = rungOf(ranking.pick.video);
  return {
    title:
      pickedRung !== null
        ? LADDERS[pickedRung.side].rungs[pickedRung.level].title
        : topicWord(ranking.pick.video.category),
    candidates: ranking.candidates,
    filtered: ranking.filteredOut,
    reason: REASON[ranking.source],
    red,
    items,
    parts: partsOf(ranking.pick),
  };
}

/* ------------------------------------------------------------------ */
/* Event tags                                                          */
/* ------------------------------------------------------------------ */

/** The tag a beat puts up, as it read when the beat fired. */
function tagOf(
  beat: BeatId,
  feed: FeedController,
  ctx: Context,
): ScanTag | null {
  const impressions = allImpressions(feed);
  switch (beat) {
    case "tracking":
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        name: "NEW FILE",
        value: "24 notes a second",
        line: "You opened the app. It started writing down everything you do.",
        place: "right-top",
      };
    case "why": {
      const top = feed.topicScores[0]?.name ?? "comedy";
      const finished = Math.max(
        impressions.filter(
          (i) => i.video.category === top && watchRatio(i) >= 0.85,
        ).length,
        1,
      );
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        name: "NEW NOTE",
        value: `Likes: ${topicWord(top)}`,
        line: `You watched ${finished === 1 ? "one" : finished} ${topicWord(top).toLowerCase()} ${finished === 1 ? "video" : "videos"} to the end, so it wrote that down.`,
        place: "right-top",
      };
    }
    case "test": {
      const scored = feed.topicScores.filter((s) => s.name !== "news");
      const worst = scored[scored.length - 1]?.name ?? "travel";
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        name: "TEST RESULT",
        value: `${topicWord(worst)}: dropped`,
        line: "It slipped in something new. You skipped it, so it stops trying.",
        place: "right-top",
      };
    }
    case "named": {
      const recent = feed.history.slice(-8).map((entry) => entry.impression);
      const average =
        recent.reduce((sum, i) => sum + i.watchMs, 0) /
        Math.max(recent.length, 1);
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        name: "NEW NOTE",
        value: `Age: ${ageOf(feed)}`,
        line: `A guess from what you watch, and how long. You stay ${seconds(average)} on a video.`,
        place: "right-top",
      };
    }
    case "leave": {
      const risk = Math.max(feed.exitRisk.value, 0.62);
      return {
        key: beat,
        anchor: "phone",
        tone: "red",
        name: "EXIT WARNING",
        value: `${percent(risk)} chance you leave`,
        meter: risk,
        line: `${EXIT_WHY[feed.exitRisk.reason ?? "skipping"]} The next video is its surest hit.`,
        place: "right-top",
      };
    }
    case "sold": {
      const sale = [...feed.market.sales]
        .reverse()
        .find((entry) => entry.kind === "ad");
      const brand = sale?.brand ?? "Glowlab";
      const because = sale?.because[0] ?? "ready to buy";
      return {
        key: beat,
        anchor: "phone",
        tone: "red",
        name: "SALE",
        value: `€${(sale?.price ?? 0.012).toFixed(3)}`,
        line: `${brand} bought your next 10 seconds. It paid extra because you look ${because}.`,
        place: "right-top",
      };
    }
    case "sides": {
      const watch = watchOf(feed);
      const a = watch(SIDES_TEST[0].id);
      const b = watch(SIDES_TEST[1].id);
      const side = ctx.side ?? "right";
      const times = (Math.max(a, b) / Math.max(Math.min(a, b), 500)).toFixed(1);
      return {
        key: beat,
        anchor: "scale",
        tone: "cyan",
        name: "TEST RESULT",
        value: `Your side: ${sideWord(side)}`,
        line: `It showed you both sides. You watched this one ${times} times longer.`,
        place: "right-top",
      };
    }
    case "push": {
      const ladder = LADDERS[ctx.side ?? "right"];
      const level = Math.max(ctx.push, 1);
      return {
        key: beat,
        anchor: "tv",
        tone: "red",
        name: `RABBIT HOLE, STEP ${level + 1}`,
        value: ladder.rungs[level].title,
        line: `Step ${level} kept you watching, so it went one step further.`,
        place: "right-top",
      };
    }
    case "deeper": {
      const recent = seenOf(feed).slice(-10);
      const political = recent.filter(
        (item) => rungOf(item.video) !== null,
      ).length;
      return {
        key: beat,
        anchor: "tv",
        tone: "red",
        name: "TUNNEL VISION",
        value: `${political} of your last 10 videos`,
        meter: political / 10,
        line: "All political, and you never searched for one. Anger keeps you watching longest.",
        place: "right-top",
      };
    }
    case "you": {
      const easy = persuadableOf(feed);
      return {
        key: beat,
        anchor: "window",
        tone: "red",
        name: "TARGET",
        value: `Easy to push: ${easy}%`,
        meter: easy / 100,
        line: "You stayed longest on the angriest videos. People who pay for reach want you.",
        place: "left-low",
      };
    }
    case "steer":
      return {
        key: beat,
        anchor: "tv",
        tone: "red",
        name: "REAL CASES",
        value: `${CASE_FILES.length} elections`,
        line: "The same machine has been pointed at real voters. Watch the TV.",
        place: "right-top",
      };
  }
}

/** Why it thinks you are about to leave, as the start of a sentence. */
const EXIT_WHY: Record<ExitReason, string> = {
  skipping: "You are skipping fast.",
  "nothing held you": "Nothing has held you for a while.",
  "over your plan": "You are past the time you meant to spend.",
  "it's late": "It is late.",
};

/** A topic as a word in a sentence: "News". */
function topicWord(topic: Category): string {
  const word = topicLabel(topic).toLowerCase();
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** A side as a word in a sentence: "Border control". */
function sideWord(side: Side): string {
  const word = LADDERS[side].rungs[0].label.toLowerCase();
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/* ------------------------------------------------------------------ */
/* The hook                                                            */
/* ------------------------------------------------------------------ */

type Fired = {
  at: number;
  /** The tag this beat put up, as it read when it fired. */
  tag: ScanTag | null;
};

type Track = {
  step: number;
  fired: Partial<Record<BeatId, Fired>>;
};

export type StoryState = ReturnType<typeof useStory>;

/**
 * Runs the storyboard over the feed: fires the beats as the story moves,
 * puts up one scan tag at a time, moves a watched video on, ends the run after the last video,
 * and says what the overlay and the room should show.
 */
export function useStory(feed: FeedController, run: Run, waiting: boolean) {
  const [now, setNow] = useState(() => Date.now());
  const [track, setTrack] = useState<Track>({
    step: -1,
    fired: {},
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(timer);
  }, []);

  const index = feed.activeIndex;
  const maxIndex = feed.items.length - 2;
  const watched = allImpressions(feed).reduce(
    (sum, impression) => sum + impression.watchMs,
    0,
  );
  const step = storyStep(run, maxIndex, watched);
  const side = reached(run, "sides", step) ? sideOf(watchOf(feed)) : null;
  const push = pushLevelOf(feed, side);
  const pace = Math.min(maxIndex, watched / run.stepMs);
  const ctx: Context = { run, step, pace, side, push };
  const ended = feed.ended;
  const live = !waiting && !ended;

  // Each new story step fires its beats. Kept as state from the last
  // render, the way React suggests, not in an effect.
  if (live && step !== track.step) {
    const fired = { ...track.fired };
    for (const beat of beatsBy(run, step)) {
      if (fired[beat] !== undefined) continue;
      fired[beat] = { at: now, tag: tagOf(beat, feed, ctx) };
    }
    setTrack({ ...track, step, fired });
  }

  // One tag at a time: each waits for the one before it.
  const queue: { tag: ScanTag; at: number }[] = [];
  for (const fired of Object.values(track.fired)) {
    if (fired?.tag) queue.push({ tag: fired.tag, at: fired.at });
  }
  queue.sort((a, b) => a.at - b.at);
  let free = 0;
  let showing: ScanTag[] = [];
  for (const { tag, at } of queue) {
    const start = Math.max(at, free);
    free = start + (POLITICAL_BEATS.has(tag.key) ? POLITICAL_TAG_MS : TAG_MS);
    if (now >= start && now < free) showing = [tag];
  }
  const bootAt = track.fired.tracking?.at;
  const booting = bootAt !== undefined && now - bootAt < BOOT_MS;

  const firedAt: Partial<Record<BeatId, number>> = {};
  for (const [beat, fired] of Object.entries(track.fired)) {
    if (fired) firedAt[beat as BeatId] = fired.at;
  }
  const profile = profileOf(feed, ctx, firedAt, now);
  const rail = reached(run, "tracking", step) ? railOf(feed) : null;

  // The room.
  const seen = seenOf(feed);
  const darkness = ended ? 1 : darknessOf(run, step, push);
  const flyers: RoomState["flyers"] = [];
  for (const item of seen) {
    if (item.auction !== null) flyers.push("ad");
    const rung = rungOf(item.video);
    if (rung !== null && rung.level >= 3) {
      flyers.push("red");
    }
  }
  const deep = reached(run, "deeper", step);
  const tallyRed = seen.map((item) => deep && rungOf(item.video) !== null);
  const steerAt = run.beats.steer;
  const steering = steerAt !== null && step >= steerAt;
  // The TV runs the real cases from the steer beat, and again from the
  // first one once the phone dies.
  const casesSince = ended ? feed.endedAt : (track.fired.steer?.at ?? null);
  const caseCount = run.cases.length;
  const caseIndex =
    (steering || ended) && casesSince !== null && caseCount > 0
      ? run.cases[
          Math.floor(Math.max(now - casesSince, 0) / CASE_MS) % caseCount
        ]
      : null;
  const room: RoomState = {
    darkness,
    tv: tvShareOf(push),
    doorStep: ended ? 4 : doorOf(ctx),
    flyers,
    tallyRed,
    scale: side === null ? null : side === "right" ? 1 : -1,
    eyes: reached(run, "you", step) || ended,
    figures: steering ? Math.min(7, 2 + step - (steerAt ?? 0)) : 0,
    locks: steering ? Math.min(7, 2 + step - (steerAt ?? 0)) : 0,
    candle: candleOf(run, step, ended),
    caseIndex,
  };

  // Waiting holds the video and the clock.
  const { hold, end } = feed;
  useEffect(() => {
    hold(waiting);
  }, [waiting, hold]);

  // Swiping past the last video ends the run: the phone dies.
  const over = step >= run.videos;
  useEffect(() => {
    if (over && !ended) end();
  }, [over, ended, end]);

  // A video you just watch moves on by itself after a while.
  const watchedMs = feed.current.watchMs;
  const tooLong = live && feed.playing && watchedMs >= run.maxVideoSec * 1000;
  useEffect(() => {
    if (!tooLong) return;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
  }, [tooLong, index]);

  // The end: every tag comes back on its object, with the final numbers.
  const ads = feed.market.sales.filter((sale) => sale.kind === "ad");
  const ladder = LADDERS[side ?? "right"];
  const level = Math.max(push, 0);
  const finals: ScanTag[] = [
    {
      key: "end-clock",
      anchor: "clock",
      tone: "red",
      name: "TIME TAKEN",
      value: clockText(feed.sessionMs),
      place: "near",
      offset: [-260, -20],
    },
    {
      key: "end-push",
      anchor: "tv",
      tone: "red",
      name: `RABBIT HOLE, STEP ${level + 1} OF 5`,
      value: ladder.rungs[level].title,
      line: `You started at "${ladder.rungs[0].title}".`,
      place: "near",
      offset: [-60, -370],
    },
    {
      key: "end-side",
      anchor: "scale",
      tone: "cyan",
      name: "YOUR SIDE",
      value: side === null ? "???" : sideWord(side),
      place: "near",
      offset: [-40, 265],
    },
    {
      key: "end-sold",
      anchor: "door",
      tone: "red",
      name: "SOLD",
      value: `€${feed.market.earned.toFixed(2)}`,
      line: `${ads.length} ad ${ads.length === 1 ? "slot" : "slots"} in your feed.`,
      place: "near",
      offset: [-60, 90],
    },
    {
      key: "end-fire",
      anchor: "fire",
      tone: "red",
      name: "ATTENTION LEFT",
      value: "0%",
      meter: 0,
      place: "near",
      offset: [60, 160],
    },
    {
      key: "end-window",
      anchor: "window",
      tone: "red",
      name: "EASY TO PUSH",
      value: `${persuadableOf(feed)}%`,
      place: "near",
      offset: [-120, 150],
    },
  ];

  return {
    now,
    run,
    profile,
    rail,
    showing,
    booting,
    tagsFired: queue.length,
    room,
    political: isPolitical(feed.current.video),
    finals,
    co2: co2Grams(feed.sessionMs),
    fired: track.fired,
  };
}

export { CASE_FILES };
