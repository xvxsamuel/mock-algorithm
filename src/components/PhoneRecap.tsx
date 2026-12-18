import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { clockText } from "../algorithm/story";
import { TOP_TIER } from "../algorithm/storyline";
import { CATEGORY_COLORS, type Category } from "../data/categories";
import { MINUTES_PER_DAY } from "../data/experiments";
import type { FeedController } from "../hooks/useFeed";
import {
  NOT_KNOWN,
  shownTopics,
  topicLabel,
  type RoomMarkAnchor,
  type StoryState,
} from "../hooks/useStory";
import PixelIcon, { type PixelIconName } from "./PixelIcon";
import "./PhoneRecap.css";

/** The dark glass holds this long before it answers to anything: a swipe
    that was meant for the last video must not take your reflection away. */
const HOLD_MS = 2600;
/** Left alone, the dark glass stays this long, then each card this long.
    Once you swipe for yourself it only moves when you do. */
const MIRROR_MS = 9000;
const CARD_MS = 7500;
/** A mouse that moves this far while pressed, in page pixels, is swiping. */
const DRAG_START_PX = 8;
/** Dragging this share of a card moves to the next one when you let go. */
const SWIPE_SHARE = 0.18;
/** How long a swipe may take to land before the cards snap again anyway. */
const LAND_MS = 800;
/** Whole days of a year at the study's daily average. */
const YEAR_DAYS = Math.round((MINUTES_PER_DAY * 365) / (24 * 60));
/** The year as squares, a day each: this many to a row. */
const YEAR_COLUMNS = 23;
/** How wide a card's writing may be, in the phone's own pixels, and how
    wide one letter of the pixel type is for its size. */
const CARD_WIDTH = 280;
const LETTER = 0.64;

const INK = "#050302";
const CREAM = "#f6eedc";
const RED = "#fe2c55";
const CYAN = "#25f4ee";
const GOLD = "#f4c35a";

/** What the phone is showing at the end, for the room around it. */
export type RecapShown = {
  /** 0 is the dark glass with your reflection in it. */
  index: number;
  /** The thing in the room this card's number comes from, if any. */
  anchor: RoomMarkAnchor | null;
  tone: "cyan" | "red";
  /** The light the screen throws, like "#fe2c55". */
  glow: string;
};

type Card = {
  key: string;
  anchor: RoomMarkAnchor | null;
  tone: "cyan" | "red";
  /** The card's own colour, what is written on it, and its one accent. */
  bg: string;
  fg: string;
  accent: string;
  glow: string;
  icon: PixelIconName;
  kicker: string;
  /** Beside the kicker: a step or a count. */
  plate?: string;
  big: string;
  /** How the big line is set: a number as big as fits on one line, a word
      or two as big as its longest word allows, a sentence smaller. */
  set: "number" | "words" | "sentence";
  art?: () => ReactNode;
  line?: string;
};

type Drag = {
  pointer: number;
  from: number;
  startY: number;
  startTop: number;
  /** Deck pixels per page pixel: the phone in the hut is scaled. */
  scale: number;
  swiping: boolean;
};

function percent(value: number): string {
  return `${Math.round(Math.min(Math.max(value, 0), 1) * 100)}%`;
}

/** Whether dark or light writing reads better on a colour like "#ff8a00". */
function writingOn(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const light =
    0.299 * ((value >> 16) & 255) +
    0.587 * ((value >> 8) & 255) +
    0.114 * (value & 255);
  return light > 140 ? INK : CREAM;
}

/** The size the big line is set at, so that it never breaks a word. */
function bigSize(card: Card): number {
  if (card.set === "sentence") return 36;
  const letters =
    card.set === "number"
      ? card.big.length
      : Math.max(...card.big.split(" ").map((word) => word.length));
  const fits = Math.floor(CARD_WIDTH / (Math.max(letters, 1) * LETTER));
  return Math.min(fits, card.set === "number" ? 104 : 62);
}

function scrollToCard(
  element: HTMLElement | null,
  index: number,
  last: number,
): void {
  if (!element) return;
  const to = Math.min(Math.max(index, 0), last);
  element.scrollTo({ top: to * element.clientHeight, behavior: "smooth" });
}

/** A marker on a line between two ends. */
function Scale({
  value,
  from,
  to,
}: {
  value: number;
  from: string;
  to: string;
}) {
  return (
    <div className="recap-scale" aria-hidden="true">
      <span>
        <i style={{ left: percent(value) }} />
      </span>
      <small>{from}</small>
      <small>{to}</small>
    </div>
  );
}

