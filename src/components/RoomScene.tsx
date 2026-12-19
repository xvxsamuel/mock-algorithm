import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import type { ReflectionState } from "../algorithm/reflection";
import {
  DEMO,
  EXHIBITION,
  isKioskMode,
  runFor,
  type Run,
} from "../algorithm/story";
import { CATEGORY_COLORS } from "../data/categories";
import { PORTRAITS } from "../data/portraits";
import {
  gainOf,
  getVolume,
  pauseSound,
  setVolume,
  unlockSound,
} from "../hooks/sound";
import { usePopup } from "../hooks/usePopup";
import { useFeed } from "../hooks/useFeed";
import {
  useHutScene,
  type Look,
  type PhoneProjection,
} from "../hooks/useHutScene";
import { useMediaLibrary } from "../hooks/useMediaLibrary";
import { preloadPortraits, usePortraitPreview } from "../hooks/usePortrait";
import {
  ROOM_MARK_ANCHORS,
  useStory,
  type Anchor,
  type RoomMarkAnchor,
} from "../hooks/useStory";
import { useStorySound } from "../hooks/useStorySound";
import { PHONE, PHONE_PIXELS } from "../scene/layout";
import { useBrightness } from "../hooks/useBrightness";
import { DEFAULT_BRIGHTNESS, displayGamma } from "../scene/brightness";
import LoadingScreen from "./LoadingScreen";
import MirrorEnd from "./MirrorEnd";
import PhoneFeed from "./PhoneFeed";
import PhoneRecap, { type RecapShown } from "./PhoneRecap";
import ReelFeedback from "./ReelFeedback";
import { coverOf, useReelFeedback } from "../hooks/useReelFeedback";
import ScanTag from "./ScanTag";
import ReflectionFace from "./ReflectionFace";
import RoomMenu from "./RoomMenu";
import ScanLayer from "./ScanLayer";
import ScanProfile from "./ScanProfile";
import SignalTicks from "./SignalTicks";
import WallPlaques from "./WallPlaques";
import "./RoomScene.css";
import "./Scan.css";

const ScreenshotMenu =
  import.meta.env.DEV && new URLSearchParams(location.search).has("shots")
    ? lazy(() => import("./ScreenshotMenu"))
    : null;

/** Degrees the view turns for each px you drag. */
const LOOK_SPEED = 0.12;
/** Minimum drag distance before pointer capture begins (protects object clicks). */
const DRAG_THRESHOLD_PX = 5;
/** Max time hovering a room object can pause the session clock (prevents deadlock). */
const MAX_HOVER_PAUSE_MS = 20_000;
/** Kiosk auto-reset timeout after MirrorEnd with no input. */
const KIOSK_RESET_MS = 90_000;
/** A hand leads you to one thing in the room for this long, after its
    board has gone back into it; at most this many times in a run, and never
    again once you have pointed at something yourself. */
const LEAD_MS = 14_000;
const MAX_LEADS = 3;
/** How long the marker highlights a change in the room. */
const STIR_MS = 1600;
/** When your profile joins the HUD after tracking starts. */
const HUD_FILE_MS = 2000;

/** The phone is laid out at this size; the hut shrinks it into your hand. */
const PHONE_WIDTH = (PHONE_PIXELS * PHONE.width) / PHONE.height;

/** The phone's screen gets the hut's look as well: this many shades of red,
    of green and of blue, with a pattern of dots to make up the ones
    between. The drawn cards take few; real clips a few more, so that faces
    and skin keep their shape and the video stays easy to watch. */
const SHADES = 8;
const REAL_SHADES = 12;

function stepsOf(shades: number): string {
  return Array.from({ length: shades }, (_, i) =>
    (i / (shades - 1)).toFixed(4),
  ).join(" ");
}

/** A real clip is brighter and cleaner than anything in the hut. Before its
    colours are rounded it is toned down to sit in the room: a little less
    colour, blacks lifted off pure black like a screen's, and a touch of the
    lamp's warmth. */
