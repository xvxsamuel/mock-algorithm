import { useEffect, useState } from "react";
import { watchRatio, type Impression } from "../algorithm/impression";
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
} from "../algorithm/story";
import type { Category } from "../data/categories";
import {
  CASE_FILES,
  EXHIBITS,
  exhibitOf,
  LADDERS,
  rungOf,
  SIDES_TEST,
  type Exhibit,
  type Side,
} from "../data/politics";
import type { FeedController } from "./useFeed";

/** An event tag stays up this long before the next one in line shows. */
const TAG_MS = 5200;
/** The boot sweep over the room lasts this long. */
const BOOT_MS = 1800;
/** A real fake is stamped once it has been watched this long. */
const STAMP_AFTER_MS = 2600;
/** The feed freezes this long while the stamp lands. */
const FREEZE_MS = 2600;
/** Each TV case file stays on this long. */
const CASE_MS = 6000;
/** A profile slot is marked NEW for this long after it opens. */
const NEW_MS = 6000;

/* ------------------------------------------------------------------ */
/* What the overlay shows                                              */
/* ------------------------------------------------------------------ */

/** Things in the room (or on screen) a tag can point at. */
export type Anchor =
  | "phone"
  | "fire"
  | "clock"
  | "scale"
  | "plaques"
  | "door"
  | "window"
  | "tv"
  | "evidence";

/** A row under a tag's value: a label, and a value or a meter. */
export type TagRow = {
  label: string;
  value?: string;
  /** 0 to 1. */
  meter?: number;
  red?: boolean;
};

/**
 * A scan tag: what the algorithm is doing (verb), when (video number),
 * the thing it measured (label, value, meter) and why (the signal).
 */