/** The cards, in the order they are swiped through. */
function cardsOf(feed: FeedController, story: StoryState): Card[] {
  const { telemetry } = feed;
  const { persona } = telemetry;
  const cards: Card[] = [];

  // Who the feed made of you.
  const calm = persona.id === "skeptic";
  cards.push({
    key: "became",
    anchor: null,
    tone: calm ? "cyan" : "red",
    bg: calm ? CYAN : RED,
    fg: INK,
    accent: INK,
    glow: calm ? CYAN : RED,
    icon: "user",
    kicker: "YOU BECAME",
    big: persona.name,
    set: "words",
    art: () => (
      <dl className="recap-rows">
        {persona.why.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    ),
    line: persona.line,
  });

  // What you gave it: your time, a video at a time.
  const seen = [...feed.history.map((entry) => entry.impression), feed.current];
  cards.push({
    key: "time",
    anchor: "clock",
    tone: "cyan",
    bg: CREAM,
    fg: INK,
    accent: RED,
    glow: "#d8cfbb",
    icon: "eye",
    kicker: "YOU GAVE",
    plate: "MIN:SEC",
    big: clockText(feed.sessionMs),
    set: "number",
    art: () => (
      <ol
        className="recap-tiles"
        style={{
          gridTemplateColumns: `repeat(${
            seen.length > 40 ? 12 : seen.length > 18 ? 8 : 6
          }, 1fr)`,
        }}
        aria-hidden="true"
      >
        {seen.map((impression, i) => (
          <li
            key={impression.index}
            className={impression.source === "ad" ? "is-ad" : undefined}
            style={{
              background: CATEGORY_COLORS[impression.video.category][0],
              animationDelay: `${300 + i * 28}ms`,
            }}
          >
            {impression.source === "ad" ? "€" : null}
          </li>
        ))}
      </ol>
    ),
    line: `${seen.length} videos. You picked none of them.`,
  });

  // What it worked out you stay for, and how far down that went.
  const topics = feed.topicScores.filter((topic) => topic.name !== "news");
  // With no favourite found, the topic it showed most is still true.
  const top: Category =
    telemetry.topTopic ??
    shownTopics(feed.items.slice(0, feed.activeIndex + 1))[0]?.[0] ??
    "comedy";
  const best = Math.max(topics[0]?.score ?? 0, 0.001);
  const laneBg = CATEGORY_COLORS[top][0];
  cards.push({
    key: "lane",
    anchor: "tally",
    tone: "cyan",
    bg: laneBg,
    fg: writingOn(laneBg),
    accent: writingOn(laneBg),
    glow: laneBg,
    icon: top,
    kicker: "IT FED YOU",
    big: topicLabel(top),
    set: "words",
    art: () => (
      <ul className="recap-bars" aria-hidden="true">
        {topics.slice(0, 3).map((topic, i) => (
          <li key={topic.name}>
            <PixelIcon name={topic.name} size={26} />
            <span>{topicLabel(topic.name)}</span>
            <i>
              <i
                style={{
                  width: percent(Math.max(topic.score / best, 0.06)),
                  animationDelay: `${300 + i * 140}ms`,
                }}
              />
            </i>
          </li>
        ))}
      </ul>
    ),
    line: "The longer you stayed on a topic, the more of it you got.",
  });

  // The rabbit hole: the same board the TV held out, on your own screen.
  const hole = story.descent;
  const lead = telemetry.story;
  const down = hole.tone === "red";
  const stairs =
    hole.chart?.kind === "steps"
      ? { count: 5, held: hole.chart.level }
      : down && lead !== null
        ? { count: TOP_TIER + 1, held: lead.held }
        : null;
  cards.push({
    key: "hole",
    anchor: "tv",
    tone: hole.tone,
    bg: down ? "#1d070d" : "#06201f",
    fg: CREAM,
    accent: down ? RED : CYAN,
    glow: down ? "#a0182f" : "#157f7b",
    icon: "stairs",
    kicker: "RABBIT HOLE",
    plate: hole.endPlate,
    big: hole.value,
    set: "sentence",
    art:
      stairs === null
        ? undefined
        : () => (
            <ol className="recap-stairs" aria-hidden="true">
              {Array.from({ length: stairs.count }, (_, i) => (
                <li
                  key={i}
                  className={i <= stairs.held ? "is-held" : undefined}
                  style={
                    {
                      "--step": i,
                      animationDelay: `${300 + i * 150}ms`,
                    } as CSSProperties
                  }
                />
              ))}
            </ol>
          ),
    line:
      hole.line ??
      "One step at a time, each a little further than the one before.",
  });

  // What it keeps of you.
  const easy = telemetry.persuadability >= 0.45;
  const known = story.profile.slots.filter(
    (slot) =>
      slot.open &&
      slot.value !== NOT_KNOWN &&
      ["age", "attention", "mood", "side"].includes(slot.key),
  );
  cards.push({
    key: "file",
    anchor: "window",
    tone: easy ? "red" : "cyan",
    bg: CYAN,
    fg: INK,
    accent: easy ? "#c2002b" : INK,
    glow: CYAN,
    icon: "target",
    kicker: "YOUR FILE",
    plate: `${feed.counters.dataPoints.toLocaleString("en")} NOTES`,
    big: `${percent(story.profile.confidence)} KNOWN`,
    set: "words",
    art: () => (
      <>
        <ul className="recap-chips">
          {known.map((slot) => (
            <li key={slot.key}>
              <small>{slot.label}</small>
              {slot.value}
            </li>
          ))}
        </ul>
        <p className="recap-sub">
          EASY TO PUSH <b>{percent(telemetry.persuadability)}</b>
        </p>
        <Scale value={telemetry.persuadability} from="STUBBORN" to="EASY" />
      </>
    ),
    line: "Guessed from what you watched, skipped and came back to.",
  });

  // What you were sold for.
  const ads = feed.market.sales.filter((sale) => sale.kind === "ad");
  const held = telemetry.metrics.adHeldCount;
  cards.push({
    key: "sold",
    anchor: "door",
    tone: "red",
    bg: GOLD,
    fg: INK,
    accent: INK,
    glow: GOLD,
    icon: "coin",
    kicker: "SOLD",
    plate: ads.length === 1 ? "1 AD" : `${ads.length} ADS`,
    big: `€${feed.market.earned.toFixed(3)}`,
    set: "number",
    art:
      ads.length === 0
        ? undefined
        : () => (
            <ol className="recap-coins" aria-hidden="true">
              {ads.slice(0, 12).map((sale, i) => (
                <li
                  key={i}
                  className={i < held ? "is-held" : undefined}
                  style={{ animationDelay: `${300 + i * 110}ms` }}
                  title={sale.brand}
                >
                  €
                </li>
              ))}
            </ol>
          ),
    line:
      ads.length === 0
        ? "No ad was shown in your session."
        : `What advertisers paid to reach you. ${
            held > 0
              ? "The filled coins are ads you stayed on."
              : "What it knows about you sets the price."
          }`,
  });

  // And what it adds up to.
  cards.push({
    key: "year",
    anchor: null,
    tone: "red",
    bg: INK,
    fg: CREAM,
    accent: RED,
    glow: "#5a1020",
    icon: "loop",
    kicker: "A YEAR OF THIS",
    big: `${YEAR_DAYS} DAYS`,
    set: "number",
    art: () => (
      <ol
        className="recap-days"
        style={{ gridTemplateColumns: `repeat(${YEAR_COLUMNS}, 1fr)` }}
        aria-hidden="true"
      >
        {Array.from({ length: 365 }, (_, day) => (
          <li
            key={day}
            className={day < YEAR_DAYS ? "is-gone" : undefined}
            style={
              day < YEAR_DAYS
                ? { animationDelay: `${400 + day * 45}ms` }
                : undefined
            }
          />
        ))}
      </ol>
    ),
    line: `Whole days and nights, at ${MINUTES_PER_DAY} minutes a day: the average in a 2025 study.`,
  });

  return cards;
}

type PhoneRecapProps = {
  feed: FeedController;
  story: StoryState;
  /** Something else has your eye (a thing in the room): it waits. */
  paused: boolean;
  /** Told which card is on screen whenever that changes. */
  onShown: (shown: RecapShown) => void;
  /** Told how far the cards are scrolled, in cards. */
  onScrolled: (cards: number) => void;
  onRestart: () => void;
  onSources: () => void;
};

/**
 * The ending, on the phone itself. The screen is dead and you see yourself
 * in it; swipe, as you have been doing all along, and it lights up over
 * your reflection with what the feed made of your session, one number a
 * card. A tap moves on as well.
 */
function PhoneRecap({
  feed,
  story,
  paused,
  onShown,
  onScrolled,
  onRestart,
  onSources,
}: PhoneRecapProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  /** You have moved the cards yourself: they stop moving on their own. */
  const [own, setOwn] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** The dark glass has had its moment: it answers to you now. */
  const [ready, setReady] = useState(false);
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const cards = cardsOf(feed, story);
  const last = cards.length;

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), HOLD_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (own || paused || index >= last) return;
    const timer = window.setTimeout(
      () => scrollToCard(scroller.current, index + 1, last),
      index === 0 ? MIRROR_MS : CARD_MS,
    );
    return () => window.clearTimeout(timer);
  }, [own, paused, index, last]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      if (!ready) return;
      setOwn(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      scrollToCard(scroller.current, index + step, last);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, last, ready]);

  function handleScroll() {
    const element = scroller.current;
    if (!element || element.clientHeight === 0) return;
    const at = element.scrollTop / element.clientHeight;
    onScrolled(at);
    const now = Math.min(Math.max(Math.round(at), 0), last);
    if (now === index) return;
    setIndex(now);
    const card = now === 0 ? null : cards[now - 1];
    onShown({
      index: now,
      anchor: card?.anchor ?? null,
      tone: card?.tone ?? "cyan",
      glow: card?.glow ?? INK,
    });
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    swallowClick.current = false;
    if (!ready || event.pointerType !== "mouse" || event.button !== 0) return;
    const element = event.currentTarget;
    const height = element.getBoundingClientRect().height;
    drag.current = {
      pointer: event.pointerId,
      from: Math.round(element.scrollTop / element.clientHeight),
      startY: event.clientY,
      startTop: element.scrollTop,
      scale: height > 0 ? element.clientHeight / height : 1,
      swiping: false,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const press = drag.current;
    if (press === null || press.pointer !== event.pointerId) return;
    const moved = event.clientY - press.startY;
    if (!press.swiping) {
      if (Math.abs(moved) < DRAG_START_PX) return;
      press.swiping = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setOwn(true);
      setDragging(true);
    }
    event.currentTarget.scrollTop = press.startTop - moved * press.scale;
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const press = drag.current;
    if (press === null || press.pointer !== event.pointerId) return;
    drag.current = null;
    if (!press.swiping) return;
    swallowClick.current = true;
    const element = event.currentTarget;
    const travel =
      ((press.startY - event.clientY) * press.scale) / element.clientHeight;
    const target =
      travel > SWIPE_SHARE
        ? press.from + 1
        : travel < -SWIPE_SHARE
          ? press.from - 1
          : press.from;
    // Snapping stays off until the cards land, so it cannot pull them back
    // half way.
    const land = () => {
      window.clearTimeout(fallback);
      element.removeEventListener("scrollend", land);
      setDragging(false);
    };
    const fallback = window.setTimeout(land, LAND_MS);
    element.addEventListener("scrollend", land);
    scrollToCard(element, target, last);
  }

  // A tap anywhere but on a button moves on, like a story.
  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    if (event.target instanceof Element && event.target.closest("button")) {
      return;
    }
    if (!ready) return;
    setOwn(true);
    scrollToCard(scroller.current, index + 1, last);
  }

  return (
    <div
      className={index === 0 ? "recap" : "recap is-lit"}
      role="region"
      aria-label="Your session, a card at a time"
    >
      <div
        className={[
          "recap-scroll",
          dragging ? "is-dragging" : "",
          ready ? "" : "is-held",
        ]
          .filter(Boolean)
          .join(" ")}
        ref={scroller}
        onScroll={handleScroll}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={handleClick}
        onWheel={() => setOwn(true)}
        onTouchStart={() => setOwn(true)}
        onDragStart={(event) => event.preventDefault()}
      >
        {/* The dark glass: your reflection shows through this one. */}
        <section className="recap-slot recap-mirror">
          <p className="recap-hint">
            <PixelIcon name="swipe" size={40} />
            <span>SWIPE UP</span>
          </p>
        </section>
        {cards.map((card, i) => {
          const on = index === i + 1;
          return (
            <section
              key={card.key}
              className={on ? "recap-slot is-on" : "recap-slot"}
              aria-label={`${card.kicker}: ${card.big}`}
            >
              <div
                className={`recap-card is-${card.key}`}
                style={
                  {
                    "--recap-bg": card.bg,
                    "--recap-fg": card.fg,
                    "--recap-accent": card.accent,
                  } as CSSProperties
                }
              >
                <p className="recap-kicker">
                  <PixelIcon name={card.icon} size={26} />
                  <span>{card.kicker}</span>
                  {card.plate && <small>{card.plate}</small>}
                </p>
                <strong
                  className="recap-big"
                  style={{ fontSize: bigSize(card) }}
                >
                  {card.big}
                </strong>
                {card.art && <div className="recap-art">{card.art()}</div>}
                {card.line && <p className="recap-line">{card.line}</p>}
                {i === cards.length - 1 && (
                  <div className="recap-actions">
                    <button type="button" onClick={onRestart}>
                      START AGAIN
                    </button>
                    <button
                      type="button"
                      className="is-quiet"
                      onClick={onSources}
                    >
                      SOURCES
                    </button>
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <ol className="recap-pips" aria-hidden="true">
        {Array.from({ length: last + 1 }, (_, i) => (
          <li key={i} className={i === index ? "is-on" : undefined} />
        ))}
      </ol>
    </div>
  );
}

export default PhoneRecap;