const REAL_TONE = [
  [0.95, 0.06, 0.01, 0, 0.025],
  [0.03, 0.93, 0.02, 0, 0.02],
  [0.02, 0.06, 0.84, 0, 0.015],
  [0, 0, 0, 1, 0],
]
  .map((row) => row.join(" "))
  .join(" ");

/** The classic 4x4 pattern of dots, the same one the hut is drawn with, as
    a small picture to tile over the screen. Each dot is a grey that says
    how soon it tips a colour over into the next shade up. */
const DOT_ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const DOTS = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4" shape-rendering="crispEdges">${DOT_ORDER.map(
    (order, i) => {
      // Not quite from black to white, so that black stays black and white
      // stays white however the browser rounds.
      const grey = Math.round(255 * (0.06 + (0.88 * (order + 0.5)) / 16));
      return `<rect x="${i % 4}" y="${Math.floor(i / 4)}" width="1" height="1" fill="rgb(${grey},${grey},${grey})"/>`;
    },
  ).join("")}</svg>`,
)}")`;

/** Safari works SVG filters out on the processor instead of the graphics
    card, over again for every frame in which something under them moves.
    On the phone something always moves, so there that is a lot of work for
    a small effect. In Safari (and every browser on an iPhone or iPad, which
    are Safari underneath) the screen is shown as it is. */
const SLOW_FILTERS =
  typeof navigator !== "undefined" && navigator.vendor.startsWith("Apple");

/** Comfortably framed from the couch: window on the left, shelf and clock
    above the phone, the CRT TV to the right, flyers creeping in below. */
const HOME_LOOK: Look = { yaw: 0, pitch: -18 };

function clampLook(look: Look): Look {
  return {
    yaw: Math.min(Math.max(look.yaw, -155), 155),
    pitch: Math.min(Math.max(look.pitch, -62), 42),
  };
}

/** What the hand that leads you to things in the room has done so far. */
type Cue = {
  /** The thing the board on screen hangs from, as of the last look. */
  last: Anchor | null;
  lead: RoomMarkAnchor | null;
  at: number;
  offers: number;
};

const NO_CUE: Cue = { last: null, lead: null, at: 0, offers: 0 };
const NOTHING: readonly RoomMarkAnchor[] = [];

/**
 * The feed from your own eyes, as one run start to finish (the
 * storyboard). You sit in a cabin on a sunny afternoon, holding the phone,
 * which is the real feed. As you scroll it maps you, names you, sells you
 * and pushes you, and the cabin darkens and turns on you. Hovering any
 * changed object in the room reveals its live algorithmic metric. When the
 * run is over the phone dies and you see yourself in it; swipe again and it
 * lights up with what the feed made of your session (PhoneRecap).
 */
