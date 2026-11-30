import { useMemo, useRef, useState, type PointerEvent } from "react";
import { watchRatio } from "../algorithm/impression";
import { getReflectionState, personaOf } from "../algorithm/reflection";
import { runFor } from "../algorithm/story";
import { CATEGORY_COLORS } from "../data/categories";
import { reportIndexAt } from "../data/news";
import { CASE_FILES, LADDERS } from "../data/politics";
import { isMuted, setMuted } from "../hooks/sound";
import { useFeed } from "../hooks/useFeed";
import { useHutScene, type Look } from "../hooks/useHutScene";
import { useStory } from "../hooks/useStory";
import { useStorySound } from "../hooks/useStorySound";
import { PHONE, PHONE_PIXELS } from "../scene/layout";
import LoadingScreen from "./LoadingScreen";
import MirrorEnd from "./MirrorEnd";
import PhoneFeed from "./PhoneFeed";
import ReflectionFace from "./ReflectionFace";
import ScanLayer from "./ScanLayer";
import ScanProfile from "./ScanProfile";
import ScanStatus from "./ScanStatus";
import ScanHabits from "./ScanHabits";
import PushLadder from "./PushLadder";
import SignalTicks from "./SignalTicks";
import UpNext from "./UpNext";
import WallPlaques from "./WallPlaques";
import "./RoomScene.css";
import "./Scan.css";

/** Degrees the view turns for each px you drag. */
const LOOK_SPEED = 0.12;

/** The phone is laid out at this size; the hut shrinks it into your hand. */
const PHONE_WIDTH = (PHONE_PIXELS * PHONE.width) / PHONE.height;

/** The phone's screen gets the hut's look as well: this many shades of red,
    of green and of blue, with a pattern of dots to make up the ones
    between. Few enough to see, enough for a video to stay easy to watch. */
const SHADES = 8;
const STEPS = Array.from({ length: SHADES }, (_, i) =>
  (i / (SHADES - 1)).toFixed(4),
).join(" ");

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

/** Comfortably framed from the couch: window on the left, shelf and clock
    above the phone, the CRT TV to the right, flyers creeping in below. */
const HOME_LOOK: Look = { yaw: 0, pitch: -18 };

function clampLook(look: Look): Look {
  return {
    yaw: Math.min(Math.max(look.yaw, -155), 155),
    pitch: Math.min(Math.max(look.pitch, -62), 42),
  };
}

/**
 * The feed from your own eyes, as one run start to finish (the
 * storyboard). You sit in a cabin on a sunny afternoon, holding the phone,
 * which is the real feed. As you scroll it maps you, names you, sells you
 * and pushes you, and the cabin darkens and turns on you. When the run is
 * over the phone dies and you see yourself, with the cards it dealt.
 */
