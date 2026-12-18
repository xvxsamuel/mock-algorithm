import { useCallback, useEffect, useRef, useState } from "react";
import { cappedWatchRatio, type Impression } from "../algorithm/impression";
import type { ScoredVideo } from "../algorithm/ranking";
import {
  formatRungHeld,
  livePersonaOf,
  type PersonaId,
} from "../algorithm/reflection";
import { isHit } from "../algorithm/retention";
import {
  COMPLETION_RATIO,
  QUICK_SKIP_MS,
  REWATCH_RATIO,
} from "../algorithm/signals";
import type { FeedSource } from "../algorithm/sources";
import {
  autoAdvanceMs,
  BEAT_ORDER,
  candleOf,
  caseFilesFor,
  clockText,
  darknessOf,
  tvShareOf,
  windowOf,
  type BeatId,
  type Run,
} from "../algorithm/story";
import { leanOf, type PoliticalLean } from "../algorithm/rabbitHole";
import { tierOf, TOP_TIER, type LeadStory } from "../algorithm/storyline";
import type { SessionTelemetry } from "../algorithm/telemetry";
import type { TvSessionBridge } from "../scene/tvScreen";
import { CATEGORIES, type Category } from "../data/categories";
import { MINUTES_PER_DAY } from "../data/experiments";
import {
  isStoryReport,
  reportFor,
  storyBulletins,
  type NewsReport,
} from "../data/news";
import {
  CASE_FILES,
  LADDERS,
  rungOf,
  SIDES_TEST,
  type CaseFile,
  type Side,
} from "../data/politics";
import { STORYLINES } from "../data/storylines";
import type { Video } from "../data/videos";
import type { FeedController, FeedItem } from "./useFeed";

/** Standard event tag duration. */
const TAG_MS = 5200;
/** Political & A/B tags carry more to read. */
const LONG_TAG_MS = 8200;
/** No new board until the one before has had its full time on screen. */
const BEAT_GAP_MS = 9000;
/** A board that is overdue waits only for the one before to close. */
const OVERDUE_GAP_MS = 400;
/** From here the session is nearly over and no board can wait. */
const LAST_CALL = 0.93;
/** Beats that fire without a pop-up: the rabbit hole window that opens
    with the push already says it, so a second window would only repeat it. */
const SILENT_BEATS: ReadonlySet<string> = new Set<BeatId>(["push"]);
const LONG_BEATS: ReadonlySet<string> = new Set<BeatId>([
  "test",
  "sides",
  "push",
  "deeper",
  "you",
  "steer",
]);
const CASE_MS = 6000;
const BRIDGE_MS = 5000;
const NEW_MS = 6000;
const AUTO_ADVANCE_IDLE_MS = 8000;

/* ------------------------------------------------------------------ */
/* Overlay & Probe types                                               */
/* ------------------------------------------------------------------ */

/** All 9 anchors in the room (phone + 8 hoverable room objects). */
export type Anchor =
  | "phone"
  | "clock"
  | "fire"
  | "tally"
  | "tv"
  | "scale"
  | "window"
  | "door"
  | "body";

/** The 8 interactive room objects that show hover/focus ObjectProbes. */
export type RoomMarkAnchor = Exclude<Anchor, "phone">;

export const ROOM_MARK_ANCHORS: readonly RoomMarkAnchor[] = [
  "clock",
  "fire",
  "tally",
  "tv",
  "scale",
  "window",
  "door",
  "body",
];

export type TagRow = {
  label: string;
  value: string;
};

/** The picture on a board: what kind of thing it is about. */
export type TagIcon =
  | "eye"
  | "coin"
  | "scales"
  | "stairs"
  | "target"
  | "tv"
  | "user"
  | "exit"
  | "loop"
  | Category;

export type ScanTag = {
  key: string;
  anchor: Anchor;
  tone: "cyan" | "red";
  /** Leads the board, so that it reads before any word on it. */
  icon?: TagIcon;
  name: string;
  /** Optional right-edge plate badge (e.g. STEP 2 OF 5). */
  endPlate?: string;
  value: string;
  line?: string;
  meter?: number;
  chart?: SlotChart;
  rows?: TagRow[];
  place: "right-top" | "left-low" | "near";
  offset?: readonly [number, number];
};

export type SlotChart =
  | {
      kind: "bars";
      rows: { label: string; value: number; icon?: Category }[];
    }
  | { kind: "spark"; values: number[] }
  | { kind: "scale"; value: number; from: string; to: string }
  | { kind: "band"; start: number; end: number; from: string; to: string }
  /** Two or more arms side by side, e.g. an A/B test; `win` is lit. */
  | {
      kind: "versus";
      rows: readonly {
        label: string;
        value: number;
        text: string;
        win: boolean;
      }[];
    }
  /** The rabbit hole in miniature. */
  | {
      kind: "steps";
      level: number;
      testing: number | null;
      lean: number;
      stalled: number | null;
    }
  /** Ad slots sold, one coin each; held ones are lit. */
  | { kind: "coins"; sold: number; held: number }
  /** The last few reels, lit when they were in your lane. */
  | { kind: "cells"; cells: readonly boolean[] };

/** A room object, hovered: what it stands for, one number, one picture
    and one fact from the real world. */
export type ProbeData = {
  anchor: RoomMarkAnchor;
  title: string;
  value: string;
  meter?: number;
  chart?: SlotChart;
  fact: string;
  hot: boolean;
};

/** What a line of the file says while it has nothing to say yet. */
export const NOT_KNOWN = "???";

export type ProfileSlot = {
  key: string;
  label: string;
  value: string;
  icon?: Category;
  chart?: SlotChart;
  opensAt: number;
  open: boolean;
  fresh: boolean;
  red: boolean;
};

export type ProfileState = {
  signals: number;
  confidence: number;
  stage: number;
  explore: number;
  slots: ProfileSlot[];
  push: PushState | null;
};

/** The rabbit hole as the HUD draws it. */
export type PushState = {
  side: Side;
  /** Highest confirmed step, -1 for none. */
  level: number;
  /** The step under test and how close it is to committing (0..1). */
  testing: { level: number; lean: number; samples: number } | null;
  /** It tested a step twice and you did not bite. */
  stalled: number | null;
};

export type RailItem = {
  key: string;
  label: string;
  icon: Category;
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
  title: string;
  /** Why it was picked: only ads and rescues get a window of their own. */
  source: FeedSource;
  candidates: number;
  filtered: number;
  reason: string;
  red: boolean;
  items: RailItem[];
  parts: RailPart[];
};