function RoomScene() {
  // The full run or the shorter demo, from ?demo or the menu.
  const [run, setRun] = useState<Run>(() => runFor(window.location.search));
  const kiosk = useMemo(() => isKioskMode(window.location.search), []);
  const library = useMediaLibrary();
  // Real clips get more shades than the drawn cards.
  const realMedia = library.attached > 0;
  const shades = realMedia ? REAL_SHADES : SHADES;
  const feed = useFeed(run, library);
  const { preview, select } = usePortraitPreview();
  const [frozen, setFrozen] = useState(false);

  // Show real load progress, then the cabin reveal. Play unlocks the audio.
  const [logoReady, setLogoReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [menuReady, setMenuReady] = useState(false);
  useEffect(() => {
    if (menuReady) preloadPortraits();
  }, [menuReady]);
  const [entered, setEntered] = useState(false);
  const [sessionId, setSessionId] = useState(0);

  // Hover/focus inspection of the 8 3D hut objects + 20 s anti-deadlock pause cap.
  const [popup, setPopup] = usePopup();
  const inspection = typeof popup === "object" ? popup : null;
  const menuOpen = popup === "menu" || popup === "settings";
  const paused = menuOpen || (import.meta.env.DEV && frozen);
  const sources = popup === "sources";
  const sheetOpen = popup === "comments" || popup === "share";
  const hoveredAnchor = inspection?.anchor ?? null;
  const [hoverTimedOutFor, setHoverTimedOutFor] =
    useState<RoomMarkAnchor | null>(null);
  const [hasInspectedOnce, setHasInspectedOnce] = useState(false);
  const [cue, setCue] = useState<Cue>(NO_CUE);
  // The ending: which card the phone is on (null is the dark glass).
  const [shown, setShown] = useState<RecapShown | null>(null);

  // Set once you drag; let go and the view stays where you left it.
  const [free, setFree] = useState<Look | null>(null);
  const [dragging, setDragging] = useState(false);
  // A run can finish while the phone is out of sight. Ease back to the
  // reflection once, after any drag or inspection, then allow a new look.
  const [wasEnded, setWasEnded] = useState(feed.ended);
  if (wasEnded !== feed.ended && !dragging && !inspection) {
    setWasEnded(feed.ended);
    setFree(null);
  }
  const { brightness, changeBrightness } = useBrightness();
  const calibrating = brightness === null && !ScreenshotMenu;
  const [volume, setVolumeShown] = useState(getVolume);
  const reading = useReelFeedback(feed);
  const cover = coverOf(reading?.feedback);
  const drag = useRef<{
    id: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);
  const look = free ?? HOME_LOOK;

  // Cap hover-pause at 20 s so leaving the cursor on a wall object never stalls the run.
  useEffect(() => {
    if (menuOpen || hoveredAnchor === null || feed.ended) return;
    const anchor = hoveredAnchor;
    const timer = window.setTimeout(() => {
      setHoverTimedOutFor(anchor);
    }, MAX_HOVER_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [hoveredAnchor, feed.ended, menuOpen]);

  if (hoverTimedOutFor !== null && hoverTimedOutFor !== hoveredAnchor)
    setHoverTimedOutFor(null);

  const hoverPauseActive =
    hoveredAnchor !== null && !feed.ended && hoverTimedOutFor !== hoveredAnchor;

  const story = useStory(
    feed,
    run,
    !entered,
    hoverPauseActive,
    paused ||
      sources ||
      sheetOpen ||
      (hoveredAnchor === "tv" && (feed.ended || hoverPauseActive)),
    cover,
  );
  useStorySound(story, {
    entered,
    paused,
    ended: feed.ended,
    pulls: feed.history.length,
    look,
    focus: hoveredAnchor,
  });
  const room =
    feed.ended && preview
      ? { ...story.room, ...preview, arcProgress: 1 }
      : story.room;
  // The phone has died and shows your face: dark glass until you swipe.
  const glass = feed.ended && (shown === null || shown.index === 0);
  const pulls = feed.history.length;

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const anchors = useRef<HTMLDivElement>(null);
  // How far the feed is scrolled, in videos. The hut reads it every frame,
  // so it is kept out of the page's state.
  const scrolled = useRef(0);
  // Where the feed itself stood when it was last scrolled.
  const feedAt = useRef(0);

  function changeVolume(next: number) {
    setVolume(next);
    setVolumeShown(next);
  }

  function handleStart() {
    pauseSound(false);
    unlockSound();
    setEntered(true);
    if (preview) feed.end();
  }

  const handlePhoneInteract = useCallback(() => {
    setPopup((current) => (typeof current === "object" ? null : current));
  }, [setPopup]);

  const { reset: resetFeed } = feed;
  const { resetStory } = story;
  const handleRestart = useCallback(() => {
    resetFeed();
    resetStory();
    scrolled.current = 0;
    feedAt.current = 0;
    setCue(NO_CUE);
    setShown(null);
    setPopup(null);
    setSessionId((n) => n + 1);
    setHoverTimedOutFor(null);
    setFree(null);
    setHasInspectedOnce(false);
  }, [resetFeed, resetStory, setPopup]);

  // Back to the title screen, to pick the phone up again from the start.
  const handleTitle = useCallback(() => {
    handleRestart();
    setEntered(false);
  }, [handleRestart]);

  const handleDemo = useCallback(
    (on: boolean) => {
      const next = on ? DEMO : EXHIBITION;
      // Kept in the address, so a reload stays in the same mode.
      const url = new URL(window.location.href);
      if (on) url.searchParams.set("demo", "");
      else url.searchParams.delete("demo");
      window.history.replaceState(null, "", url);
      setRun(next);
      handleTitle();
      resetFeed(next);
    },
    [handleTitle, resetFeed],
  );

  // Kiosk mode: auto-reset after 90 s of inactivity on MirrorEnd.
  useEffect(() => {
    if (!kiosk || !feed.ended || paused) return;
    let timer = window.setTimeout(handleRestart, KIOSK_RESET_MS);
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(handleRestart, KIOSK_RESET_MS);
    };
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
    };
  }, [kiosk, feed.ended, paused, handleRestart]);

  const projection = useRef<PhoneProjection | null>(null);
  const caseNumber = room.caseIndex === null ? 0 : room.caseIndex + 1;
  const { report } = story;

  const setPortraitRenderer = useHutScene(
    stage,
    canvas,
    phone,
    panel,
    scrolled,
    {
      look,
      dragging,
      lowerHand: false,
      videos: pulls,
      report,
      room: { ...room, ended: feed.ended },
      sessionBridge: room.sessionBridge,
      caseFile: room.caseFile,
      projection,
      casePip: [caseNumber, room.caseCount],
      // At the end the screen is dark until you swipe; then it is lit again,
      // in the colour of the card on it.
      glow: feed.ended
        ? (shown?.glow ?? "#000000")
        : CATEGORY_COLORS[feed.current.video.category][1],
      screenOff: glass,
      heat: feed.ended ? 0 : room.heat,
      aside: false,
      logoReady,
      calibrating,
      gamma: displayGamma(brightness ?? DEFAULT_BRIGHTNESS),
      title: !entered,
      paused,
      ...(ScreenshotMenu && { shot: sessionId }),
      onProgress: setLoadProgress,
      onReady: () => setMenuReady(true),
    },
    anchors,
  );

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
  }

  // Like pulling the room: drag down and you look up.
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const from = drag.current;
    if (from === null || from.id !== event.pointerId) return;
    if (!from.active) {
      if (
        Math.hypot(event.clientX - from.startX, event.clientY - from.startY) <
        DRAG_THRESHOLD_PX
      ) {
        return;
      }
      from.active = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setFree(look);
      setDragging(true);
    }
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    from.x = event.clientX;
    from.y = event.clientY;
    setFree((old) =>
      old === null
        ? old
        : clampLook({
            yaw: old.yaw - dx * LOOK_SPEED,
            pitch: old.pitch + dy * LOOK_SPEED,
          }),
    );
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  }

  const reflection: ReflectionState = {
    rage: feed.telemetry.metrics.h_watch,
    sleepiness: feed.telemetry.tranceIndex,
    persuadability: feed.telemetry.persuadability,
    bubble: feed.telemetry.topTopic,
    persona: preview
      ? {
          ...feed.telemetry.persona,
          id: preview.persona,
          name: PORTRAITS[preview.persona].name,
        }
      : feed.telemetry.persona,
  };
  const watching = story.tagsFired > 0;
  const note = story.showing.at(0);
  const feedback = cover === "live" && note ? null : reading?.feedback;
  const activeProbe = inspection
    ? { ...story.probes[inspection.anchor], ...inspection }
    : null;
  const trackingAt = story.fired.tracking?.at;
  const sinceTracking = trackingAt === undefined ? -1 : story.now - trackingAt;
  const showFile = sinceTracking >= HUD_FILE_MS;

  // After the first reading, point out that the room can be inspected.
  const boardOn = feed.ended ? null : (story.showing.at(0)?.anchor ?? null);
  if (cue.last !== boardOn) {
    const left = cue.last;
    const offer =
      boardOn === null &&
      left !== null &&
      left !== "phone" &&
      !hasInspectedOnce &&
      cue.offers < MAX_LEADS;
    setCue({
      last: boardOn,
      lead: offer ? left : null,
      at: story.now,
      offers: cue.offers + (offer ? 1 : 0),
    });
  }
  const lead =
    !feedback &&
    cue.lead !== null &&
    !hasInspectedOnce &&
    !feed.ended &&
    story.now - cue.at < LEAD_MS
      ? cue.lead
      : null;
  const stirring = ROOM_MARK_ANCHORS.filter((anchor) => {
    const at = story.pings[anchor];
    return at !== undefined && story.now - at < STIR_MS;
  });

  const classes = ["room"];
  if (!entered) classes.push("is-loading");
  if (dragging) classes.push("is-dragging");
  if (menuOpen) classes.push("is-in-menu");
  if (feed.ended) classes.push("is-ended");

  return (
    <main
      className={classes.join(" ")}
      data-video={feed.activeIndex}
      data-topic={feed.current.video.category}
      data-tv={report.id}
      data-story={
        feed.telemetry.story === null
          ? ""
          : `${feed.telemetry.story.topic} ${feed.telemetry.story.held}`
      }
      style={{
        ["--room-light" as string]: (1 - room.darkness * 0.72).toFixed(3),
      }}
    >
      <div
        className="room-stage"
        ref={stage}
        inert={!entered || menuOpen || sources}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <WallPlaques
          ref={anchors}
          interactive={
            entered &&
            !sheetOpen &&
            !menuOpen &&
            !sources &&
            (watching || feed.ended)
          }
          pings={story.pings}
          now={story.now}
          showBodyMark={look.pitch < -28 || feed.ended}
          onInspect={() => setHasInspectedOnce(true)}
        />

        {/* In your hand. The hut moves it there every frame. It keeps its
            own presses and scrolling: you only look around by dragging the
            room. */}
        <div className="room-phone" ref={phone}>
          <section
            className={[
              "room-phone-body",
              // The ending uses the portrait and cabin shaders directly.
              feed.ended
                ? "is-ending"
                : SLOW_FILTERS
                  ? "is-plain"
                  : realMedia
                    ? "is-real"
                    : "",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-label="Video feed"
            style={{
              top: -PHONE_PIXELS / 2,
              left: -PHONE_WIDTH / 2,
              width: PHONE_WIDTH,
              height: PHONE_PIXELS,
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="room-phone-feed" inert={feed.ended}>
              <PhoneFeed
                key={sessionId}
                feed={feed}
                resistance={story.scrollResistance}
                volume={gainOf(volume)}
                paused={paused}
                duckAudio={hoveredAnchor !== null}
                onInteract={handlePhoneInteract}
                onScrolled={(videosScrolled) => {
                  scrolled.current = videosScrolled;
                  feedAt.current = videosScrolled;
                }}
              />
            </div>
            {/* The dots: laid over the screen this faintly, they push each
                colour up by less than one shade, and the filter below then
                rounds it down to a whole one. Not in Safari (see
                SLOW_FILTERS), and not on the dark glass. */}
            {!SLOW_FILTERS && !feed.ended && (
              <div
                className="room-phone-dots"
                style={{ backgroundImage: DOTS, opacity: 1 / shades }}
              />
            )}
            {feed.ended && (
              <ReflectionFace
                state={reflection}
                onRenderer={setPortraitRenderer}
              />
            )}
            {feed.ended && (
              <PhoneRecap
                feed={feed}
                persona={reflection.persona.id}
                preview={preview !== null}
                menuOpen={paused || sources}
                paused={preview !== null || hoveredAnchor !== null || dragging}
                onShown={setShown}
                onScrolled={(cards) => {
                  // The thumb swipes these as it swiped the videos.
                  scrolled.current = Math.round(feedAt.current) + cards;
                }}
                onRestart={handleRestart}
                onSources={() => setPopup("sources")}
              />
            )}
          </section>
        </div>

        {/* The hut and your hand, drawn over the phone with a hole in the
            picture where its screen is. */}
        <canvas className="room-canvas" ref={canvas} aria-hidden="true" />
      </div>

      {/* Round every colour on the phone down to one of a few shades: the
          drawn cards as they are, real clips toned down first. */}
      <svg className="room-filters" aria-hidden="true">
        <filter
          id="room-shades"
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feComponentTransfer>
            <feFuncR type="discrete" tableValues={stepsOf(SHADES)} />
            <feFuncG type="discrete" tableValues={stepsOf(SHADES)} />
            <feFuncB type="discrete" tableValues={stepsOf(SHADES)} />
          </feComponentTransfer>
        </filter>
        <filter
          id="room-shades-real"
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix type="matrix" values={REAL_TONE} />
          <feComponentTransfer>
            <feFuncR type="discrete" tableValues={stepsOf(REAL_SHADES)} />
            <feFuncG type="discrete" tableValues={stepsOf(REAL_SHADES)} />
            <feFuncB type="discrete" tableValues={stepsOf(REAL_SHADES)} />
          </feComponentTransfer>
        </filter>
      </svg>

      {/* Measured by the hut for the old side panel; kept empty. */}
      <span ref={panel} hidden />

      {entered && !feed.ended && (
        <ScanLayer
          paused={menuOpen || sheetOpen}
          projection={projection}
          probe={activeProbe}
          lead={lead}
          awake={hasInspectedOnce ? ROOM_MARK_ANCHORS : NOTHING}
          stirring={stirring}
          profile={showFile && <ScanProfile profile={story.profile} />}
          feedback={
            feedback ? (
              <ReelFeedback
                key={
                  feedback.kind === "layer"
                    ? `${feedback.topic}-${feedback.layer}-${feedback.state}`
                    : reading?.until
                }
                feedback={feedback}
              />
            ) : note ? (
              <ScanTag
                key={note.key}
                tag={note}
                onReport={
                  note.key === "steer"
                    ? (event) => {
                        const trigger =
                          anchors.current?.querySelector<HTMLButtonElement>(
                            '[data-mark="tv"]',
                          );
                        if (!trigger) return;
                        setHasInspectedOnce(true);
                        trigger.focus({ preventScroll: true });
                        setPopup({
                          anchor: "tv",
                          input: event.detail === 0 ? "keyboard" : "mouse",
                          expanded: true,
                          trigger,
                        });
                      }
                    : undefined
                }
              />
            ) : null
          }
        />
      )}
      {entered && !feed.ended && (
        <SignalTicks key={sessionId} feed={feed} now={story.now} />
      )}

      {/* The hand says it without words; this says it to a screen reader. */}
      {lead !== null && (
        <p className="room-hint" role="status">
          Point at things in the room to see what they stand for.
        </p>
      )}

      {feed.ended && (
        <MirrorEnd
          paused={menuOpen}
          probe={activeProbe}
          cases={story.cases}
          bulletins={story.bulletins}
          sources={sources}
          onCloseSources={() => setPopup(null)}
        />
      )}

      {entered && !sources && (
        <RoomMenu
          brightness={brightness ?? DEFAULT_BRIGHTNESS}
          onBrightness={changeBrightness}
          volume={volume}
          onVolume={changeVolume}
          demo={run.mode === "demo"}
          onDemo={handleDemo}
          onTitle={handleTitle}
        />
      )}

      <LoadingScreen
        calibrating={calibrating}
        brightness={brightness ?? DEFAULT_BRIGHTNESS}
        onBrightness={changeBrightness}
        volume={volume}
        onVolume={changeVolume}
        demo={run.mode === "demo"}
        onDemo={handleDemo}
        progress={loadProgress}
        menuReady={menuReady}
        started={entered}
        onLogoReady={() => setLogoReady(true)}
        onStart={handleStart}
      />
      {import.meta.env.DEV && ScreenshotMenu && (
        <Suspense fallback={null}>
          <ScreenshotMenu
            ready={menuReady}
            run={run}
            library={library}
            frozen={frozen}
            onFreeze={setFrozen}
            onReset={() => {
              select(null);
              handleTitle();
              feed.hold(true);
            }}
            onJump={(state, tv, face) => {
              setEntered(true);
              if (tv) setFree({ yaw: 23, pitch: 0 });
              if (face) {
                select(face.id);
                feed.end();
              }
              if (state) {
                feed.loadSnapshot?.(state);
                resetStory(true);
                setSessionId((id) => id + 1);
              }
            }}
          />
        </Suspense>
      )}
    </main>
  );
}

export default RoomScene;