export type ScanTag = {
  key: string;
  anchor: Anchor;
  /** Cyan: it learns about you. Red: it acts on you. */
  tone: "cyan" | "red";
  verb: string;
  when?: string;
  label: string;
  value: string;
  meter?: number;
  rows?: TagRow[];
  why?: string;
  big?: boolean;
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
  phase: string;
  red: boolean;
  /** 1: it tries anything on you. 0: only more of the same. */
  explore: number;
  slots: ProfileSlot[];
  fakes: { seen: number; total: number } | null;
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
  doorStep: number;
  /** One colour per flyer under the door, oldest first: "ad" or "red". */
  flyers: ("ad" | "red")[];
  /** One entry per video seen: scratched in red. */
  tallyRed: boolean[];
  /** Push plaques nailed above the TV, lowest first. */
  plaques: string[];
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

export type ExhibitState = {
  exhibit: Exhibit;
  number: number;
  total: number;
  stamped: boolean;
  watchedSec: number;
};

/** A real fake pinned on the wall as evidence. */
export type Pin = { id: string; number: number; claim: string; source: string };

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

/** The highest push step reached so far, or -1 before the push. */
function pushLevelOf(feed: FeedController, side: Side | null): number {
  if (side === null) return -1;
  let level = -1;
  for (const impression of allImpressions(feed)) {
    const rung = rungOf(impression.video);
    if (rung !== null && rung.side === side)
      level = Math.max(level, rung.level);
    if (exhibitOf(impression.video) !== null) level = Math.max(level, 4);
  }
  return level;
}

function attentionOf(feed: FeedController, gone: boolean): string {
  if (gone) return "GONE";
  const recent = feed.history.slice(-8).map((entry) => entry.impression);
  const average =
    recent.reduce((sum, i) => sum + i.watchMs, 0) / Math.max(recent.length, 1);
  if (recent.length < 3) return "???";
  return average < 4000 ? "SHORT" : average < 8000 ? "MEDIUM" : "LONG";
}

function moodOf(feed: FeedController, angry: boolean): string {
  if (angry) return "ANGRY";
  const mood = feed.traits.find((trait) => trait.key === "mood")?.value;
  return mood === "restless"
    ? "RESTLESS"
    : mood === "absorbed"
      ? "HOOKED"
      : "BORED";
}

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
  BORED: 0.15,
  HOOKED: 0.45,
  RESTLESS: 0.65,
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

function phaseOf(ctx: Context): { phase: string; red: boolean } {
  const { run, step } = ctx;
  if (!reached(run, "tracking", step))
    return { phase: "STARTING UP", red: false };
  if (!reached(run, "why", step))
    return { phase: "GETTING TO KNOW YOU", red: false };
  if (!reached(run, "leave", step))
    return { phase: "FIGURING YOU OUT", red: false };
  if (!reached(run, "sides", step))
    return { phase: "KEEPING YOU HERE", red: false };
  if (!reached(run, "push", step))
    return { phase: "TESTING YOUR VIEWS", red: false };
  return { phase: "PUSHING YOU", red: true };
}

function profileOf(
  feed: FeedController,
  ctx: Context,
  fired: Partial<Record<BeatId, number>>,
  now: number,
  fakes: { seen: number; total: number } | null,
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
      label: "TOP TOPIC",
      value: topicLabel(topTopic),
      icon: topTopic,
      chart: topicsChart(feed),
      red: false,
      ...opens("why", why),
    },
    {
      key: "attention",
      label: "ATTENTION",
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
      label: "EASY TO MOVE",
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
    ...phaseOf(ctx),
    explore: Math.max(1 - confidence * 1.05, 0.04),
    slots,
    fakes,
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
  interest: "YOU'LL LIKE IT",
  explore: "TRYING SOMETHING NEW",
  rescue: "STOPPING YOU LEAVING",
  ad: "PAID AD",
  pushed: "PUSHED ON YOU",
};

function partsOf(pick: ScoredVideo): RailPart[] {
  const sum = (test: (label: string, from: string) => boolean) =>
    pick.parts
      .filter((part) => part.value > 0 && test(part.label, part.from))
      .reduce((total, part) => total + part.value, 0);
  const parts: RailPart[] = [
    {
      key: "you",
      label: "LIKE WHAT YOU WATCH",
      value: sum((_label, from) => from === "you"),
    },
    {
      key: "popular",
      label: "POPULAR RIGHT NOW",
      value: sum(
        (label, from) => from === "engine" && !label.includes("intensity"),
      ),
    },
    {
      key: "extreme",
      label: "MORE EXTREME",
      value: sum((label) => label.includes("intensity")),
    },
    {
      key: "paid",
      label: "SOMEONE PAID",
      value: sum((_label, from) => from === "paid"),
    },
    {
      key: "bots",
      label: "FAKE ACCOUNTS BOOSTED IT",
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
      const exhibit = exhibitOf(entry.video);
      const picked = entry === ranking.pick;
      return {
        key: entry.video.id,
        label:
          rung !== null
            ? LADDERS[rung.side].rungs[rung.level].label
            : exhibit !== null
              ? "CAMPAIGN CLIP"
              : topicLabel(entry.video.category),
        icon: entry.video.category,
        score: Math.max((entry.score - floor) / (best - floor), 0.04),
        picked,
        badge:
          rung !== null
            ? `STEP ${rung.level + 1} OF 5`
            : exhibit !== null
              ? "STEP 5 OF 5"
              : picked && ranking.source === "explore"
                ? "RANDOM PICK"
                : null,
        red: picked && (red || rung !== null || exhibit !== null),
      };
    })
    .sort((a, b) => b.score - a.score);
  return {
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

function videoNo(index: number): string {
  return `VIDEO ${index + 1}`;
}

/** The tag a beat puts up, as it read when the beat fired. */
function tagOf(
  beat: BeatId,
  feed: FeedController,
  ctx: Context,
): ScanTag | null {
  const when = videoNo(feed.activeIndex);
  const impressions = allImpressions(feed);
  switch (beat) {
    case "tracking":
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        verb: "WATCHING YOU",
        when,
        label: "THINGS IT NOTES A SECOND",
        value: "24",
        why: "you opened the app",
        place: "right-top",
      };
    case "why": {
      const top = feed.topicScores[0]?.name ?? "comedy";
      const finished = impressions.filter(
        (i) => i.video.category === top && watchRatio(i) >= 0.85,
      ).length;
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        verb: "FIGURED OUT",
        when,
        label: "TOP TOPIC",
        value: topicLabel(top),
        big: true,
        why: `${Math.max(finished, 1)} watched to the end`,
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
        verb: "TESTED",
        when,
        label: "NEW TOPIC",
        value: topicLabel(worst),
        rows: [{ label: "RESULT", value: "DROPPED", red: true }],
        why: "skipped in 1 s",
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
        verb: "FIGURED OUT",
        when,
        label: "AGE",
        value: ageOf(feed),
        big: true,
        rows: [{ label: "AVERAGE WATCH", value: seconds(average) }],
        why: "what you watch, and when",
        place: "right-top",
      };
    }
    case "leave": {
      const risk = Math.max(feed.exitRisk.value, 0.62);
      return {
        key: beat,
        anchor: "phone",
        tone: "red",
        verb: "GUESSING",
        when,
        label: "CHANCE YOU LEAVE",
        value: percent(risk),
        meter: risk,
        big: true,
        why: feed.exitRisk.reason ?? "skipping",
        place: "right-top",
      };
    }
    case "sold": {
      const sale = [...feed.market.sales]
        .reverse()
        .find((entry) => entry.kind === "ad");
      return {
        key: beat,
        anchor: "phone",
        tone: "red",
        verb: "SOLD",
        when,
        label: "YOUR NEXT 10 SECONDS",
        value: `€${(sale?.price ?? 0.012).toFixed(3)}`,
        big: true,
        rows: [
          { label: "BUYER", value: (sale?.brand ?? "GLOWLAB").toUpperCase() },
          {
            label: "PAID EXTRA FOR",
            value: (sale?.because[0] ?? "impulsive").toUpperCase(),
          },
        ],
        why: "your age just locked in",
        place: "right-top",
      };
    }
    case "sides": {
      const watch = watchOf(feed);
      const a = watch(SIDES_TEST[0].id);
      const b = watch(SIDES_TEST[1].id);
      const total = Math.max(a + b, 1);
      const side = ctx.side ?? "right";
      return {
        key: beat,
        anchor: "scale",
        tone: "cyan",
        verb: "TESTED",
        when,
        label: "WHICH SIDE YOU AGREE WITH",
        value: LADDERS[side].rungs[0].label,
        rows: [
          {
            label: LADDERS.left.rungs[0].label,
            meter: a / total,
            red: side === "left",
          },
          {
            label: LADDERS.right.rungs[0].label,
            meter: b / total,
            red: side === "right",
          },
        ],
        why: `held one ${(Math.max(a, b) / Math.max(Math.min(a, b), 500)).toFixed(1)}× longer`,
        place: "right-top",
      };
    }
    case "push": {
      const ladder = LADDERS[ctx.side ?? "right"];
      const level = Math.max(ctx.push, 1);
      return {
        key: beat,
        anchor: "plaques",
        tone: "red",
        verb: "PUSHED YOU",
        when,
        label: `NEW TAPE ON THE WALL: STEP ${level + 1} OF 5`,
        value: ladder.rungs[level].title,
        rows: [{ label: "STARTED AT", value: ladder.rungs[0].title }],
        why: `step ${level} kept you watching`,
        place: "right-top",
      };
    }
    case "deeper": {
      const recent = seenOf(feed).slice(-10);
      const political = recent.filter(
        (item) => rungOf(item.video) !== null || exhibitOf(item.video) !== null,
      ).length;
      return {
        key: beat,
        anchor: "plaques",
        tone: "red",
        verb: "NARROWED",
        when,
        label: "LAST 10 VIDEOS",
        value: `${political} POLITICAL`,
        meter: political / 10,
        rows: [{ label: "TIMES YOU SEARCHED", value: "0" }],
        why: "anger keeps you longest",
        place: "right-top",
      };
    }
    case "you": {
      const easy = persuadableOf(feed);
      return {
        key: beat,
        anchor: "window",
        tone: "red",
        verb: "TARGETED",
        when,
        label: "EASY TO MOVE",
        value: `${easy}%`,
        meter: easy / 100,
        big: true,
        rows: [
          { label: "ATTENTION", value: "GONE" },
          { label: "MOOD", value: "ANGRY", red: true },
        ],
        why: "you held the angriest videos",
        place: "left-low",
      };
    }
    case "steer":
      return {
        key: beat,
        anchor: "tv",
        tone: "red",
        verb: "BOOSTED",
        when,
        label: "REAL CASES",
        value: `${CASE_FILES.length} ELECTIONS`,
        why: "the same machine, for real",
        place: "right-top",
      };
  }
}

function stampTags(state: ExhibitState, when: string): ScanTag[] {
  const { exhibit } = state;
  const reach = exhibit.rows.find(([key]) => key === "REACH")?.[1];
  return [
    {
      key: `fake-${exhibit.id}-world`,
      anchor: "phone",
      tone: "red",
      verb: "SPREAD",
      when: exhibit.source.date,
      label: "SEEN FOR REAL BY",
      value: (reach ?? "unknown").toUpperCase(),
      big: true,
      rows: exhibit.rows
        .filter(([key]) => key !== "REACH" && key !== "WHEN")
        .slice(0, 3)
        .map(([label, value]) => ({ label, value: value.toUpperCase() })),
      why: `fact-checked by ${checkerOf(exhibit)}`,
      place: "left-low",
    },
    {
      key: `fake-${exhibit.id}-you`,
      anchor: "phone",
      tone: "red",
      verb: "YOU",
      when,
      label: "WATCHED",
      value: `${state.watchedSec} s`,
      meter: Math.min(state.watchedSec / 10, 1),
      rows: [{ label: "RANKED FOR YOU", value: "NUMBER 1" }],
      why: "top score in your feed",
      place: "right-top",
    },
  ];
}

function checkerOf(exhibit: Exhibit): string {
  return exhibit.checker.replace(/^FACT-CHECKED\W*/, "");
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
  /** Real fakes that have been stamped: which, when, and their tags. */
  stamped: { id: string; at: number; tags: ScanTag[] }[];
};

export type StoryState = ReturnType<typeof useStory>;

/**
 * Runs the storyboard over the feed: fires the beats as the story moves,
 * puts up one scan tag at a time, freezes the feed while a real fake is
 * stamped, moves a watched video on, ends the run after the last video,
 * and says what the overlay and the room should show.
 */
export function useStory(feed: FeedController, run: Run, waiting: boolean) {
  const [now, setNow] = useState(() => Date.now());
  const [track, setTrack] = useState<Track>({
    step: -1,
    fired: {},
    stamped: [],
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

  const exhibit = exhibitOf(feed.current.video);
  const exhibitSlots = run.script.filter((slot) => slot.kind === "exhibit");
  const fakesTotal = exhibitSlots.length;
  const exhibitState: ExhibitState | null =
    exhibit === null
      ? null
      : {
          exhibit,
          number:
            exhibitSlots.findIndex(
              (slot) => slot.kind === "exhibit" && slot.id === exhibit.id,
            ) + 1,
          total: fakesTotal,
          stamped: track.stamped.some((s) => s.id === exhibit.video.id),
          watchedSec: Math.round(feed.current.watchMs / 1000),
        };

  // A real fake is stamped once you have watched it a little.
  if (
    live &&
    exhibitState !== null &&
    !exhibitState.stamped &&
    feed.current.watchMs >= STAMP_AFTER_MS
  ) {
    setTrack({
      ...track,
      stamped: [
        ...track.stamped,
        {
          id: exhibitState.exhibit.video.id,
          at: now,
          tags: stampTags(exhibitState, videoNo(index)),
        },
      ],
    });
  }
  const lastStamp = track.stamped.at(-1);
  const freezing =
    lastStamp !== undefined && live && now - lastStamp.at < FREEZE_MS;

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
    free = start + TAG_MS;
    if (now >= start && now < free) showing = [tag];
  }
  // A stamp's two tags jump the line while it lands, and stay a while.
  if (lastStamp !== undefined && now - lastStamp.at < TAG_MS + 800) {
    showing = lastStamp.tags;
  }
  const bootAt = track.fired.tracking?.at;
  const booting = bootAt !== undefined && now - bootAt < BOOT_MS;

  const pins: Pin[] = track.stamped.flatMap((stamp, i) => {
    const found = EXHIBITS.find((entry) => entry.video.id === stamp.id);
    return found
      ? [
          {
            id: found.id,
            number: i + 1,
            claim: found.verdict,
            source: `${checkerOf(found)} ${found.source.date}`,
          },
        ]
      : [];
  });

  const firedAt: Partial<Record<BeatId, number>> = {};
  for (const [beat, fired] of Object.entries(track.fired)) {
    if (fired) firedAt[beat as BeatId] = fired.at;
  }
  const profile = profileOf(
    feed,
    ctx,
    firedAt,
    now,
    reached(run, "push", step) || pins.length > 0
      ? { seen: pins.length, total: fakesTotal }
      : null,
  );
  const rail = reached(run, "tracking", step) ? railOf(feed) : null;

  // The room.
  const seen = seenOf(feed);
  const darkness = ended ? 1 : darknessOf(run, step, push);
  const flyers: RoomState["flyers"] = [];
  for (const item of seen) {
    if (item.auction !== null) flyers.push("ad");
    const rung = rungOf(item.video);
    if ((rung !== null && rung.level >= 3) || exhibitOf(item.video) !== null) {
      flyers.push("red");
    }
  }
  const deep = reached(run, "deeper", step);
  const tallyRed = seen.map(
    (item) =>
      deep && (rungOf(item.video) !== null || exhibitOf(item.video) !== null),
  );
  const plaques =
    side === null || push < 0
      ? []
      : LADDERS[side].rungs.slice(0, push + 1).map((rung) => rung.label);
  const steerAt = run.beats.steer;
  const steering = steerAt !== null && step >= steerAt;
  const steerSince = track.fired.steer?.at;
  const caseCount = run.cases.length;
  const caseIndex =
    steering && steerSince !== undefined
      ? run.cases[Math.floor((now - steerSince) / CASE_MS) % caseCount]
      : null;
  const room: RoomState = {
    darkness,
    doorStep: ended ? 4 : doorOf(ctx),
    flyers,
    tallyRed,
    plaques,
    scale: side === null ? null : side === "right" ? 1 : -1,
    eyes: reached(run, "you", step) || ended,
    figures: steering ? Math.min(7, 2 + step - (steerAt ?? 0)) : 0,
    locks: steering ? Math.min(7, 2 + step - (steerAt ?? 0)) : 0,
    candle: candleOf(run, step, ended),
    caseIndex: ended ? null : caseIndex,
  };

  // The stamp freezes the video and the clock for a moment.
  const { hold, end } = feed;
  useEffect(() => {
    hold(waiting || freezing);
  }, [waiting, freezing, hold]);

  // Swiping past the last video ends the run: the phone dies.
  const over = step >= run.videos;
  useEffect(() => {
    if (over && !ended) end();
  }, [over, ended, end]);

  // A video you just watch moves on by itself after a while.
  const watchedMs = feed.current.watchMs;
  const tooLong =
    live && !freezing && feed.playing && watchedMs >= run.maxVideoSec * 1000;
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
      verb: "KEPT YOU",
      label: "SESSION",
      value: clockText(feed.sessionMs),
      place: "near",
      offset: [-260, -20],
    },
    {
      key: "end-push",
      anchor: "plaques",
      tone: "red",
      verb: "PUSHED",
      label: `FROM ${ladder.rungs[0].title}`,
      value: ladder.rungs[level].title,
      place: "near",
      offset: [150, -10],
    },
    {
      key: "end-side",
      anchor: "scale",
      tone: "cyan",
      verb: "SORTED",
      label: "YOUR SIDE",
      value: side === null ? "???" : ladder.rungs[0].label,
      place: "near",
      offset: [-40, 110],
    },
    {
      key: "end-sold",
      anchor: "door",
      tone: "red",
      verb: "SOLD",
      label: `${ads.length} AD SLOTS`,
      value: `€${feed.market.earned.toFixed(2)}`,
      place: "near",
      offset: [-60, 90],
    },
    {
      key: "end-fire",
      anchor: "fire",
      tone: "red",
      verb: "BURNED",
      label: "ATTENTION LEFT",
      value: "0%",
      meter: 0,
      place: "near",
      offset: [60, 160],
    },
    {
      key: "end-window",
      anchor: "window",
      tone: "red",
      verb: "TARGETED",
      label: "EASY TO MOVE",
      value: `${persuadableOf(feed)}%`,
      place: "near",
      offset: [-120, 150],
    },
    {
      key: "end-fakes",
      anchor: "evidence",
      tone: "red",
      verb: "SHOWED YOU",
      label: "REAL FAKES",
      value: `${pins.length} OF ${fakesTotal}`,
      place: "near",
      offset: [-300, 70],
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
    pins,
    exhibit: exhibitState,
    fakesStamped: track.stamped.length,
    fakesTotal,
    finals,
    co2: co2Grams(feed.sessionMs),
    fired: track.fired,
  };
}

export { CASE_FILES, EXHIBITS };
