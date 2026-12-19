import { useCallback, useEffect, useRef, useState } from "react";
import type { ProfileField } from "../algorithm/dataPoints";
import { cappedWatchRatio, type Impression } from "../algorithm/impression";
import { winnerOf, type Bid } from "../algorithm/market";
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
import {
  autoAdvanceMs,
  BEAT_ORDER,
  candleOf,
  caseFilesFor,
  clockText,
  darknessOf,
  pressureOf,
  tvShareOf,
  windowOf,
  type BeatId,
  type Run,
} from "../algorithm/story";
import { leanOf, type PoliticalLean } from "../algorithm/rabbitHole";
import { tierOf, TOP_TIER, type LeadStory } from "../algorithm/storyline";
import type { SessionTelemetry } from "../algorithm/telemetry";
import type { TvSessionBridge } from "../scene/tvScreen";
import type { Category } from "../data/categories";
import { reportFor, storyBulletins, type NewsReport } from "../data/news";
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
const TAG_MS = 7800;
/** Political & A/B tags carry more to read. */
const LONG_TAG_MS = 10000;
/** No new board until the one before has had its full time on screen. */
const BEAT_GAP_MS = 9000;
/** A board that is overdue waits only for the one before to close. */
const OVERDUE_GAP_MS = 400;
/** From here the session is nearly over and no board can wait. */
const LAST_CALL = 0.93;
/** All milestones still drive room changes and simulator traces. Only
    these three add information absent from the profile and reel feedback. */
