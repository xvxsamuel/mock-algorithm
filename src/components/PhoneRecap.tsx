import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { recapOf, splitSeconds } from "../algorithm/recap";
import type { PersonaId } from "../algorithm/reflection";
import { QUICK_SKIP_MS } from "../algorithm/signals";
import { PORTRAITS } from "../data/portraits";
import type { FeedController } from "../hooks/useFeed";
import { topicLabel } from "../hooks/useStory";
import PixelIcon, { type PixelIconName } from "./PixelIcon";
import "./PhoneRecap.css";

/** The dark glass holds this long before it answers to anything: a swipe
    that was meant for the last video must not take your reflection away. */
const HOLD_MS = 2600;
/** Left alone, the dark glass stays this long, then each card this long.
    Once you swipe for yourself it only moves when you do. */
const MIRROR_MS = 9000;
const CARD_MS = 6000;
/** A mouse that moves this far while pressed, in page pixels, is swiping. */
const DRAG_START_PX = 8;
/** Dragging this share of a card moves to the next one when you let go. */
const SWIPE_SHARE = 0.18;
/** How long a swipe may take to land before the cards snap again anyway. */
const LAND_MS = 800;

const INK = "#050302";
const RED = "#ff886e";
const CYAN = "#78eada";
const GOLD = "#ffd083";

/** What the phone is showing at the end, for the room around it. */
export type RecapShown = {
  /** 0 is the dark glass with your reflection in it. */
  index: number;
  /** The light the screen throws, like "#fe2c55". */
  glow: string;
};