function RoomScene() {
  const run = useMemo(() => runFor(window.location.search), []);
  const feed = useFeed(run);

  // Nothing runs until the hut has been drawn: then it all starts at once.
  const [logoReady, setLogoReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [ready, setReady] = useState(false);
  // Set once you drag; let go and the view stays where you left it.
  const [free, setFree] = useState<Look | null>(null);
  const [dragging, setDragging] = useState(false);
  const [muted, setMute] = useState(isMuted);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const look = free ?? HOME_LOOK;

  const story = useStory(feed, run, !ready);
  useStorySound(story, feed.ended);
  const { room } = story;
  const pulls = feed.history.length;

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const anchors = useRef<HTMLDivElement>(null);
  // How far the feed is scrolled, in videos. The hut reads it every frame,
  // so it is kept out of the page's state.
  const scrolled = useRef(0);
  // The push step, for the TV: its headline, and where you started.
  const pushed = story.profile.push;
  const rungs = pushed === null ? null : LADDERS[pushed.side].rungs;
  const pushOnTv =
    pushed === null || rungs === null || pushed.level < 0
      ? null
      : {
          step: pushed.level + 1,
          title: rungs[pushed.level].title,
          from: pushed.level > 0 ? rungs[0].title : null,
        };
  const caseNumber =
    room.caseIndex === null ? 0 : run.cases.indexOf(room.caseIndex) + 1;
  useHutScene(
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
      reportIndex: reportIndexAt(pulls),
      room: { ...room, ended: feed.ended },
      caseFile: room.caseIndex === null ? null : CASE_FILES[room.caseIndex],
      push: pushOnTv,
      casePip: [caseNumber, run.cases.length],
      glow: CATEGORY_COLORS[feed.current.video.category][1],
      aside: false,
      logoReady,
      onProgress: setLoadProgress,
      onReady: () => {
        setLoadProgress(1);
        setReady(true);
      },
    },
    anchors,
  );

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    setFree(look);
    setDragging(true);
  }

  // Like pulling the room: drag down and you look up.
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const from = drag.current;
    if (from === null || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    drag.current = { ...from, x: event.clientX, y: event.clientY };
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

  const impressions = [
    ...feed.history.map((entry) => entry.impression),
    feed.current,
  ];
  const reflection = getReflectionState({
    heatedHeldMs: impressions
      .filter((i) => i.video.intensity >= 0.6 && watchRatio(i) >= 0.5)
      .reduce((sum, i) => sum + i.watchMs, 0),
    totalWatchMs: impressions.reduce((sum, i) => sum + i.watchMs, 0),
    sessionMs: feed.sessionMs,
    persuadable: feed.influence.persuadable.score,
    topTopic: feed.topicScores[0]?.name ?? null,
  });
  const minutes = Math.max(1, Math.round(feed.sessionMs / 60_000));
  // Nothing on screen until it starts watching you; the profile comes
  // first, and how it picks the next video once it has learned something.
  const watching = story.tagsFired > 0;
  const learned = story.profile.slots.some((slot) => slot.open);
  const habits = story.profile.slots.some(
    (slot) => (slot.key === "attention" || slot.key === "mood") && slot.open,
  );

  const classes = ["room"];
  if (!ready) classes.push("is-loading");
  if (dragging) classes.push("is-dragging");
  if (feed.ended) classes.push("is-ended");

  return (
    <main
      className={classes.join(" ")}
      data-video={feed.activeIndex}
      style={{
        ["--room-light" as string]: (1 - room.darkness * 0.72).toFixed(3),
      }}
    >
      <div
        className="room-stage"
        ref={stage}
        inert={!ready}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {/* In your hand. The hut moves it there every frame. It keeps its
            own presses and scrolling: you only look around by dragging the
            room. */}
        <div className="room-phone" ref={phone} inert={feed.ended}>
          <section
            className="room-phone-body"
            aria-label="Video feed"
            style={{
              top: -PHONE_PIXELS / 2,
              left: -PHONE_WIDTH / 2,
              width: PHONE_WIDTH,
              height: PHONE_PIXELS,
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <PhoneFeed
              feed={feed}
              onScrolled={(videos) => {
                scrolled.current = videos;
              }}
            />
            {/* The dots: laid over the screen this faintly, they push each
                colour up by less than one shade, and the filter below then
                rounds it down to a whole one. */}
            <div
              className="room-phone-dots"
              style={{ backgroundImage: DOTS, opacity: 1 / SHADES }}
            />
            {feed.ended && <ReflectionFace state={reflection} />}
          </section>
        </div>
        {/* The hut and your hand, drawn over the phone with a hole in the
            picture where its screen is. */}
        <canvas className="room-canvas" ref={canvas} aria-hidden="true" />
        <WallPlaques ref={anchors} />
      </div>

      {/* Rounds every colour on the phone down to one of a few shades. */}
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
            <feFuncR type="discrete" tableValues={STEPS} />
            <feFuncG type="discrete" tableValues={STEPS} />
            <feFuncB type="discrete" tableValues={STEPS} />
          </feComponentTransfer>
        </filter>
      </svg>

      {/* Measured by the hut for the old side panel; kept empty. */}
      <span ref={panel} hidden />

      {ready && !feed.ended && (
        <>
          <ScanLayer
            tags={story.showing}
            booting={story.booting}
            above={
              watching
                ? [
                    {
                      key: "status",
                      node: <ScanStatus profile={story.profile} />,
                    },
                  ]
                : []
            }
            topLeft={[
              ...(watching
                ? [
                    {
                      key: "profile",
                      node: <ScanProfile profile={story.profile} />,
                    },
                  ]
                : []),
              ...(story.rail && learned
                ? [{ key: "rail", node: <UpNext rail={story.rail} /> }]
                : []),
            ]}
            bottomLeft={
              // A pop-up in this corner takes the slot for a while.
              habits && !story.showing.some((tag) => tag.place === "left-low")
                ? [
                    {
                      key: "habits",
                      node: <ScanHabits profile={story.profile} />,
                    },
                  ]
                : []
            }
            bottomRight={
              story.profile.push && story.political
                ? [
                    {
                      key: "push",
                      node: <PushLadder profile={story.profile} />,
                    },
                  ]
                : []
            }
            below={
              watching
                ? [
                    {
                      key: "ticks",
                      node: <SignalTicks feed={feed} now={story.now} />,
                    },
                  ]
                : []
            }
          />
        </>
      )}
      {feed.ended && (
        <MirrorEnd
          tags={story.finals}
          persona={personaOf(reflection)}
          minutes={minutes}
          co2={story.co2}
          onRestart={() => window.location.reload()}
        />
      )}

      <div className="room-corner">
        {run.name === "demo" && !feed.ended && (
          <span className="room-demo">
            DEMO <small>3 MIN</small>
          </span>
        )}
        <button
          type="button"
          className="room-mute"
          aria-pressed={muted}
          onClick={() => {
            setMuted(!muted);
            setMute(!muted);
          }}
        >
          {muted ? "SOUND OFF" : "SOUND ON"}
        </button>
      </div>

      <LoadingScreen
        progress={loadProgress}
        ready={ready}
        onLogoReady={() => setLogoReady(true)}
      />
    </main>
  );
}

export default RoomScene;