const VISIBLE_BEATS: ReadonlySet<string> = new Set<BeatId>([
  "tracking",
  "sides",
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
  /** Optional right-edge plate badge (e.g. LAYER 2 OF 5). */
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

export type Inspection = {
  anchor: RoomMarkAnchor;
  input: "mouse" | "touch" | "keyboard";
  expanded: boolean;
};

/** A short reading on hover. The object itself reveals the explanation. */
export type ProbeData = {
  anchor: RoomMarkAnchor;
  title: string;
  value: string;
  caption: string;
  input?: Inspection["input"];
  expanded?: boolean;
  meter?: number;
  chart?: SlotChart;
  fact?: string;
  source?: string;
  hot: boolean;
};

/** What a line of the file says while it has nothing to say yet. */
export const NOT_KNOWN = "???";

export type ProfileSlot = {
  key: ProfileField;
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
  topTopic: Category | null;
  topics: FeedController["topicScores"];
  topicTests: number;
  plays: number;
  slots: ProfileSlot[];
  push: PushState | null;
};

/** The rabbit hole as the HUD draws it. */
export type PushState = {
  side: Side;
  /** Highest confirmed step, -1 for none. */
  level: number;
};

export type RoomState = {
  darkness: number;
  pressure: number;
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

/** Each side in a word or two, short enough for a chart label. */
const SIDE_SHORT: Record<Side, string> = { left: "NO WAR", right: "BORDERS" };

/** Compare the winning price with what this bidder would pay for anyone. */
export function adExtra(bid: Bid): string | undefined {
  const extra = {
    "16–24": "your estimated age (16–24)",
    "ready to buy": "signs you might buy something",
    restless: "your shorter viewing times",
    "over your plan": "the time you spent past your limit",
  };
  const reasons = [];
  if (bid.interest > 0)
    reasons.push(`your interest in ${topicLabel(bid.advertiser.category)}`);
  if (bid.premium > 0) reasons.push(extra[bid.advertiser.extra.weakness]);
  if (!reasons.length) return undefined;
  const percent = Math.round((bid.total / bid.anyone - 1) * 100);
  return `That’s ${percent}% more because of ${reasons.join(" and ")}.`;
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

/** "LAYER 3 OF 4", for your own topic's storyline. */
function storyStepText(story: LeadStory): string {
  return `LAYER ${story.held + 1} OF ${TOP_TIER + 1}`;
}

function countOf(count: number, one: string, many: string): string {
  return count === 1 ? one : `${count} ${many}`;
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

const MOOD_AT: Record<string, number> = {
  CALM: 0.1,
  RESTLESS: 0.32,
  BORED: 0.52,
  HOOKED: 0.74,
  HEATED: 0.95,
};

function ageOf(feed: FeedController): string {
  if (!feed.topicScores.some(({ score }) => score > 0)) return "UNSURE";
  return feed.traits.find((entry) => entry.key === "age")?.value ?? "UNSURE";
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

function attentionChart(feed: FeedController, count = 10): SlotChart {
  return {
    kind: "spark",
    values: feed.history
      .slice(-count)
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
  // Never give away the second half of a comparison, even on a slow run.
  if (beat === "sides" && feed.telemetry.rabbitHole.sidesSeen < 2) return false;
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
      return last?.source === "ad";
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

/** Viewing time can shift this estimate even without agreement. */
function scaleProbe(read: PoliticalLean | null): ProbeData {
  const audience = read?.audience;
  return {
    anchor: "scale",
    title: "THE SCALES",
    value: read ? leanText(read.lean) : "NO SIGNAL YET",
    caption: "FEED’S POLITICAL GUESS",
    chart: read ? leanChart(read.lean) : undefined,
    fact: audience
      ? `You watched clips popular with ${audience === "male-coded" ? "men, so the feed nudged its guess right" : "women, so the feed nudged its guess left"}.`
      : "Watching one side longer can tip the scales even if you disagree with it.",
    hot: read !== null && Math.abs(read.lean) >= HOT_LEAN,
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
  return tag.key === "sides" || tag.key === "steer" ? LONG_TAG_MS : TAG_MS;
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

  switch (beat) {
    case "tracking":
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        icon: "user",
        name: "TRACKING",
        value: "+1 PER SIGNAL",
        rows: [
          { label: "Watch or skip", value: "+1 point" },
          { label: "Like or pause", value: "+1 point" },
          { label: "New guess", value: "+1 point" },
        ],
        place: "right-top",
      };
    case "why":
      return liked === null
        ? {
            key: beat,
            anchor: "tally",
            tone: "cyan",
            icon: "eye",
            name: "YOUR INTERESTS",
            value: "NO FAVOURITE YET",
            chart: attentionChart(feed),
            line: "The feed is still testing what you’ll watch.",
            place: "right-top",
          }
        : {
            key: beat,
            anchor: "tally",
            tone: "cyan",
            icon: liked,
            name: "YOUR INTERESTS",
            // When the board's time comes after one stay, it is a guess,
            // and it says so with a question mark.
            value: `LIKES ${topicLabel(liked)}${
              staysOn(feed, liked) >= SURE_STAYS ? "" : "?"
            }`,
            chart: topicsChart(feed),
            line: "The feed guessed this from what you watched and how you reacted.",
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
              label: "AVERAGE",
              ms: telemetry.receipts.avgWatchMs,
              win: telemetry.receipts.avgWatchMs > skippedExp.watchMs,
            },
            {
              label: topicLabel(skippedExp.video.category),
              ms: skippedExp.watchMs,
              win: false,
            },
          ]),
          line: `You skipped after ${(skippedExp.watchMs / 1000).toFixed(1)}s.`,
          place: "right-top",
        };
      }
      return {
        key: beat,
        anchor: "phone",
        tone: "cyan",
        icon: liked ?? "eye",
        name: "TEST RESULT",
        value:
          liked === null ? "NO FAVOURITE YET" : `STILL ${topicLabel(liked)}`,
        line:
          liked === null
            ? "The feed is still testing what you’ll watch."
            : "The feed still thinks this is your main interest.",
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
        name: "YOUR ESTIMATED AGE",
        value: age,
        chart: ageChart(age),
        line:
          age === "UNSURE"
            ? undefined
            : "The feed guessed your age from the topics you watch.",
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
        name: "WILL YOU LEAVE?",
        value: `RISK SCORE ${Math.round(risk * 100)}/100`,
        meter: risk,
        line: high
          ? "You’ve been skipping, so the feed may try a reel to keep you here."
          : "The feed uses your skips to guess when you might leave.",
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
          name: "YOUR NEXT AD",
          value: "HIGHEST BID WINS",
          line: "Advertisers compete to show you an ad.",
          place: "right-top",
        };
      }
      const auction = feed.items.find((item) => item.key === sale.key)?.auction;
      return {
        key: beat,
        anchor: "door",
        tone: "red",
        icon: "coin",
        name: "COST TO SHOW YOU THIS AD",
        value: `€${sale.price.toFixed(5)}`,
        chart: {
          kind: "coins",
          sold: sales.length,
          held: metrics.adHeldCount,
        },
        line: auction ? adExtra(winnerOf(auction)) : undefined,
        place: "right-top",
      };
    }
    case "sides": {
      const { left, right } = telemetry.rabbitHole.sidesPull;
      // A later fallback clip can set a side even if both test clips were skipped.
      const choice = left === 0 && right === 0 ? null : side;
      return {
        key: beat,
        anchor: "scale",
        tone: choice === null ? "cyan" : "red",
        icon: "scales",
        name: "POLITICAL TEST",
        value: choice ? `FEED PICKED ${SIDE_SHORT[choice]}` : "NO SIDE PICKED",
        chart: sideChart(feed, choice),
        line:
          choice === null
            ? "You skipped or dismissed both videos."
            : left === right
              ? "Both clips scored the same. The feed broke the tie."
              : "Your watch time and reactions guided the feed’s choice.",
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
            ? `TESTING LAYER ${hole.trial.level + 1}`
            : formatRungHeld(hole.confirmed),
        value: ladder === null ? "NO SIDE PICKED" : ladder.rungs[focus].title,
        chart: stepsChart(feed),
        line: ladder
          ? "The feed uses your watch time and reactions to decide how far to go."
          : undefined,
        place: "right-top",
      };
    }
    case "deeper": {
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
          name: "YOUR FEED",
          value: `${countOf(topics.length, "1 TOPIC", "TOPICS")} IN YOUR LAST ${last10.length}`,
          chart: attentionChart(feed),
          line: "This counts the topics you saw outside ads and politics.",
          place: "right-top",
        };
      }
      const cells = cellsOf(same);
      const words = [
        ...same.map(topicLabel),
        ...(political ? ["POLITICS"] : []),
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
        line: `You kept seeing ${said}.`,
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
        name: "HOW YOU REACT",
        value: `RESPONSE SCORE ${Math.round(telemetry.persuadability * 100)}/100`,
        chart: {
          kind: "scale",
          value: telemetry.persuadability,
          from: "LOW",
          to: "HIGH",
        },
        line: "The feed counts which ads you pause on and which recommendations you follow.",
        place: "left-low",
      };
    }
    case "steer":
      return {
        key: beat,
        anchor: "tv",
        tone: "red",
        icon: "tv",
        name: "ON TV NOW",
        value: "News and research on social media",
        line:
          feed.confirmedLayer < 1 &&
          telemetry.story &&
          telemetry.story.held >= 2
            ? `You watched ${topicLabel(telemetry.story.topic)}, so a related report comes first.`
            : undefined,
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

/** Put the measurement first. Each chart uses real session data. */
function buildProbes(
  feed: FeedController,
  room: RoomState,
  activeMs: number,
  report: NewsReport,
): Record<RoomMarkAnchor, ProbeData> {
  const { telemetry } = feed;
  const { metrics } = telemetry;

  const recent = room.tallyRed.slice(-12);
  const marked = recent.filter(Boolean).length;
  const ads = feed.market.sales.filter((s) => s.kind === "ad").length;
  const plays = Math.min(feed.history.length, 6);
  const { dataPoints } = feed.counters;
  const pointCounts = { watch: 0, action: 0, guess: 0 };
  for (const point of feed.points) pointCounts[point.kind]++;
  const pointRow = (label: string, count: number) => ({
    label,
    value: count / Math.max(dataPoints, 1),
    text: String(count),
    win: false,
  });
  const { caseFile, sessionBridge } = room;
  return {
    clock: {
      anchor: "clock",
      title: "THE CLOCK",
      value: clockText(activeMs),
      caption: "TIME IN FEED",
      meter: room.arcProgress,
      fact: "The clock shows local time. The bar fills as you spend time here and scroll through videos.",
      hot: room.arcProgress >= 0.7,
    },
    fire: {
      anchor: "fire",
      title: "THE STOVE",
      value: plays
        ? `${(telemetry.receipts.avgWatchMs / 1000).toFixed(1)}s${plays > 1 ? " ON AVERAGE" : ""}`
        : "FIRST PLAY",
      caption: plays
        ? countOf(plays, "LAST PLAY", "RECENT PLAYS")
        : "WATCH TIME",
      chart: plays ? attentionChart(feed, plays) : undefined,
      fact: plays
        ? "The longer you watch, the higher the flame. Each bar shows up to 15 seconds of one play."
        : "Finish or skip a video to see how long you watched.",
      hot: telemetry.attentionStep === "FRAGMENTED" || room.fire <= 0.3,
    },
    tally: {
      anchor: "tally",
      title: "THE TALLY",
      value: countOf(room.tallyRed.length, "1 VIDEO", "VIDEOS"),
      caption: `${marked} RED IN YOUR LAST ${recent.length}`,
      chart: { kind: "cells", cells: recent },
      fact: "Each mark is a video you saw, including ads. Red marks show political or intense videos.",
      hot: marked > 0 || metrics.r_skip >= 0.5,
    },
    tv: sessionBridge
      ? {
          anchor: "tv",
          title: "THE TV",
          caption: "YOUR SESSION",
          value: `${countOf(room.tallyRed.length, "1 VIDEO", "VIDEOS")} · ${clockText(activeMs)}`,
          fact: "Up next, news and research about social media.",
          hot: false,
        }
      : caseFile
        ? {
            anchor: "tv",
            title: "THE TV",
            caption: `${caseFile.place} · ${caseFile.year}`,
            value: caseFile.detail,
            source: caseFile.source,
            hot: false,
          }
        : {
            anchor: "tv",
            title: "THE TV",
            caption: `ON AIR · ${report.desk}`,
            value: report.headline,
            chart: {
              kind: "scale",
              value: report.severity,
              from: "CALM",
              to: "HEATED",
            },
            fact: report.summary,
            source: report.sources[0]?.name,
            hot: report.severity >= 0.35,
          },
    scale: scaleProbe(telemetry.politicalLean),
    window: {
      anchor: "window",
      title: "THE WINDOW",
      value: dataPoints.toLocaleString("en-US"),
      caption: dataPoints === 1 ? "DATA POINT" : "DATA POINTS",
      chart: {
        kind: "versus",
        rows: [
          pointRow("VIEWS", pointCounts.watch),
          pointRow("ACTIONS", pointCounts.action),
          pointRow("GUESSES", pointCounts.guess),
        ],
      },
      fact: "Each watch, skip or replay adds one point. So does each action you take and each new guess about you.",
      hot: room.eyes || telemetry.persuadability >= 0.55,
    },
    door: {
      anchor: "door",
      title: "THE DOOR",
      value: ads ? `€${feed.market.earned.toFixed(5)}` : "€0",
      caption: `COST TO REACH YOU · ${countOf(ads, "1 AD", "ADS")}`,
      chart: ads
        ? { kind: "coins", sold: ads, held: metrics.adHeldCount }
        : undefined,
      fact: ads
        ? "A coin lights up when you watch an ad for at least 4 seconds or react to it."
        : "You haven’t seen any ads yet.",
      hot: ads >= 2 || metrics.adHeldCount >= 1,
    },
    body: {
      anchor: "body",
      title: "YOUR HANDS",
      value: telemetry.exitRisk >= 0.55 ? "LIKELY TO LEAVE" : "STILL WATCHING",
      caption: "FEED’S PREDICTION",
      chart: {
        kind: "scale",
        value: telemetry.exitRisk,
        from: "STAY",
        to: "LEAVE",
      },
      fact: "When you skip several videos quickly, the feed may try a video to keep you watching.",
      hot: telemetry.exitRisk >= 0.55,
    },
  };
}

/* ------------------------------------------------------------------ */
/* The hook                                                            */
/* ------------------------------------------------------------------ */

type Fired = {
  at: number;
  boardAt: number;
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
  seek?: boolean;
  endedAt: number | null;
  fired: Partial<Record<BeatId, Fired>>;
  board: Fired | null;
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
  /** What already has the room's one reading place: a reading, which takes
      it over, or the live step panel, which gives way to a note. */
  covered: "reading" | "live" | null = null,
) {
  const [{ now, boardTime }, setTime] = useState({ now: 0, boardTime: 0 });
  const [track, setTrack] = useState<Track>({
    endedAt: null,
    fired: {},
    board: null,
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
      setTime((time) => ({
        now: time.now + elapsed,
        // Inspecting a room object pauses the visible note.
        boardTime: time.boardTime + (hoveringRoom ? 0 : elapsed),
      }));
    }, 150);
    return () => window.clearInterval(timer);
  }, [paused, hoveringRoom]);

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
  const pushHeld = feed.confirmedLayer;
  const lead = telemetry.story;
  const storyHeld = lead?.held ?? -1;

  // Evaluate hybrid behavioral triggers & live persona hysteresis
  const nextFired: Partial<Record<BeatId, Fired>> = { ...track.fired };
  // A new explanation replaces an active note. Never replay a leftover
  // second of that note after a long run of swipes and ad receipts.
  let board = covered === "reading" ? null : track.board;
  let firedChanged = false;
  if (import.meta.env.DEV && track.seek) {
    // A replay starts after the earlier boards have closed. Open their
    // profile slots without showing all those explanations at once.
    for (const beat of BEAT_ORDER) {
      if (!beatTriggered(beat, feed, arcP, run)) continue;
      nextFired[beat] = {
        at: now - feed.sessionMs,
        boardAt: boardTime - feed.sessionMs,
        tag: tagOf(beat, feed, side),
      };
    }
    firedChanged = true;
  } else if (live && !hoveringRoom) {
    // One board at a time, with room to read it before the next. Someone
    // who races through the feed would otherwise run out of session before
    // the last boards, so once two are past their latest moment a board
    // waits only for the one before to close. A beat without a board needs
    // no room at all.
    const due = BEAT_ORDER.find(
      (beat) =>
        nextFired[beat] === undefined &&
        (!covered || !VISIBLE_BEATS.has(beat)) &&
        beatTriggered(beat, feed, arcP, run),
    );
    if (due !== undefined) {
      const late = BEAT_ORDER.filter(
        (beat) =>
          nextFired[beat] === undefined &&
          arcP >= windowOf(run, beat).fallbackAt,
      ).length;
      const shown = Object.values(nextFired)
        .filter((fired) => VISIBLE_BEATS.has(fired.tag.key))
        .reduce<Fired | null>(
          (latest, fired) =>
            latest === null || fired.at > latest.at ? fired : latest,
          null,
        );
      const gap =
        shown === null || !VISIBLE_BEATS.has(due)
          ? 0
          : late >= 2 || arcP >= LAST_CALL
            ? tagMs(shown.tag) + OVERDUE_GAP_MS
            : BEAT_GAP_MS;
      if (shown === null || boardTime - shown.boardAt >= gap) {
        nextFired[due] = {
          at: now,
          boardAt: boardTime,
          tag: tagOf(due, feed, side),
        };
        if (VISIBLE_BEATS.has(due)) board = nextFired[due];
        firedChanged = true;
      }
    }
  }
  const nextPersona = livePersonaOf(track.livePersona, telemetry.scores, arcP);

  // Room state computation
  const seen = seenOf(feed);
  const darkness = darknessOf(ended ? 1 : arcP);
  const pressure = pressureOf(arcP, telemetry);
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
  // then published reports. With nothing to list, start those at once.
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
        Math.max(0, Math.floor((pressure - 0.5) * 18)),
        2 + Math.floor(Math.max((arcP - 0.84) / 0.03, 0)),
        7,
      )
    : 0;
  const scaleVal = scaleOf(feed);
  const scaleNotch = scaleNotchOf(scaleVal);
  const hole = telemetry.rabbitHole;
  const tvStep = tvShareOf(pushHeld);
  const tvVal = tvShareOf(pushHeld, leanOf(hole), storyHeld);
  const eyesVal = nextFired.you !== undefined && pressure >= 0.58;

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
    board !== track.board ||
    firedChanged ||
    nextPersona !== track.livePersona ||
    pingChanged ||
    nextSnap !== track.snap ||
    endedAt !== track.endedAt
  ) {
    setTrack({
      endedAt,
      fired: nextFired,
      board,
      livePersona: nextPersona,
      pings: nextPings,
      snap: nextSnap,
    });
  }

  const room: RoomState = {
    darkness,
    pressure,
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

  const showing =
    board && boardTime - board.boardAt < tagMs(board.tag) ? [board.tag] : [];

  // Profile panel state (100% honest numbers)
  const openSlot = (beat: BeatId) => ({
    opensAt: windowOf(run, beat).fallbackAt,
    open: track.fired[beat] !== undefined,
    fresh: now - (track.fired[beat]?.at ?? -Infinity) < NEW_MS,
  });
  const topTopic = telemetry.topTopic;
  const slots: ProfileSlot[] = [
    {
      key: "topic",
      label: "MAIN INTEREST",
      value: topTopic === null ? NOT_KNOWN : topicLabel(topTopic),
      red: false,
      ...openSlot("why"),
      open: true,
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
  ];

  // Only the first real guess in each field counts. The topic starts open
  // but unknown, and an age can still be unsure when its slot opens.
  if (live && !hoveringRoom) {
    for (const slot of slots) {
      if (!slot.open || slot.value === NOT_KNOWN || slot.value === "UNSURE")
        continue;
      if (!feed.points.some((p) => p.kind === "guess" && p.field === slot.key))
        feed.guess(slot.key, `GUESSED ${slot.label}`);
    }
  }

  const profile: ProfileState = {
    signals: feed.counters.dataPoints,
    topTopic,
    topics: feed.topicScores,
    topicTests: feed.history.filter(
      ({ impression }) =>
        impression.source === "explore" && !impression.revisit,
    ).length,
    plays: feed.history.length,
    slots,
    push: side !== null && pushHeld >= 1 ? { side, level: pushHeld } : null,
  };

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
            name: "RABBIT HOLE",
            endPlate: storyStepText(lead),
            value: STORYLINES[lead.topic].steps[lead.held].title,
            line: `You started with ${STORYLINES[lead.topic].steps[lead.from].subject} in ${topicLabel(lead.topic)}.`,
            place: "near",
            offset: [40, -340],
          }
        : {
            key: "end-push",
            anchor: "tv",
            tone: "cyan",
            icon: "stairs",
            name: "RABBIT HOLE",
            value: "NO STEP REACHED",
            line:
              metrics.pushCount > 0
                ? `You saw ${countOf(metrics.pushCount, "one political video", "political videos")}.`
                : "You didn’t see any political videos.",
            place: "near",
            offset: [40, -340],
          };

  const report = reportFor(feed.history.length, profile.push, lead);
  const probes = buildProbes(feed, room, feed.sessionMs, report);

  const resetStory = useCallback((seek = false) => {
    setTrack({
      ...(import.meta.env.DEV && { seek }),
      endedAt: null,
      fired: {},
      board: null,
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
    showing,
    tagsFired: Object.values(track.fired).filter(({ tag }) =>
      VISIBLE_BEATS.has(tag.key),
    ).length,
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