type Card = Omit<RecapShown, "index"> & {
  key: string;
  accent: string;
  icon: PixelIconName;
  kicker: string;
  big: string;
  detail?: string;
  art?: ReactNode;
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

function scrollToCard(
  element: HTMLElement | null,
  index: number,
  last: number,
): void {
  if (!element) return;
  const to = Math.min(Math.max(index, 0), last);
  element.scrollTo({ top: to * element.clientHeight, behavior: "smooth" });
}

/** A gap in watch time smaller than this is a draw. */
const EVEN_MS = 800;

/** Keep the same units on every screen, including very short plays. */
function duration(seconds: number, ms: number): string {
  if (ms > 0 && seconds === 0) return "<1s";
  return seconds < 60
    ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function count(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

type Recap = ReturnType<typeof recapOf>;

/** Explain one signal used for the match, without assigning a motive. */
function matchLine(id: PersonaId): string {
  switch (id) {
    case "skimmer":
      return "The feed tracked how quickly you skipped videos.";
    case "regular":
      return "The feed tracked which topics you spent the most time on.";
    case "moth":
      return "The feed counted replays, pauses and videos you returned to.";
    case "customer":
      return "The feed compared how much of each ad and video you watched.";
    case "firebrand":
      return "The feed tracked how long you watched intense or political videos.";
    case "skeptic":
      return "The feed tracked which ads and political videos you skipped.";
    case "hermit":
      return "The feed tracked how much of each video you watched.";
  }
}

function TopicBars({ stats, seconds }: { stats: Recap; seconds: number }) {
  const bars = stats.topics.slice(0, 3).map(({ topic, ms }) => ({
    label: topicLabel(topic),
    ms,
  }));
  const rest = stats.topics.slice(3).reduce((sum, item) => sum + item.ms, 0);
  if (rest) bars.push({ label: "OTHER TOPICS", ms: rest });
  const times = splitSeconds(
    bars.map((bar) => bar.ms),
    seconds,
  );
  return (
    <ol className="recap-bars">
      {bars.map(({ label, ms }, i) => (
        <li key={label}>
          <span>{label}</span>
          <b>{duration(times[i], ms)}</b>
          <div className="recap-track" aria-hidden="true">
            <i style={{ width: `${(ms / stats.videoMs) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function FeedStrip({ label, picks }: { label: string; picks: boolean[] }) {
  return (
    <div className="recap-strip">
      <span>{label}</span>
      <b>
        {picks.filter(Boolean).length} of {picks.length}
      </b>
      <div aria-hidden="true">
        {picks.map((match, i) => (
          <i key={i} className={match ? "is-match" : undefined} />
        ))}
      </div>
    </div>
  );
}

function cardsOf(
  feed: FeedController,
  persona: PersonaId,
  preview: boolean,
): Card[] {
  const stats = recapOf(
    preview
      ? []
      : [...feed.history.map(({ impression }) => impression), feed.current],
  );
  const { videos, videoMs, quick, exits, ads, adMs, comparison } = stats;
  const sessionMs = preview ? 0 : feed.sessionMs;
  const sessionSeconds = Math.round(sessionMs / 1000);
  const pausedMs = Math.max(0, sessionMs - videoMs - adMs);
  const [videoSeconds, adSeconds, pausedSeconds] = splitSeconds(
    [videoMs, adMs, pausedMs],
    sessionSeconds,
  );
  const name = PORTRAITS[persona].name.toUpperCase();
  const cards: Card[] = [
    {
      key: "match",
      accent: CYAN,
      glow: "#33474e",
      icon: "user",
      kicker: "YOUR REFLECTION",
      big: name,
      line: preview ? undefined : matchLine(persona),
    },
  ];

  if (videoMs > 0) {
    cards.push({
      key: "topics",
      accent: CYAN,
      glow: "#36928f",
      icon: "play",
      kicker: "WATCH TIME",
      big: duration(videoSeconds, videoMs),
      detail: `across ${count(videos, "video play")}`,
      art: <TopicBars stats={stats} seconds={videoSeconds} />,
      line: "Replays count. Ads and pauses are separate.",
    });
  }

  if (comparison) {
    const { topic, first, last } = comparison;
    const change = last.filter(Boolean).length - first.filter(Boolean).length;
    const trend =
      change === 0 ? "just as often" : change > 0 ? "more often" : "less often";
    cards.push({
      key: "mix",
      accent: "#a1c6ff",
      glow: "#526fa1",
      icon: topic,
      kicker: "IN YOUR FEED",
      big: topicLabel(topic),
      detail: "Your most watched topic",
      art: (
        <>
          <FeedStrip label="AT THE START" picks={first} />
          <FeedStrip label="AT THE END" picks={last} />
        </>
      ),
      line: `The feed showed this topic ${trend} near the end.`,
    });
  }

  if (exits > 0) {
    const seconds = QUICK_SKIP_MS / 1000;
    cards.push({
      key: "skips",
      accent: RED,
      glow: "#a7483c",
      icon: "swipe",
      kicker: "QUICK SKIPS",
      big: `${quick}`,
      detail: `${quick === 1 ? "video" : "videos"} skipped in under ${seconds} seconds`,
      art: (
        <div className="recap-split">
          <small>WHEN YOU SWITCHED VIDEOS</small>
          <div className="recap-track" aria-hidden="true">
            <i style={{ width: `${(quick / exits) * 100}%` }} />
          </div>
          <span>
            Under {seconds}s <b>{quick}</b>
          </span>
          <span>
            {seconds}s or more <b>{exits - quick}</b>
          </span>
        </div>
      ),
      line: "A quick skip tells the feed to show less of that topic.",
    });
  }

  const { calm, heated } = stats.heat;
  const plays = calm.plays + heated.plays;
  if (plays > 0) {
    const calmMs = calm.plays > 0 ? calm.ms / calm.plays : 0;
    const heatedMs = heated.plays > 0 ? heated.ms / heated.plays : 0;
    const both = calm.plays > 0 && heated.plays > 0;
    const gap = heatedMs - calmMs;
    const winner = !both
      ? null
      : Math.abs(gap) < EVEN_MS
        ? "even"
        : gap > 0
          ? "heated"
          : "calm";
    const longest = Math.max(calmMs, heatedMs, 1);
    const hot = winner === "heated" || heated.plays * 3 >= plays;
    cards.push({
      key: "heat",
      accent: hot ? RED : CYAN,
      glow: hot ? "#a7483c" : "#33474e",
      icon: "target",
      kicker: "CALM OR HEATED",
      big: `${heated.plays} of ${plays}`,
      detail: `${plays === 1 ? "video was" : "videos were"} heated`,
      art: both ? (
        <ol className="recap-bars">
          {(
            [
              ["CALM VIDEOS", calmMs],
              ["HEATED VIDEOS", heatedMs],
            ] as const
          ).map(([label, ms]) => (
            <li key={label}>
              <span>{label}</span>
              <b>{(ms / 1000).toFixed(1)}s each</b>
              <div className="recap-track" aria-hidden="true">
                <i style={{ width: `${(ms / longest) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      ) : undefined,
      line:
        winner === "heated"
          ? "Heated videos kept you longer, so you get more of them."
          : winner === "calm"
            ? "Calm videos kept you longer, so you get more of them."
            : winner === "even"
              ? "Both kinds kept you about as long."
              : "The feed shows more of whichever kind keeps you longer.",
    });
  }

  if (ads > 0) {
    cards.push({
      key: "ads",
      accent: GOLD,
      glow: "#b27838",
      icon: "coin",
      kicker: "AD TIME",
      big: duration(adSeconds, adMs),
      detail: `across ${count(ads, "ad play")}`,
      art: (
        <div className="recap-receipt">
          <div>SIMULATED AD BIDS</div>
          <b>€{feed.market.earned.toFixed(4)}</b>
          <i aria-hidden="true" />
        </div>
      ),
      line: "The simulation gives each ad slot to the highest bidder.",
    });
  }

  cards.push({
    key: "summary",
    accent: CYAN,
    glow: "#527e8c",
    icon: "eye",
    kicker: "YOUR SESSION",
    big: duration(sessionSeconds, sessionMs),
    detail: "Time in the feed",
    art: (
      <dl className="recap-rows">
        <div>
          <dt>Video plays</dt>
          <dd>{videos}</dd>
        </div>
        <div>
          <dt>Video time</dt>
          <dd>{duration(videoSeconds, videoMs)}</dd>
        </div>
        {exits > 0 && (
          <div>
            <dt>Quick skips</dt>
            <dd>{quick}</dd>
          </div>
        )}
        <div>
          <dt>Ad time</dt>
          <dd>{duration(adSeconds, adMs)}</dd>
        </div>
        {pausedSeconds > 0 && (
          <div>
            <dt>Paused</dt>
            <dd>{duration(pausedSeconds, pausedMs)}</dd>
          </div>
        )}
      </dl>
    ),
  });
  return cards;
}

// Preserve the remaining reading time across a pause, even on two
// consecutive cards with the same duration.
function useCardTimer(
  duration: number,
  paused: boolean,
  advance: () => void,
  index = 0,
) {
  const remaining = useRef(duration);
  const onFinish = useRef(advance);
  useEffect(() => {
    onFinish.current = advance;
  });
  useEffect(() => {
    remaining.current = duration;
  }, [duration, index]);
  useEffect(() => {
    if (paused) return;
    const start = performance.now();
    const timer = window.setTimeout(
      () => onFinish.current(),
      remaining.current,
    );
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(
        0,
        remaining.current - (performance.now() - start),
      );
    };
  }, [duration, paused, index]);
}

type PhoneRecapProps = {
  feed: FeedController;
  persona: PersonaId;
  preview: boolean;
  /** Something else has your eye (a thing in the room): it waits. */
  paused: boolean;
  menuOpen: boolean;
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
  persona,
  preview,
  paused,
  menuOpen,
  onShown,
  onScrolled,
  onRestart,
  onSources,
}: PhoneRecapProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  /** The furthest card so far. Its bars grow once and then stay. */
  const [seen, setSeen] = useState(0);
  /** You have moved the cards yourself: they stop moving on their own. */
  const [own, setOwn] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** The dark glass has had its moment: it answers to you now. */
  const [ready, setReady] = useState(false);
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const cards = cardsOf(feed, persona, preview);
  const last = cards.length;

  useCardTimer(HOLD_MS, menuOpen || ready, () => setReady(true));
  useCardTimer(
    index === 0 ? MIRROR_MS : CARD_MS,
    menuOpen || own || paused || index >= last,
    () => scrollToCard(scroller.current, index + 1, last),
    index,
  );

  useEffect(() => {
    const element = scroller.current;
    if (menuOpen && element) {
      element.scrollTo({
        top: index * element.clientHeight,
        behavior: "instant",
      });
    }
  }, [menuOpen, index]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (menuOpen) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      if (!ready || (paused && !preview)) return;
      setOwn(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      scrollToCard(scroller.current, index + step, last);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, last, ready, paused, preview, menuOpen]);

  function handleScroll() {
    if (menuOpen) return;
    const element = scroller.current;
    if (!element || element.clientHeight === 0) return;
    const at = element.scrollTop / element.clientHeight;
    onScrolled(at);
    const now = Math.min(Math.max(Math.round(at), 0), last);
    if (now === index) return;
    setIndex(now);
    setSeen((furthest) => Math.max(furthest, now));
    const card = now === 0 ? null : cards[now - 1];
    onShown({
      index: now,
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
          return (
            <section
              key={card.key}
              className={seen > i ? "recap-slot is-seen" : "recap-slot"}
              aria-label={`${card.kicker}: ${card.big}`}
            >
              <div
                className={`recap-card is-${card.key}`}
                style={
                  {
                    "--recap-accent": card.accent,
                  } as CSSProperties
                }
              >
                <p className="recap-kicker">
                  <PixelIcon name={card.icon} size={26} />
                  <span>{card.kicker}</span>
                </p>
                <div className="recap-headline">
                  <strong className="recap-big">{card.big}</strong>
                  {card.detail && <p>{card.detail}</p>}
                </div>
                {card.art && <div className="recap-art">{card.art}</div>}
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
        {cards.map(({ key }, i) => (
          <li
            key={key}
            className={
              i + 1 === index ? "is-on" : i < index ? "is-past" : undefined
            }
          />
        ))}
      </ol>
    </div>
  );
}

export default PhoneRecap;