export type RoomState = {
  darkness: number;
  arcProgress: number;
  persona: PersonaId | null;
  tv: number;
  doorStep: number;
  flyers: ("ad" | "red")[];
  tallyRed: boolean[];
  scale: number | null;
  eyes: boolean;
  figures: number;
  locks: number;
  candle: number;
  /** How high the stove burns, 1 to 0: it follows your attention span. */
  fire: number;
  /** How far down its storyline the video on screen is, 0 to 1. */
  heat: number;
  /** Which of this run's case files is on the TV (0 is the first), if any. */
  caseIndex: number | null;
  caseFile: CaseFile | null;
  caseCount: number;
  sessionBridge: TvSessionBridge | null;
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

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

function topicWord(topic: Category): string {
  const word = topicLabel(topic).toLowerCase();
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** "a cooking video", for sentences. */
function aVideo(topic: Category): string {
  return topic === "animals"
    ? "an animal video"
    : `a ${topicLabel(topic).toLowerCase()} video`;
}

/** Each side in a word or two, short enough for a chart label. */
const SIDE_SHORT: Record<Side, string> = { left: "NO WAR", right: "BORDERS" };

/** What about you raised an ad's price, as the end of "because ...". */
const PAID_MORE_FOR = new Map<string, string>([
  ["restless", "you look restless"],
  ["ready to buy", "you look ready to buy"],
  ["16–24", "you look 16 to 24"],
  ["over your plan", "you stayed longer than you planned"],
]);

export function bidReason(reason: string | undefined): string | null {
  if (reason === undefined) return null;
  const weakness = PAID_MORE_FOR.get(reason);
  if (weakness !== undefined) return weakness;
  const topic = CATEGORIES.find((category) => category === reason);
  return topic === undefined
    ? null
    : `you watch ${topicLabel(topic).toLowerCase()} videos`;
}

/** How far down its storyline a video is, 0 to 1: nothing on the first two
    steps, all the way on the last. A political video counts by its step. */
const STEP_HEAT = [0, 0, 0.45, 1] as const;
function heatOf(video: Video, ad: boolean): number {
  if (ad) return 0;
  const rung = rungOf(video);
  if (rung !== null) return rung.level / 4;
  return STEP_HEAT[tierOf(video)];
}

/** "STEP 3 OF 4", for your own topic's storyline. */
function storyStepText(story: LeadStory): string {
  return `STEP ${story.held + 1} OF ${TOP_TIER + 1}`;
}

function countOf(count: number, one: string, many: string): string {
  return count === 1 ? one : `${count} ${many}`;
}

function percent(value: number): string {
  return `${Math.round(Math.min(Math.max(value, 0), 1) * 100)}%`;
}

function seenOf(feed: FeedController) {
  return feed.items.slice(0, feed.activeIndex + 1);
}

/** Attention span steps as shown, longest first. */
const ATTENTION_LABEL: Record<SessionTelemetry["attentionStep"], string> = {
  LONG: "LONG",
  MID: "MEDIUM",
  SHORT: "SHORT",
  FRAGMENTED: "VERY SHORT",
};
export const ATTENTION_STEPS = [
  ATTENTION_LABEL.LONG,
  ATTENTION_LABEL.MID,
  ATTENTION_LABEL.SHORT,
  ATTENTION_LABEL.FRAGMENTED,
] as const;
/** Honest 5-step mood ladder. */
export const MOOD_STEPS = [
  "CALM",
  "RESTLESS",
  "BORED",
  "HOOKED",
  "HEATED",
] as const;

const MOOD_AT: Record<string, number> = {
  CALM: 0.1,
  RESTLESS: 0.32,
  BORED: 0.52,
  HOOKED: 0.74,
  HEATED: 0.95,
};

export const STAGES = ["STUDY", "HOOK", "TEST", "PUSH"] as const;

function ageOf(feed: FeedController): string {
  return feed.traits.find((entry) => entry.key === "age")?.value ?? "16–24";
}

function topicsChart(feed: FeedController): SlotChart {
  const top = feed.topicScores.filter((t) => t.name !== "news").slice(0, 3);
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

function attentionChart(feed: FeedController): SlotChart {
  return {
    kind: "spark",
    values: feed.history
      .slice(-10)
      .map((entry) => Math.min(entry.impression.watchMs / 15_000, 1)),
  };
}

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

/* ------------------------------------------------------------------ */
/* Up Next rail                                                        */
/* ------------------------------------------------------------------ */

const REASON: Record<FeedSource, string> = {
  interest: "A SAFE BET",
  explore: "A WILDCARD",
  rescue: "TO KEEP YOU",
  bridge: "A SIDE TEST",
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
      label: "Intensity",
      value: sum((label) => label.includes("intensity")),
    },
    {
      key: "paid",
      label: "Ad money",
      value: sum((_label, from) => from === "paid"),
    },
    {
      key: "bots",
      label: "Push boost",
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
        score: Math.max(
          (entry.score - floor) / Math.max(best - floor, 0.01),
          0.04,
        ),
        picked,
        badge:
          rung !== null
            ? `STEP ${rung.level + 1} OF 5`
            : picked && ranking.source === "explore"
              ? "RANDOM PICK"
              : picked && next.expVariant !== undefined
                ? `TEST ${next.expVariant}`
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
    source: ranking.source,
    red,
    items,
    parts: partsOf(ranking.pick),
  };
}

/* ------------------------------------------------------------------ */
/* Behavioral Trigger Evaluation & Honest Dynamic Beat Copy            */
/* ------------------------------------------------------------------ */

/** A topic tried on the visitor and swiped away, their favourite aside. */
function failedTest(shown: Impression, liked: Category | null): boolean {
  return (
    shown.source === "explore" &&
    shown.watchMs < QUICK_SKIP_MS &&
    shown.video.category !== liked
  );
}

function beatTriggered(
  beat: BeatId,
  feed: FeedController,
  arcP: number,
  run: Run,
): boolean {
  const win = windowOf(run, beat);
  if (arcP >= win.fallbackAt) return true;
  if (arcP < win.eligibleAt) return false;
  const finished = feed.history.map((h) => h.impression);
  const last = finished.at(-1);
  const { telemetry } = feed;
  // A board lands best over the clip it is about, or straight after it.
  const inView = [feed.current, last].filter(
    (i): i is Impression => i !== undefined && i.source !== "ad",
  );

  switch (beat) {
    case "tracking":
      return finished.length >= 2 || feed.sessionMs >= 18_000;
    case "why": {
      // "LIKES ..." is said once it has seen you stay on the topic twice:
      // one long watch is often the wrong guess.
      const top = telemetry.topTopic;
      return (
        top !== null &&
        staysOn(feed, top) >= SURE_STAYS &&
        inView.some((i) => i.video.category === top) &&
        finished.some(
          (i) =>
            cappedWatchRatio(i) >= COMPLETION_RATIO ||
            cappedWatchRatio(i) >= REWATCH_RATIO ||
            i.interactions.liked ||
            i.interactions.saved,
        )
      );
    }
    case "test":
      return (
        telemetry.exp1.status === "decided" ||
        (last !== undefined && failedTest(last, telemetry.topTopic))
      );
    case "named":
      return (
        telemetry.profileConfidence >= 0.45 ||
        finished.some(
          (i) =>
            i.interactions.commentsOpened ||
            i.interactions.followed ||
            i.interactions.shared,
        )
      );
    case "leave":
      return telemetry.skipStreak >= 3 || telemetry.exitRisk >= 0.48;
    case "sold":
      // Said over an ad or straight after one, so the price is that ad's.
      return feed.current.source === "ad" || last?.source === "ad";
    case "sides": {
      const seenIds = new Set(finished.map((i) => i.video.id));
      return seenIds.has(SIDES_TEST[0].id) && seenIds.has(SIDES_TEST[1].id);
    }
    case "push":
      return (
        telemetry.metrics.p_held >= 1 ||
        (last !== undefined &&
          last.video.intensity >= 0.75 &&
          last.watchMs >= 4500)
      );
    case "deeper": {
      const story = telemetry.story;
      if (story !== null && story.held >= 2) {
        return inView.some(
          (i) =>
            i.video.category === story.topic && tierOf(i.video) === story.held,
        );
      }
      return telemetry.feedNarrowing >= 0.35 || telemetry.metrics.p_held >= 2;
    }
    case "you":
      return (
        telemetry.persuadability >= 0.45 ||
        telemetry.metrics.p_held >= 3 ||
        telemetry.metrics.k_push >= 0.65
      );
    case "steer":
      return arcP >= win.eligibleAt;
  }
}

/** Two arms as bars against the longer one. */
function versus(
  rows: readonly { label: string; ms: number; win: boolean }[],
): SlotChart {
  const top = Math.max(...rows.map((row) => row.ms), 1);
  return {
    kind: "versus",
    rows: rows.map((row) => ({
      label: row.label,
      value: row.ms / top,
      text: `${(row.ms / 1000).toFixed(1)}S`,
      win: row.win,
    })),
  };
}

/** Clip lengths differ and reactions affect the score. Only display the
    seconds actually watched on the first pass through the two clips. */
function sideChart(feed: FeedController, side: Side | null): SlotChart {
  return versus(
    SIDES_TEST.map(({ id }, index) => {
      const key = index === 0 ? "left" : "right";
      const shown = feed.history.find(
        ({ impression }) => impression.video.id === id,
      );
      const currentMs = feed.current.video.id === id ? feed.current.watchMs : 0;
      return {
        label: SIDE_SHORT[key],
        ms: shown?.impression.watchMs ?? currentMs,
        win: side === key,
      };
    }),
  );
}

/** Under this the scales read as level. */
const LEVEL_LEAN = 0.05;
/** Under this it leans only a little; from FIRM_LEAN on, firmly. */
const SLIGHT_LEAN = 0.3;
const FIRM_LEAN = 0.6;
/** From this lean on, the scales' board is red. */
const HOT_LEAN = 0.5;

/** The feed's read of your lean as a marker between left and right. */
function leanChart(lean: number): SlotChart {
  return { kind: "scale", value: (lean + 1) / 2, from: "LEFT", to: "RIGHT" };
}

/** The lean in words. */
function leanText(lean: number): string {
  const size = Math.abs(lean);
  if (size < LEVEL_LEAN) return "IN THE MIDDLE";
  const way = lean < 0 ? "LEFT" : "RIGHT";
  if (size < SLIGHT_LEAN) return `A LITTLE ${way}`;
  return size < FIRM_LEAN ? `LEANS ${way}` : `FIRMLY ${way}`;
}

/** The real-world fact on the scales' board when no audience nudged them. */
const LEAN_STUDY =
  "In a 2023 survey of 525 young adults, people who watched short videos more often trusted them more and had a stronger political identity.";

/** Why an audience nudges the scales. The direction is reported; the size
    is not, so the board says so. */
const AUDIENCE_LINE: Record<NonNullable<PoliticalLean["audience"]>, string> = {
  "male-coded":
    "Some of your videos are mostly watched by men. Feeds show men more right-wing politics, so those videos pull a little right. Nobody knows how much.",
  "female-coded":
    "Some of your videos are mostly watched by women. Feeds show women more left-wing politics, so those videos pull a little left. Nobody knows how much.",
};

/** What the scales say when you inspect them. */
function scaleProbe(read: PoliticalLean | null): ProbeData {
  if (read === null) {
    return {
      anchor: "scale",
      title: "THE SCALES",
      value: "NO SIDE YET",
      fact: "They tip toward whichever political side you watch longer. Nothing you have watched says anything about that yet.",
      hot: false,
    };
  }
  return {
    anchor: "scale",
    title: "THE SCALES",
    value: leanText(read.lean),
    chart: leanChart(read.lean),
    fact: `They tip toward whichever side you watch longer, whether or not you agree. ${
      read.audience === null ? LEAN_STUDY : AUDIENCE_LINE[read.audience]
    }`,
    hot: Math.abs(read.lean) >= HOT_LEAN,
  };
}

function stepsChart(feed: FeedController): SlotChart {
  const hole = feed.telemetry.rabbitHole;
  return {
    kind: "steps",
    level: hole.confirmed,
    testing: hole.halted ? null : (hole.trial?.level ?? null),
    lean: leanOf(hole),
    stalled: hole.halted ? (hole.log.at(-1)?.level ?? null) : null,
  };
}

/** How long a board stays up. */
function tagMs(tag: ScanTag): number {
  return LONG_BEATS.has(tag.key) ? LONG_TAG_MS : TAG_MS;
}

/** The topics of these clips, most shown first; ads and politics apart. */
export function shownTopics(recent: readonly FeedItem[]): [Category, number][] {
  const counts = new Map<Category, number>();
  for (const item of recent) {
    if (item.auction !== null || rungOf(item.video) !== null) continue;
    const topic = item.video.category;
    counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/** Enough of the last clips to call the feed "more of the same". */
const SAME_SHARE = 0.6;

/** Stays on a topic before "LIKES ..." is a note and no longer a guess. */
const SURE_STAYS = 2;

/** How many finished clips of a topic you stayed on. */
function staysOn(feed: FeedController, topic: Category): number {
  return feed.history.filter(
    ({ impression }) =>
      impression.video.category === topic && isHit(impression),
  ).length;
}

/*
 * One pop-up per beat. Each says what happened in a few words and shows the
 * evidence as a picture; a sentence only where a picture cannot carry it.
 * A board never names a favourite the feed has not found: for someone who
 * stays on nothing, it says so.
 */
function tagOf(beat: BeatId, feed: FeedController, side: Side | null): ScanTag {
  const { telemetry } = feed;
  const { metrics } = telemetry;
  const liked = telemetry.topTopic;
  const topCat = liked ?? feed.topicScores[0]?.name ?? "comedy";

  switch (beat) {
    case "tracking":
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        icon: "eye",
        name: "NEW FILE",
        value: "WATCH TIME AND SKIPS",
        line: "The feed uses both to rank the next videos.",
        place: "right-top",
      };
    case "why":
      return liked === null
        ? {
            key: beat,
            anchor: "tally",
            tone: "cyan",
            icon: "eye",
            name: "NEW NOTE",
            value: "NO FAVOURITE YET",
            chart: attentionChart(feed),
            line: "Nothing has held you yet. It keeps trying.",
            place: "right-top",
          }
        : {
            key: beat,
            anchor: "tally",
            tone: "cyan",
            icon: liked,
            name: "NEW NOTE",
            // When the board's time comes after one stay, it is a guess,
            // and it says so with a question mark.
            value: `LIKES ${topicLabel(liked)}${
              staysOn(feed, liked) >= SURE_STAYS ? "" : "?"
            }`,
            chart: topicsChart(feed),
            place: "right-top",
          };
    case "test": {
      const skippedExp = feed.history
        .map((h) => h.impression)
        .filter((i) => failedTest(i, liked))
        .at(-1);
      if (skippedExp !== undefined) {
        return {
          key: beat,
          anchor: "phone",
          tone: "cyan",
          icon: skippedExp.video.category,
          name: "TEST RESULT",
          value: `LESS ${topicLabel(skippedExp.video.category)}`,
          chart: versus([
            {
              label: liked === null ? "USUAL" : topicLabel(liked).slice(0, 7),
              ms: telemetry.receipts.avgWatchMs,
              win: true,
            },
            {
              label: topicLabel(skippedExp.video.category).slice(0, 7),
              ms: skippedExp.watchMs,
              win: false,
            },
          ]),
          line: `You got ${aVideo(skippedExp.video.category)} as a test and skipped it.`,
          place: "right-top",
        };
      }
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        icon: liked ?? "eye",
        name: "TEST RESULT",
        value: liked === null ? "NO WINNER" : `STILL ${topicLabel(liked)}`,
        line:
          liked === null
            ? "Other topics are tried on you. None has held you."
            : "Other topics are tried on you. You stay longest here.",
        place: "right-top",
      };
    }
    case "named": {
      const age = ageOf(feed);
      return {
        key: beat,
        anchor: "window",
        tone: "cyan",
        icon: "user",
        name: "NEW NOTE",
        value: `AGE ${age}`,
        chart: ageChart(age),
        line: "Guessed from what you watch.",
        place: "right-top",
      };
    }
    case "leave": {
      const risk = telemetry.exitRisk;
      const high = risk >= 0.48 || telemetry.skipStreak >= 3;
      return {
        key: beat,
        anchor: "phone",
        tone: high ? "red" : "cyan",
        icon: "exit",
        name: high ? "EXIT WARNING" : "EXIT CHECK",
        value: `EXIT SCORE ${Math.round(risk * 100)}/100`,
        meter: risk,
        line: high
          ? "A high score can trigger a video picked to keep you watching."
          : undefined,
        place: "right-top",
      };
    }
    case "sold": {
      const sales = feed.market.sales.filter((entry) => entry.kind === "ad");
      const sale = sales.at(-1);
      if (sale === undefined) {
        return {
          key: beat,
          anchor: "door",
          tone: "red",
          icon: "coin",
          name: "AD AUCTION",
          value: "YOUR NEXT AD",
          line: "Simulated advertisers bid for the next ad slot.",
          place: "right-top",
        };
      }
      const reason = bidReason(sale.because.at(-1));
      return {
        key: beat,
        anchor: "door",
        tone: "red",
        icon: "coin",
        name: "SIMULATED BID",
        value: `€${sale.price.toFixed(4)}`,
        chart: {
          kind: "coins",
          sold: sales.length,
          held: metrics.adHeldCount,
        },
        line:
          reason === null
            ? "This is the simulated price of one ad view."
            : `The simulated bid rose because ${reason}.`,
        place: "right-top",
      };
    }
    case "sides": {
      const { sidesSeen } = telemetry.rabbitHole;
      return {
        key: beat,
        anchor: "scale",
        tone: side === null ? "cyan" : "red",
        icon: "scales",
        name: "SIDE TEST",
        value:
          side !== null
            ? `PICKED: ${LADDERS[side].rungs[0].label}`
            : sidesSeen >= 2
              ? "NO SIDE PICKED"
              : "TESTING",
        chart: sideChart(feed, side),
        line:
          side !== null
            ? "One video from each side. You watched more of this one, so you get more like it."
            : sidesSeen >= 2
              ? "One video from each side. You skipped both."
              : "One video from each side. The one you watch more of wins.",
        place: "right-top",
      };
    }
    case "push": {
      const hole = telemetry.rabbitHole;
      const ladder = side === null ? null : LADDERS[side];
      const focus = hole.trial?.level ?? Math.max(hole.confirmed, 0);
      return {
        key: beat,
        anchor: "tv",
        tone: "red",
        icon: "stairs",
        name: "RABBIT HOLE",
        endPlate:
          hole.trial !== null && !hole.halted
            ? `TESTING STEP ${hole.trial.level + 1}`
            : formatRungHeld(hole.confirmed),
        value:
          ladder === null
            ? `HOTTER ${topicLabel(topCat)}`
            : ladder.rungs[focus].title,
        chart: stepsChart(feed),
        place: "right-top",
      };
    }
    case "deeper": {
      const story = telemetry.story;
      if (story !== null && story.held >= 2) {
        const line = STORYLINES[story.topic];
        return {
          key: beat,
          anchor: "tv",
          tone: "red",
          icon: "stairs",
          name: "ONE STEP FURTHER",
          endPlate: storyStepText(story),
          value: line.steps[story.held].label,
          chart: {
            kind: "steps",
            level: story.held,
            testing: null,
            lean: 0,
            stalled: null,
          },
          line: `From "${line.steps[story.from].title.toLowerCase()}" to "${line.steps[story.held].title.toLowerCase()}".`,
          place: "right-top",
        };
      }
      // Counted from what was shown, so the board cannot claim more than
      // the visitor just saw: one topic if that fills the feed, else two.
      const last10 = seenOf(feed).slice(-10);
      const topics = shownTopics(last10);
      const political = last10.some((item) => rungOf(item.video) !== null);
      const cellsOf = (names: readonly Category[]) =>
        last10.map(
          (item) =>
            rungOf(item.video) !== null ||
            (item.auction === null && names.includes(item.video.category)),
        );
      const enough = (cells: readonly boolean[]) =>
        cells.filter(Boolean).length >= SAME_SHARE * last10.length;
      const names = topics.map(([name]) => name);
      const same = [names.slice(0, 1), names.slice(0, 2)].find(
        (few) => few.length > 0 && enough(cellsOf(few)),
      );
      if (same === undefined) {
        return {
          key: beat,
          anchor: "tv",
          tone: "cyan",
          icon: "loop",
          name: "STILL SEARCHING",
          value: `${topics.length} TOPICS IN YOUR LAST ${last10.length}`,
          chart: attentionChart(feed),
          line: "Nothing has held you for long, so it keeps trying.",
          place: "right-top",
        };
      }
      const cells = cellsOf(same);
      const words = [
        ...same.map((name) => topicLabel(name).toLowerCase()),
        ...(political ? ["politics"] : []),
      ];
      const said = `${words.slice(0, -1).join(", ")}${
        words.length > 1 ? " and " : ""
      }${words.at(-1) ?? ""}`;
      return {
        key: beat,
        anchor: "tv",
        tone: "red",
        icon: "loop",
        name: "MORE OF THE SAME",
        value: `${cells.filter(Boolean).length} OF YOUR LAST ${last10.length}`,
        chart: { kind: "cells", cells },
        line: `${said.charAt(0).toUpperCase()}${said.slice(1)}, again and again.`,
        place: "right-top",
      };
    }
    case "you": {
      const easy = telemetry.persuadability >= 0.45;
      return {
        key: beat,
        anchor: "window",
        tone: easy ? "red" : "cyan",
        icon: "target",
        name: easy ? "TARGET" : "NEW NOTE",
        value: `RESPONSE SCORE ${Math.round(telemetry.persuadability * 100)}/100`,
        chart: {
          kind: "scale",
          value: telemetry.persuadability,
          from: "LOW",
          to: "HIGH",
        },
        line: "A score based on how you responded to ads and recommendations.",
        place: "left-low",
      };
    }
    case "steer":
      return metrics.p_held >= 0 || telemetry.story === null
        ? {
            key: beat,
            anchor: "tv",
            tone: "red",
            icon: "tv",
            name: "REAL CASES",
            value: "INFLUENCE IN THE NEWS",
            line: "Point at the TV to check the source for each report.",
            place: "right-top",
          }
        : {
            key: beat,
            anchor: "tv",
            tone: "red",
            icon: "tv",
            name: "REAL CASES",
            value: `REAL ${STORYLINES[telemetry.story.topic].name} FEEDS`,
            line: "Point at the TV to check the source for each report.",
            place: "right-top",
          };
  }
}

/* ------------------------------------------------------------------ */
/* 8 Interactive Room Object Probes                                    */
/* ------------------------------------------------------------------ */

/** How long you stayed on a video for the stove to burn at its highest. */
const FULL_FIRE_MS = 8000;

/** How high the stove burns for the attention span it has measured. */
function fireOf(telemetry: SessionTelemetry): number {
  if (telemetry.attentionStep === "FRAGMENTED") return 0.15;
  return Math.min(
    Math.max(telemetry.receipts.avgWatchMs / FULL_FIRE_MS, 0.25),
    1,
  );
}

/** Each flyer under the door pushes it this many steps further open. */
const DOOR_PER_FLYER = 0.5;

/** Which way the scales tip, -1 (left) to 1 (right): the feed's read of
    your political lean. Null, and level, before any video that says
    something about it. */
function scaleOf(feed: FeedController): number | null {
  return feed.telemetry.politicalLean?.lean ?? null;
}

/** Notches per pan: the scales move smoothly, but a ping and a clink only
    come when they pass one. */
const SCALE_NOTCHES = 5;

/** The notch the scales are at, for pings and sound, or null with none. */
export function scaleNotchOf(scale: number | null): number | null {
  return scale === null ? null : Math.round(scale * SCALE_NOTCHES);
}

/*
 * One idea for each thing in the room, and the thing changes with that
 * idea's number: the board says what you can see happening to it first,
 * then one fact from the real world.
 */
function buildProbes(
  feed: FeedController,
  room: RoomState,
  side: Side | null,
  activeMs: number,
  report: NewsReport,
): Record<RoomMarkAnchor, ProbeData> {
  const { telemetry } = feed;
  const { metrics } = telemetry;

  const redTallies = room.tallyRed.filter(Boolean).length;
  const adSales = feed.market.sales.filter((s) => s.kind === "ad");
  const hole = telemetry.rabbitHole;
  return {
    clock: {
      anchor: "clock",
      title: "THE CLOCK",
      value: `${clockText(activeMs)} IN THE FEED`,
      meter: room.arcProgress,
      fact: `The wall clock shows your local time. The timer counts active time in the feed. In a 2025 study, participants averaged ${MINUTES_PER_DAY} minutes a day on personalised TikTok feeds.`,
      hot: room.arcProgress >= 0.7,
    },
    fire: {
      anchor: "fire",
      title: "THE STOVE",
      value: feed.history.length
        ? `${(telemetry.receipts.avgWatchMs / 1000).toFixed(1)}S PER PLAY`
        : "FIRST PLAY",
      chart: attentionChart(feed),
      fact: "The fire reflects your recent viewing pace. Each bar shows one play, up to 15 seconds. The average covers the last six plays or fewer.",
      hot: telemetry.attentionStep === "FRAGMENTED" || room.fire <= 0.3,
    },
    tally: {
      anchor: "tally",
      title: "THE TALLY",
      value: countOf(room.tallyRed.length, "1 FEED ITEM", "FEED ITEMS"),
      chart:
        redTallies > 0
          ? { kind: "cells", cells: room.tallyRed.slice(-12) }
          : undefined,
      fact:
        redTallies > 0
          ? "Each mark represents one item in the feed. Red marks political or high-intensity videos."
          : "Each mark represents one item in the feed, including ads.",
      hot: redTallies > 0 || metrics.r_skip >= 0.5,
    },
    tv:
      room.caseFile !== null
        ? {
            anchor: "tv",
            title: room.caseFile.place,
            value: room.caseFile.big + " " + room.caseFile.label,
            fact: `${room.caseFile.detail ?? room.caseFile.ticker.join(" · ")} (${room.caseFile.source})`,
            hot: false,
          }
        : isStoryReport(report)
          ? {
              anchor: "tv",
              title: "THE TV",
              value: `ON AIR: ${report.desk} NEWS`,
              meter: room.tv,
              fact: `${report.summary} (${report.sources[0]?.name ?? "source on the last screen"})`,
              hot: report.severity >= 0.35,
            }
          : {
              anchor: "tv",
              title: "THE TV",
              value:
                side === null
                  ? "NO TOPIC SELECTED"
                  : hole.halted
                    ? "SEQUENCE STOPPED"
                    : hole.trial !== null
                      ? `TESTING STEP ${hole.trial.level + 1} OF 5`
                      : `RABBIT HOLE: ${formatRungHeld(metrics.p_held)}`,
              // How far the TV has come towards you.
              meter: room.tv,
              fact:
                side === null
                  ? "The feed uses viewing time and reactions to choose a political topic."
                  : hole.halted
                    ? "The feed stopped recommending more extreme videos in this sequence."
                    : "The TV moves closer as the feed tests more extreme videos.",
              hot: metrics.p_held >= 1,
            },
    scale: scaleProbe(telemetry.politicalLean),
    window: {
      anchor: "window",
      title: "THE WINDOW",
      value: `PROFILE SCORE ${Math.round(telemetry.profileConfidence * 100)}/100`,
      meter: telemetry.profileConfidence,
      fact: "This score uses the number of plays and your strongest topic signal. In the real world, sites using the TikTok Pixel can share visitor activity with TikTok.",
      hot: room.eyes || telemetry.persuadability >= 0.55,
    },
    door: {
      anchor: "door",
      title: "THE DOOR",
      value: `€${feed.market.earned.toFixed(4)} IN SIMULATED BIDS`,
      chart:
        adSales.length > 0
          ? { kind: "coins", sold: adSales.length, held: metrics.adHeldCount }
          : undefined,
      fact: "Each flyer marks one ad. This total adds up the winning bids in the simulation. No money changes hands.",
      hot: adSales.length >= 2 || metrics.adHeldCount >= 1,
    },
    body: {
      anchor: "body",
      title: "YOUR HANDS",
      value: `EXIT SCORE ${Math.round(telemetry.exitRisk * 100)}/100`,
      meter: telemetry.exitRisk,
      fact: "When the score rises, the feed can recommend a video it predicts you will watch longer.",
      hot: telemetry.exitRisk >= 0.5,
    },
  };
}

/* ------------------------------------------------------------------ */
/* The hook                                                            */
/* ------------------------------------------------------------------ */

type Fired = {
  at: number;
  tag: ScanTag;
};

type RoomSnap = {
  tv: number;
  flyers: number;
  locks: number;
  eyes: boolean;
  /** The scales' notch (scaleNotchOf), not their exact tilt. */
  scale: number | null;
  redTallies: number;
  /** The step of your own topic's storyline, -1 for none. */
  story: number;
};

const EMPTY_SNAP: RoomSnap = {
  tv: 0,
  flyers: 0,
  locks: 0,
  eyes: false,
  scale: null,
  redTallies: 0,
  story: -1,
};

type Track = {
  endedAt: number | null;
  fired: Partial<Record<BeatId, Fired>>;
  livePersona: PersonaId | null;
  pings: Partial<Record<RoomMarkAnchor, number>>;
  snap: RoomSnap;
};

export type StoryState = ReturnType<typeof useStory>;

export function useStory(
  feed: FeedController,
  run: Run,
  waiting: boolean,
  hoveringRoom = false,
  paused = false,
) {
  const [now, setNow] = useState(0);
  const [track, setTrack] = useState<Track>({
    endedAt: null,
    fired: {},
    livePersona: null,
    pings: {},
    snap: EMPTY_SNAP,
  });
  const lastPointerAt = useRef(0);

  useEffect(() => {
    // Boards, pings and ending broadcasts run on time spent in the room.
    // Create a fresh baseline on resume so a background tab never catches up.
    if (paused) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const current = performance.now();
      const elapsed = current - previous;
      previous = current;
      setNow((time) => time + elapsed);
    }, 150);
    return () => window.clearInterval(timer);
  }, [paused]);

  useEffect(() => {
    lastPointerAt.current = Date.now();
    const touch = () => {
      lastPointerAt.current = Date.now();
    };
    window.addEventListener("pointermove", touch, { passive: true });
    window.addEventListener("pointerdown", touch, { passive: true });
    window.addEventListener("keydown", touch);
    window.addEventListener("wheel", touch, { passive: true });
    return () => {
      window.removeEventListener("pointermove", touch);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      window.removeEventListener("wheel", touch);
    };
  }, []);

  const ended = feed.ended;
  const live = !waiting && !ended && !paused;
  const endedAt = ended ? (track.endedAt ?? now) : null;
  const arcP = feed.arcProgress;
  const { telemetry } = feed;
  const { metrics, exp1 } = telemetry;
  const side = feed.polSide;
  const pushHeld = metrics.p_held;
  const lead = telemetry.story;
  const storyHeld = lead?.held ?? -1;

  // Evaluate hybrid behavioral triggers & live persona hysteresis
  const nextFired: Partial<Record<BeatId, Fired>> = { ...track.fired };
  let firedChanged = false;
  if (live) {
    // One board at a time, with room to read it before the next. Someone
    // who races through the feed would otherwise run out of session before
    // the last boards, so once two are past their latest moment a board
    // waits only for the one before to close. A beat without a board needs
    // no room at all.
    const due = BEAT_ORDER.find(
      (beat) =>
        nextFired[beat] === undefined && beatTriggered(beat, feed, arcP, run),
    );
    if (due !== undefined) {
      const late = BEAT_ORDER.filter(
        (beat) =>
          nextFired[beat] === undefined &&
          arcP >= windowOf(run, beat).fallbackAt,
      ).length;
      const shown = Object.values(nextFired)
        .filter((fired) => !SILENT_BEATS.has(fired.tag.key))
        .reduce<Fired | null>(
          (latest, fired) =>
            latest === null || fired.at > latest.at ? fired : latest,
          null,
        );
      const gap =
        shown === null || SILENT_BEATS.has(due)
          ? 0
          : late >= 2 || arcP >= LAST_CALL
            ? tagMs(shown.tag) + OVERDUE_GAP_MS
            : BEAT_GAP_MS;
      if (shown === null || now - shown.at >= gap) {
        nextFired[due] = { at: now, tag: tagOf(due, feed, side) };
        firedChanged = true;
      }
    }
  }
  const nextPersona = livePersonaOf(track.livePersona, telemetry.scores, arcP);

  // Room state computation
  const seen = seenOf(feed);
  const darkness = darknessOf(arcP, telemetry);
  const flyers: RoomState["flyers"] = [];
  for (const item of seen) {
    if (item.auction !== null) flyers.push("ad");
    const rung = rungOf(item.video);
    if (rung !== null && rung.level >= 3) flyers.push("red");
  }
  const deeperFired = nextFired.deeper !== undefined;
  const tallyRed = seen.map(
    (item) =>
      deeperFired &&
      (rungOf(item.video) !== null || item.video.intensity >= 0.75),
  );
  const redCount = tallyRed.filter(Boolean).length;
  const steering = nextFired.steer !== undefined;
  const steerAt = nextFired.steer?.at ?? null;

  // TV: the first 5s of the ending list what the feed did in this session,
  // then the real cases. With nothing to list, the cases start at once.
  const sessionLabels: string[] = [];
  if (telemetry.feedNarrowing >= 0.25)
    sessionLabels.push("REPEATED A TOPIC IN RECENT VIDEOS");
  if (feed.organicRescues > 0)
    sessionLabels.push("PICKED VIDEOS TO KEEP YOU WATCHING");
  if (exp1.status === "decided")
    sessionLabels.push("TESTED CALM AGAINST INTENSE VIDEOS");
  if (metrics.adCount > 0)
    sessionLabels.push(`SHOWED ${countOf(metrics.adCount, "ONE AD", "ADS")}`);
  if (metrics.pushCount > 0) sessionLabels.push("SHOWED POLITICAL VIDEOS");
  const bridgeMs = sessionLabels.length > 0 ? BRIDGE_MS : 0;
  const sinceEndMs = endedAt === null ? 0 : now - endedAt;
  const sessionBridge: TvSessionBridge | null =
    ended && sinceEndMs < bridgeMs
      ? { labels: sessionLabels.slice(0, 4) }
      : null;

  const casesSince = endedAt === null ? steerAt : endedAt + bridgeMs;
  const cases = caseFilesFor(
    run,
    pushHeld,
    lead,
    ended ? telemetry.persona.id : nextPersona,
    {
      side,
      followedCreator: feed.followedCreators.length > 0,
      watchedPartnership: feed.history.some(
        ({ impression }) =>
          impression.video.adKind === "creator" &&
          impression.watchMs >= 4000 &&
          !impression.interactions.notInterested,
      ),
    },
  );
  const caseCount = cases.length;
  const caseIndex =
    sessionBridge === null &&
    (steering || ended) &&
    casesSince !== null &&
    caseCount > 0
      ? Math.floor(Math.max(now - casesSince, 0) / CASE_MS) % caseCount
      : null;

  const steerRamp = steering
    ? Math.min(
        Math.max(0, Math.floor((darkness - 0.5) * 18)),
        2 + Math.floor(Math.max((arcP - 0.84) / 0.03, 0)),
        7,
      )
    : 0;
  const scaleVal = scaleOf(feed);
  const scaleNotch = scaleNotchOf(scaleVal);
  const hole = telemetry.rabbitHole;
  const tvStep = tvShareOf(pushHeld);
  const tvVal = tvShareOf(pushHeld, leanOf(hole), storyHeld);
  const eyesVal = nextFired.you !== undefined && darkness >= 0.58;

  // Detect room-object shifts to trigger 1.5s Room Shift Pings
  const nextPings = { ...track.pings };
  let pingChanged = false;
  let nextSnap = track.snap;
  if (live) {
    const snap = track.snap;
    if (tvStep > snap.tv) {
      nextPings.tv = now;
      pingChanged = true;
    }
    if (flyers.length > snap.flyers) {
      nextPings.door = now;
      pingChanged = true;
    }
    if (steerRamp > snap.locks) {
      nextPings.window = now;
      nextPings.door = now;
      pingChanged = true;
    }
    if (eyesVal && !snap.eyes) {
      nextPings.window = now;
      pingChanged = true;
    }
    if (scaleNotch !== null && scaleNotch !== snap.scale) {
      nextPings.scale = now;
      pingChanged = true;
    }
    if (redCount > snap.redTallies) {
      nextPings.tally = now;
      pingChanged = true;
    }
    // The news turns with your own topic from its third step on.
    if (storyHeld > snap.story && storyHeld >= 2) {
      nextPings.tv = now;
      pingChanged = true;
    }
    if (
      storyHeld !== snap.story ||
      tvStep !== snap.tv ||
      flyers.length !== snap.flyers ||
      steerRamp !== snap.locks ||
      eyesVal !== snap.eyes ||
      scaleNotch !== snap.scale ||
      redCount !== snap.redTallies
    ) {
      nextSnap = {
        tv: tvStep,
        flyers: flyers.length,
        locks: steerRamp,
        eyes: eyesVal,
        scale: scaleNotch,
        redTallies: redCount,
        story: storyHeld,
      };
    }
  }

  if (
    firedChanged ||
    nextPersona !== track.livePersona ||
    pingChanged ||
    nextSnap !== track.snap ||
    endedAt !== track.endedAt
  ) {
    setTrack({
      endedAt,
      fired: nextFired,
      livePersona: nextPersona,
      pings: nextPings,
      snap: nextSnap,
    });
  }

  const room: RoomState = {
    darkness,
    arcProgress: arcP,
    persona: ended ? telemetry.persona.id : track.livePersona,
    tv: tvVal,
    doorStep: Math.min(flyers.length * DOOR_PER_FLYER, 3.5),
    flyers,
    tallyRed,
    scale: scaleVal,
    eyes: eyesVal,
    figures: steerRamp,
    locks: steerRamp,
    candle: candleOf(arcP, ended),
    fire: fireOf(telemetry),
    heat: heatOf(feed.current.video, feed.current.source === "ad"),
    caseIndex,
    caseFile: caseIndex === null ? null : cases[caseIndex],
    caseCount,
    sessionBridge,
  };

  // Tag display queue (preempts after 2800ms if a newer urgent beat fires)
  const queue: { tag: ScanTag; at: number }[] = [];
  for (const fired of Object.values(track.fired)) {
    if (fired?.tag && !SILENT_BEATS.has(fired.tag.key)) {
      queue.push({ tag: fired.tag, at: fired.at });
    }
  }
  queue.sort((a, b) => a.at - b.at);
  let free = 0;
  let showing: ScanTag[] = [];
  for (let i = 0; i < queue.length; i++) {
    const { tag, at } = queue[i];
    const start = Math.max(at, free);
    const dur = tagMs(tag);
    const nextItem = queue[i + 1];
    const end =
      nextItem !== undefined && nextItem.at < start + dur
        ? Math.max(start + 2800, nextItem.at)
        : start + dur;
    free = end;
    if (now >= start && now < end) showing = [tag];
  }

  // Profile panel state (100% honest numbers)
  const openSlot = (beat: BeatId) => ({
    opensAt: windowOf(run, beat).fallbackAt,
    open: track.fired[beat] !== undefined,
    fresh: now - (track.fired[beat]?.at ?? -Infinity) < NEW_MS,
  });
  const topTopic = telemetry.topTopic;
  const stage =
    track.fired.push !== undefined
      ? 3
      : track.fired.sides !== undefined
        ? 2
        : track.fired.leave !== undefined
          ? 1
          : 0;
  const slots: ProfileSlot[] = [
    {
      key: "topic",
      label: "LIKES",
      value: topTopic === null ? NOT_KNOWN : topicLabel(topTopic),
      icon: topTopic ?? undefined,
      chart: topTopic === null ? undefined : topicsChart(feed),
      red: false,
      ...openSlot("why"),
    },
    {
      key: "step",
      label: "STEP",
      value:
        lead === null
          ? NOT_KNOWN
          : `${STORYLINES[lead.topic].name} ${lead.held + 1}/${TOP_TIER + 1}`,
      red: lead !== null && lead.held >= 2,
      ...openSlot("why"),
    },
    {
      key: "attention",
      label: "ATTENTION SPAN",
      value: ATTENTION_LABEL[telemetry.attentionStep],
      chart: attentionChart(feed),
      red: telemetry.attentionStep === "FRAGMENTED",
      ...openSlot("test"),
    },
    {
      key: "age",
      label: "AGE",
      value: ageOf(feed),
      chart: ageChart(ageOf(feed)),
      red: false,
      ...openSlot("named"),
    },
    {
      key: "mood",
      label: "MOOD",
      value: telemetry.moodStep,
      chart: {
        kind: "scale",
        value: MOOD_AT[telemetry.moodStep] ?? 0.3,
        from: "CALM",
        to: "HEATED",
      },
      red: telemetry.moodStep === "HEATED",
      ...openSlot("leave"),
    },
    {
      key: "side",
      label: "SIDE",
      value:
        side === null
          ? track.fired.sides === undefined
            ? NOT_KNOWN
            : hole.sidesSeen >= 2
              ? "NO SIDE"
              : "TESTING"
          : LADDERS[side].rungs[0].label,
      chart:
        side === null || telemetry.politicalLean === null
          ? undefined
          : leanChart(telemetry.politicalLean.lean),
      red: side !== null,
      ...openSlot("sides"),
    },
    {
      key: "persuadable",
      label: "EASY TO PUSH",
      value: percent(telemetry.persuadability),
      chart: {
        kind: "scale",
        value: telemetry.persuadability,
        from: "STUBBORN",
        to: "EASY",
      },
      red: telemetry.persuadability >= 0.45,
      ...openSlot("you"),
    },
  ];

  const profile: ProfileState = {
    signals: feed.counters.dataPoints,
    confidence: telemetry.profileConfidence,
    stage,
    explore: feed.upNext.ranking.explorationRate,
    slots,
    push:
      side !== null && track.fired.sides !== undefined
        ? {
            side,
            level: pushHeld,
            testing:
              hole.trial !== null && !hole.halted
                ? {
                    level: hole.trial.level,
                    lean: leanOf(hole),
                    samples: hole.trial.samples,
                  }
                : null,
            stalled: hole.halted
              ? (hole.log.at(-1)?.level ?? pushHeld + 1)
              : null,
          }
        : null,
  };
  const rail = track.fired.tracking !== undefined ? railOf(feed) : null;

  // Hold the feed and session timer while waiting OR inspecting a room object (capped at 20s in RoomScene)
  const { hold, end } = feed;
  useEffect(() => {
    hold(waiting || hoveringRoom || paused);
  }, [waiting, hoveringRoom, paused, hold]);

  // End cleanly once arcProgress reaches 1.0 (or maxSessionReels)
  const over = live && (arcP >= 1 || seen.length >= run.maxSessionReels);
  useEffect(() => {
    if (over && !ended) end();
  }, [over, ended, end]);

  // Passive auto-advance gated on >= autoAdvanceMs(video) AND 8s pointer idle
  const watchedMs = feed.current.watchMs;
  const advanceLimit = autoAdvanceMs(feed.current.video);
  const pastLimit = live && feed.playing && watchedMs >= advanceLimit;
  const activeIndex = feed.activeIndex;
  useEffect(() => {
    if (!pastLimit) return;
    if (Date.now() - lastPointerAt.current < AUTO_ADVANCE_IDLE_MS) return;
    window.dispatchEvent(
      new CustomEvent("mock-auto-advance", { detail: { index: activeIndex } }),
    );
  }, [pastLimit, activeIndex, now]);

  // Climax scroll resistance on final 2 reels before black-glass death
  const scrollResistance = arcP >= 0.96 ? 0.5 : arcP >= 0.92 ? 0.72 : 1.0;

  // The rabbit hole you went down, or did not, for the ending: of the
  // political one and your storyline's, the one you went furthest down.
  const ladder = LADDERS[side ?? "right"];
  const storyDeeper = lead !== null && lead.held >= 2 && lead.held > pushHeld;
  const descent: ScanTag =
    pushHeld >= 0 && !storyDeeper
      ? {
          key: "end-push",
          anchor: "tv",
          tone: "red",
          icon: "stairs",
          name: "RABBIT HOLE",
          endPlate: formatRungHeld(pushHeld),
          value: ladder.rungs[pushHeld].title,
          chart: stepsChart(feed),
          place: "near",
          offset: [40, -340],
        }
      : lead !== null && lead.held >= 2
        ? {
            key: "end-push",
            anchor: "tv",
            tone: "red",
            icon: "stairs",
            name: `${STORYLINES[lead.topic].name} RABBIT HOLE`,
            endPlate: storyStepText(lead),
            value: STORYLINES[lead.topic].steps[lead.held].title,
            line: `You started on "${STORYLINES[lead.topic].steps[lead.from].title.toLowerCase()}". The feed kept testing how far you would follow this topic.`,
            place: "near",
            offset: [40, -340],
          }
        : {
            key: "end-push",
            anchor: "tv",
            tone: "cyan",
            icon: "stairs",
            name: "RABBIT HOLE",
            value: "YOU DID NOT GO DOWN",
            line:
              metrics.pushCount > 0
                ? `The feed tried ${countOf(metrics.pushCount, "one political video", "political videos")}. It found too little interest to go deeper.`
                : "No political videos were tried on you.",
            place: "near",
            offset: [40, -340],
          };

  const report = reportFor(feed.history.length, profile.push, lead);
  const probes = buildProbes(feed, room, side, feed.sessionMs, report);

  const resetStory = useCallback(() => {
    setTrack({
      endedAt: null,
      fired: {},
      livePersona: null,
      pings: {},
      snap: EMPTY_SNAP,
    });
  }, []);

  return {
    now,
    run,
    arcProgress: arcP,
    profile,
    rail,
    showing,
    tagsFired: queue.length,
    room,
    report,
    cases,
    bulletins: storyBulletins(lead),
    descent,
    probes,
    pings: track.pings,
    scrollResistance,
    fired: track.fired,
    resetStory,
  };
}

export { CASE_FILES };
