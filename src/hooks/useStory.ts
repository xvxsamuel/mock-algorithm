import { useEffect, useState } from "react";
import { watchRatio, type Impression } from "../algorithm/impression";
import {
  beatsAt,
  clockText,
  co2Grams,
  darknessOf,
  doorStepOf,
  reached,
  sideOf,
  type BeatId,
  type CardId,
  type Run,
} from "../algorithm/story";
import { CATEGORIES, type Category } from "../data/categories";
import {
  CASE_FILES,
  EXHIBITS,
  exhibitOf,
  LADDERS,
  rungOf,
  type Exhibit,
  type Side,
} from "../data/politics";
import type { FeedController } from "./useFeed";

/** A face-up card stays this long, unless it waits for a click. */
const DEAL_MS = 4800;
/** TRACKING ON flashes this long before the panel settles. */
const TRACKING_MS = 2200;
/** A paper tag in the room stays this long. */
const TAG_MS = 4500;
/** A real fake is stamped once it has been watched this long. */
const STAMP_AFTER_MS = 2600;
/** Each TV case file stays on this long. */
const CASE_MS = 6000;
/** A guess this sure is "locked in": the door creaks one step further. */
const SURE = 0.6;

export type FaceLine = {
  text: string;
  size?: "s" | "m" | "l";
  tone?: "ink" | "ox";
};

export type CardFace = {
  id: CardId;
  head: string;
  lines: FaceLine[];
  /** "3/7": where it sits in the stack. */
  n: string;
};

export type Guess = {
  label: string;
  value: string;
  /** 0 to 3 pips of how sure it claims to be. */
  pips: number;
  red: boolean;
};

export type PushState = {
  door: string;
  start: string;
  now: string;
  level: number;
  note: string;
};

export type HudState = {
  shown: boolean;
  tracking: boolean;
  signals: number;
  radar: { name: Category; value: number }[];
  /** The topic whose score just changed, and by how much. */
  hit: { name: Category; delta: number } | null;
  pushTopic: Category | null;
  guesses: Guess[] | null;
  grip: { value: number; word: string; red: boolean };
  time: string;
  push: PushState | null;
};

export type FireKind = "normal" | "flare" | "ember" | "roar";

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
  candle: boolean;
  fire: { kind: FireKind; since: number };
  /** When the cold, flickering about-to-leave light began; 0 for never. */
  coldSince: number;
  cold: boolean;
  /** CASE FILES card on the TV, or null for the anchor. */
  caseIndex: number | null;
};

export type RoomTag = {
  key: string;
  text: string;
  tone: "paper" | "chip-red" | "chip-cyan" | "dark-red";
  at: number;
};

export type ExhibitState = {
  exhibit: Exhibit;
  number: number;
  total: number;
  stamped: boolean;
  watchedSec: number;
};

/** Seen items and their impressions, joined by feed position. */
function seenOf(feed: FeedController) {
  return feed.items.slice(0, feed.activeIndex + 1).map((item, i) => {
    const past = feed.history.find((entry) => entry.impression.index === i + 1);
    return { item, impression: past?.impression ?? null };
  });
}

function allImpressions(feed: FeedController): Impression[] {
  return [...feed.history.map((entry) => entry.impression), feed.current];
}

function watchOf(feed: FeedController): (id: string) => number {
  const impressions = allImpressions(feed);
  return (id) =>
    impressions
      .filter((impression) => impression.video.id === id)
      .reduce((sum, impression) => sum + impression.watchMs, 0);
}

function pipsOf(confidence: number): number {
  return confidence < 0.4 ? 1 : confidence < 0.7 ? 2 : 3;
}

function upper(text: string): string {
  return text.toUpperCase();
}

/** Short names for the topics, for small labels. */
const SHORT: Record<Category, string> = {
  comedy: "COMEDY",
  pets: "PETS",
  cooking: "COOK",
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

function politicalCount(feed: FeedController): number {
  return allImpressions(feed).filter(
    (impression) =>
      rungOf(impression.video) !== null || exhibitOf(impression.video) !== null,
  ).length;
}

function attentionOf(feed: FeedController, deep: boolean): string {
  const recent = feed.history.slice(-8).map((entry) => entry.impression);
  const average =
    recent.reduce((sum, i) => sum + i.watchMs, 0) / Math.max(recent.length, 1);
  if (deep) return "GONE";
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

function ageOf(feed: FeedController) {
  const trait = feed.traits.find((entry) => entry.key === "age");
  return { value: trait?.value ?? "???", confidence: trait?.confidence ?? 0 };
}

type Context = {
  run: Run;
  index: number;
  side: Side | null;
  push: number;
};

function guessesOf(feed: FeedController, ctx: Context): Guess[] {
  const { run, index, side } = ctx;
  const age = ageOf(feed);
  const angry = reached(run, "deeper", index);
  const easy = reached(run, "you", index);
  const politics =
    side === null || !reached(run, "sides", index)
      ? { value: "???", pips: 0 }
      : easy
        ? { value: "EASY TO MOVE", pips: 3 }
        : { value: side === "right" ? "LEANS RIGHT" : "LEANS LEFT", pips: 1 };
  const mood = feed.traits.find((trait) => trait.key === "mood");
  return [
    {
      label: "AGE",
      value: age.value,
      pips: pipsOf(age.confidence),
      red: false,
    },
    {
      label: "MOOD",
      value: moodOf(feed, angry),
      pips: angry ? 3 : pipsOf(mood?.confidence ?? 0),
      red: angry,
    },
    {
      label: "ATTENTION",
      value: attentionOf(feed, reached(run, "push", index)),
      pips: Math.min(3, 1 + Math.floor(feed.history.length / 6)),
      red: false,
    },
    {
      label: "POLITICS",
      value: politics.value,
      pips: politics.pips,
      red: true,
    },
  ];
}

function gripOf(feed: FeedController, ctx: Context): HudState["grip"] {
  const leave = ctx.run.beats.leave;
  if (leave !== null && ctx.index === leave) {
    return { value: 0.18, word: "LEAVING", red: true };
  }
  if (leave !== null && ctx.index === leave + 1) {
    return { value: 1, word: "PULLED BACK", red: true };
  }
  const value = 1 - feed.exitRisk.value;
  if (value >= 0.6) return { value, word: "HOOKED", red: false };
  if (value >= 0.4) return { value, word: "DRIFTING", red: false };
  return { value, word: "LEAVING", red: true };
}

function pushOf(feed: FeedController, ctx: Context): PushState | null {
  const { side, push, run, index } = ctx;
  if (side === null || !reached(run, "sides", index)) return null;
  const ladder = LADDERS[side];
  const level = Math.max(push, 0);
  const videos = politicalCount(feed);
  return {
    door: ladder.door,
    start: ladder.rungs[0].label,
    now: ladder.rungs[level].label,
    level,
    note:
      level === 0
        ? `MATCH · ${videos} VIDEO${videos === 1 ? "" : "S"}`
        : level >= 4
          ? `EDGE · ${videos} VIDEOS`
          : `+${level} · ${videos} VIDEOS`,
  };
}

function hudOf(
  feed: FeedController,
  ctx: Context,
  trackingAt: number,
  now: number,
): HudState {
  const scores = feed.topicScores;
  const top = Math.max(...scores.map((s) => s.score), 0.05);
  const radar = CATEGORIES.map((name) => {
    const score = scores.find((entry) => entry.name === name)?.score ?? 0;
    return { name, value: Math.min(Math.max(score / top, 0), 1) };
  });
  const last = feed.history.at(-1)?.impression;
  const hit =
    last === undefined
      ? null
      : {
          name: last.video.category,
          delta: Math.round(
            (watchRatio(last) >= 0.9 ? 5 : watchRatio(last) < 0.2 ? -2 : 1) * 1,
          ),
        };
  return {
    shown: reached(ctx.run, "tracking", ctx.index),
    tracking: trackingAt > 0 && now - trackingAt < TRACKING_MS,
    signals: feed.counters.dataPoints,
    radar,
    hit,
    pushTopic: reached(ctx.run, "sides", ctx.index) ? "news" : null,
    guesses: reached(ctx.run, "named", ctx.index) ? guessesOf(feed, ctx) : null,
    grip: gripOf(feed, ctx),
    time: clockText(feed.sessionMs),
    push: pushOf(feed, ctx),
  };
}

/** What a card says when it is dealt. */
function faceOf(
  id: CardId,
  feed: FeedController,
  ctx: Context,
  n: string,
): CardFace {
  const impressions = allImpressions(feed);
  switch (id) {
    case "why": {
      const top = feed.topicScores[0]?.name ?? "comedy";
      const finished = impressions.filter(
        (i) => i.video.category === top && watchRatio(i) >= 0.85,
      ).length;
      return {
        id,
        n,
        head: "WHY THIS",
        lines: [
          { text: topicLabel(top), size: "m" },
          { text: `×${Math.max(finished, 1)}`, size: "l" },
          { text: "FINISHED" },
        ],
      };
    }
    case "test": {
      const scored = feed.topicScores.filter((s) => s.name !== "news");
      const worst = scored[scored.length - 1];
      const drop = Math.max(
        10,
        Math.round(Math.abs(worst?.score ?? 0.4) * 100),
      );
      return {
        id,
        n,
        head: "TOPIC TEST",
        lines: [
          { text: topicLabel(worst?.name ?? "travel"), size: "m" },
          { text: `−${Math.min(drop, 90)}%`, size: "m", tone: "ox" },
          { text: "BURNED" },
        ],
      };
    }
    case "leave": {
      const exit = Math.round(Math.max(feed.exitRisk.value, 0.62) * 100);
      return {
        id,
        n,
        head: "ABOUT TO LEAVE",
        lines: [
          { text: "EXIT" },
          { text: `${exit}%`, size: "l", tone: "ox" },
          { text: "RESCUE ▶ 97%" },
        ],
      };
    }
    case "sold": {
      const sale = [...feed.market.sales]
        .reverse()
        .find((entry) => entry.kind === "ad");
      const price = sale?.price ?? 0.012;
      const why = sale?.because[0] ?? "impulsive";
      const age = ageOf(feed).value;
      const time = new Date().toTimeString().slice(0, 5);
      return {
        id,
        n,
        head: "SOLD",
        lines: [
          { text: `€${price.toFixed(3)}`, size: "m", tone: "ox" },
          { text: age },
          { text: upper(why).slice(0, 14) },
          { text: time },
        ],
      };
    }
    case "sides": {
      const watch = watchOf(feed);
      const a = Math.round(watch("l0a") / 1000);
      const b = Math.round(watch("r0a") / 1000);
      const anger = Math.round(70 + 25 * (Math.max(a, b) / Math.max(a + b, 1)));
      return {
        id,
        n,
        head: "BOTH SIDES",
        lines: [
          { text: `A · ${a} s${a > b ? " ✓" : ""}` },
          { text: `B · ${b} s${b >= a ? " ✓" : ""}` },
          { text: "AGREE" },
          { text: `${Math.min(anger, 97)}%`, size: "l", tone: "ox" },
        ],
      };
    }
    case "push": {
      const side = ctx.side ?? "right";
      const label = LADDERS[side].rungs[1].label;
      const watch = watchOf(feed);
      const held = Math.round(watch(side === "right" ? "r0a" : "l0a") / 1000);
      const [first, second] = splitLabel(label);
      return {
        id,
        n,
        head: "PUSH +1",
        lines: [
          { text: first, size: "m", tone: "ox" },
          ...(second
            ? [{ text: second, size: "m" as const, tone: "ox" as const }]
            : []),
          { text: `${held} s HELD` },
        ],
      };
    }
    case "you": {
      const persuadable = Math.round(feed.influence.persuadable.score * 100);
      const easy = Math.min(Math.max(persuadable, 61), 94);
      const flags: FaceLine[] = [];
      if (attentionOf(feed, false) !== "LONG")
        flags.push({ text: "⚑ SHORT ATTENTION" });
      flags.push({ text: "⚑ RAGE HELD" });
      flags.push({ text: `⚑ LEVEL ${Math.max(ctx.push, 0)}` });
      return {
        id,
        n,
        head: "YOU",
        lines: [
          ...flags,
          { text: "EASY", size: "m", tone: "ox" },
          { text: String(easy), size: "l", tone: "ox" },
        ],
      };
    }
  }
}

function splitLabel(label: string): [string, string | null] {
  const words = label.split(" ");
  if (words.length < 3) return [label, null];
  return [words.slice(0, 2).join(" "), words.slice(2).join(" ")];
}

/** What each card says at the end, with your final numbers on it. */
function finalFaceOf(
  id: CardId,
  feed: FeedController,
  ctx: Context,
  n: string,
  stats: { kept: number; burned: number; stamped: number },
): CardFace {
  const ads = feed.market.sales.filter((sale) => sale.kind === "ad");
  switch (id) {
    case "why":
      return {
        id,
        n,
        head: "WHY THIS",
        lines: [
          { text: String(feed.counters.dataPoints), size: "m" },
          { text: "SIGNALS" },
        ],
      };
    case "test":
      return {
        id,
        n,
        head: "TOPIC TEST",
        lines: [
          { text: `${stats.burned} BURNED` },
          {
            text: `${feed.topicScores.filter((s) => s.score > 0).length} KEPT`,
          },
        ],
      };
    case "leave":
      return {
        id,
        n,
        head: "ABOUT TO LEAVE",
        lines: [
          { text: "KEPT" },
          { text: `${stats.kept}×`, size: "l", tone: "ox" },
        ],
      };
    case "sold":
      return {
        id,
        n,
        head: "SOLD",
        lines: [
          {
            text: `€${feed.market.earned.toFixed(2)}`,
            size: "m",
            tone: "ox",
          },
          { text: `${ads.length} ADS` },
        ],
      };
    case "sides": {
      const watch = watchOf(feed);
      const a = watch("l0a");
      const b = watch("r0a");
      return {
        id,
        n,
        head: "BOTH SIDES",
        lines: [
          { text: "AGREE" },
          {
            text: `${Math.min(Math.round(70 + 25 * (Math.max(a, b) / Math.max(a + b, 1))), 97)}%`,
            size: "m",
            tone: "ox",
          },
        ],
      };
    }
    case "push": {
      const ladder = LADDERS[ctx.side ?? "right"];
      const level = Math.max(ctx.push, 0);
      return {
        id,
        n,
        head: "PUSH",
        lines: [
          { text: `+${level}`, size: "l", tone: "ox" },
          { text: ladder.rungs[0].label },
          { text: `› ${ladder.rungs[level].label}`, tone: "ox" },
        ],
      };
    }
    case "you": {
      const guesses = guessesOf(feed, ctx);
      return {
        id,
        n,
        head: "YOU",
        lines: [
          { text: guesses[0].value, size: "m" },
          { text: guesses[1].value, size: "m" },
          { text: `ATTN ${guesses[2].value}` },
          {
            text: `EASY ${Math.min(Math.max(Math.round(feed.influence.persuadable.score * 100), 61), 94)}`,
            size: "m",
            tone: "ox",
          },
        ],
      };
    }
  }
}

type Fired = {
  at: number;
  /** The card this beat dealt, as it read when it was dealt. */
  face: CardFace | null;
  /** The HUD as it stood: it holds still while a card is face up. */
  hud: HudState;
};

type Track = {
  index: number;
  fired: Partial<Record<BeatId, Fired>>;
  /** When you first reached each video. */
  arrivals: Record<number, number>;
  /** Real fakes that have been stamped, by video id. */
  stamped: string[];
  /** Cards put away by a click before their time was up. */
  dismissed: CardId[];
};

const CARD_BEATS: Record<CardId, BeatId> = {
  why: "why",
  test: "test",
  leave: "leave",
  sold: "sold",
  sides: "sides",
  push: "push",
  you: "you",
};

export type StoryState = ReturnType<typeof useStory>;

/**
 * Runs the storyboard over the feed: deals the cards, holds the feed while
 * one is face up, moves a watched video on, ends the run after the last
 * video, and says what the HUD and the room should show.
 */
export function useStory(feed: FeedController, run: Run, waiting: boolean) {
  const [now, setNow] = useState(() => Date.now());
  const [track, setTrack] = useState<Track>({
    index: -1,
    fired: {},
    arrivals: {},
    stamped: [],
    dismissed: [],
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(timer);
  }, []);

  const index = feed.activeIndex;
  const maxIndex = feed.items.length - 2;
  const side = reached(run, "sides", index) ? sideOf(watchOf(feed)) : null;
  const push = pushLevelOf(feed, side);
  const ctx: Context = { run, index, side, push };
  const ended = feed.ended;
  const live = !waiting && !ended;

  // Reaching a video for the first time fires its beats. Kept as state
  // from the last render, the way React suggests, not in an effect.
  if (live && index !== track.index) {
    const fired = { ...track.fired };
    const liveHud = hudOf(feed, ctx, fired.tracking?.at ?? 0, now);
    for (const beat of beatsAt(run, index)) {
      if (fired[beat] !== undefined) continue;
      const card = run.cards.find((id) => CARD_BEATS[id] === beat) ?? null;
      const n =
        card === null
          ? ""
          : `${run.cards.indexOf(card) + 1}/${run.cards.length}`;
      fired[beat] = {
        at: now,
        face: card === null ? null : faceOf(card, feed, ctx, n),
        hud: liveHud,
      };
    }
    setTrack({
      ...track,
      index,
      fired,
      arrivals: { ...track.arrivals, [index]: track.arrivals[index] ?? now },
    });
  }

  // A real fake is stamped once you have watched it a little.
  const exhibit = exhibitOf(feed.current.video);
  if (
    live &&
    exhibit !== null &&
    feed.current.watchMs >= STAMP_AFTER_MS &&
    !track.stamped.includes(exhibit.video.id)
  ) {
    setTrack({ ...track, stamped: [...track.stamped, exhibit.video.id] });
  }

  // The card face up now, if any. YOU waits for a click.
  const showing =
    run.cards
      .map((id) => ({ id, fired: track.fired[CARD_BEATS[id]] }))
      .find(
        ({ id, fired }) =>
          fired !== undefined &&
          fired.face !== null &&
          !track.dismissed.includes(id) &&
          (id === "you" || now - fired.at < DEAL_MS),
      ) ?? null;
  const dealt: CardFace[] = run.cards.flatMap((id) => {
    const face = track.fired[CARD_BEATS[id]]?.face;
    return face ? [face] : [];
  });

  const hud =
    showing?.fired !== undefined
      ? showing.fired.hud
      : hudOf(feed, ctx, track.fired.tracking?.at ?? 0, now);

  // Paper tags and chips that drop into the room for a moment.
  const tags: RoomTag[] = [];
  const tag = (beat: BeatId, text: string, tone: RoomTag["tone"]): void => {
    const fired = track.fired[beat];
    if (fired !== undefined && now - fired.at < TAG_MS) {
      tags.push({ key: beat, text, tone, at: fired.at });
    }
  };
  const age = ageOf(feed);
  tag("test", "SKIPPED IN 1S −2", "chip-red");
  tag("named", `AGE ${age.value} · SURE`, "paper");
  const recent = seenOf(feed).slice(-10);
  const oneTopic = recent.filter(
    ({ item }) => rungOf(item.video) !== null || exhibitOf(item.video) !== null,
  ).length;
  tag("deeper", `${oneTopic} / 10 · SEARCHED 0`, "dark-red");

  // The room.
  const seen = seenOf(feed);
  const darkness = ended ? 1 : darknessOf(run, Math.max(maxIndex, index), push);
  const sure = feed.traits.filter((trait) => trait.confidence >= SURE).length;
  const flyers: RoomState["flyers"] = [];
  for (const { item } of seen) {
    if (item.auction !== null) flyers.push("ad");
    const rung = rungOf(item.video);
    if ((rung !== null && rung.level >= 3) || exhibitOf(item.video) !== null) {
      flyers.push("red");
    }
  }
  const deep = reached(run, "deeper", index);
  const tallyRed = seen.map(
    ({ item }) =>
      deep && (rungOf(item.video) !== null || exhibitOf(item.video) !== null),
  );
  const plaques =
    side === null || push < 0
      ? []
      : LADDERS[side].rungs.slice(0, push + 1).map((rung) => rung.label);
  const leave = run.beats.leave;
  const leaveAt = leave === null ? undefined : track.arrivals[leave];
  const rescueAt = leave === null ? undefined : track.arrivals[leave + 1];
  const testAt = track.fired.test?.at;
  let fire: RoomState["fire"] = { kind: "normal", since: 0 };
  if (leave !== null && index === leave && leaveAt !== undefined) {
    fire = { kind: "ember", since: leaveAt };
  } else if (rescueAt !== undefined && now - rescueAt < 3000) {
    fire = { kind: "roar", since: rescueAt };
  } else if (testAt !== undefined && now - testAt < 2500) {
    fire = { kind: "flare", since: testAt };
  }
  const steerAt = run.beats.steer;
  const steering = steerAt !== null && index >= steerAt;
  const steerSince = steerAt === null ? undefined : track.fired.steer?.at;
  const caseCount = run.cases.length;
  const caseIndex =
    steering && steerSince !== undefined
      ? run.cases[Math.floor((now - steerSince) / CASE_MS) % caseCount]
      : null;
  const room: RoomState = {
    darkness,
    doorStep: reached(run, "named", index) ? Math.max(1, doorStepOf(sure)) : 0,
    flyers,
    tallyRed,
    plaques,
    scale: side === null ? null : side === "right" ? 1 : -1,
    eyes: reached(run, "you", index) || ended,
    figures: steering ? Math.min(7, 2 + index - (steerAt ?? 0)) : 0,
    locks: steering ? Math.min(7, 2 + index - (steerAt ?? 0)) : 0,
    candle: reached(run, "you", index) || ended,
    fire,
    coldSince: leaveAt ?? 0,
    cold: leave !== null && index === leave,
    caseIndex: ended ? null : caseIndex,
  };

  const exhibitState: ExhibitState | null =
    exhibit === null
      ? null
      : {
          exhibit,
          number:
            run.script
              .filter((slot) => slot.kind === "exhibit")
              .findIndex(
                (slot) => slot.kind === "exhibit" && slot.id === exhibit.id,
              ) + 1,
          total: run.script.filter((slot) => slot.kind === "exhibit").length,
          stamped: track.stamped.includes(exhibit.video.id),
          watchedSec: Math.round(feed.current.watchMs / 1000),
        };

  // A card face up holds the video and the clock.
  const holding = showing !== null;
  const { hold, end } = feed;
  useEffect(() => {
    hold(waiting || holding);
  }, [waiting, holding, hold]);

  // Swiping past the last video ends the run: the phone dies.
  const over = index >= run.videos;
  useEffect(() => {
    if (over && !ended) end();
  }, [over, ended, end]);

  // A video you just watch moves on by itself after a while.
  const watchedMs = feed.current.watchMs;
  const tooLong =
    live && !holding && feed.playing && watchedMs >= run.maxVideoSec * 1000;
  useEffect(() => {
    if (!tooLong) return;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
  }, [tooLong, index]);

  const kept = allImpressions(feed).filter(
    (impression) => impression.source === "rescue",
  ).length;
  const burned = feed.topicScores.filter((s) => s.score < 0).length;
  const finals: CardFace[] = run.cards.map((id, i) =>
    finalFaceOf(id, feed, ctx, `${i + 1}/${run.cards.length}`, {
      kept: Math.max(kept, 1),
      burned,
      stamped: track.stamped.length,
    }),
  );

  return {
    now,
    run,
    hud,
    room,
    tags,
    dealt,
    showing: showing?.fired?.face ?? null,
    showingAt: showing?.fired?.at ?? 0,
    stackLeft: run.cards.length - dealt.length,
    exhibit: exhibitState,
    fakesStamped: track.stamped.length,
    fakesTotal: run.script.filter((slot) => slot.kind === "exhibit").length,
    finals,
    co2: co2Grams(feed.sessionMs),
    fired: track.fired,
    dismiss: () => {
      if (showing !== null) {
        setTrack({ ...track, dismissed: [...track.dismissed, showing.id] });
      }
    },
  };
}

export { CASE_FILES, EXHIBITS };
