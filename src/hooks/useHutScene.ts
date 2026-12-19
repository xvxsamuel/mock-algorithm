import { useCallback, useEffect, useRef, type RefObject } from "react";
import { COMPACT_ROOM } from "./useMedia";
import expert from "../assets/expert.bin?url";
import {
  ARM,
  EYE,
  FOCAL,
  HOLD_DEG,
  PHONE,
  PHONE_PIXELS,
  REST_DEG,
  placeIn,
  tvPoseAt,
} from "../scene/layout";
import {
  clamp,
  colorOf,
  lerp,
  mix,
  multiply,
  radians,
  rotationX,
  rotationY,
  rotationZ,
  scale,
  scaling,
  smoothstep,
  translation,
  type Mat4,
  type Vec3,
} from "../scene/math";
import {
  COARSEST,
  createHutLoader,
  createHutRenderer,
  hutPixel,
  type HutFrame,
  type HutLoader,
  type HutRenderer,
} from "../scene/renderer";
import { buildLabel } from "../scene/anchors";
import { leafletColor } from "../scene/hut";
import { blendedHandVisuals, cabinForeshadowOf } from "../scene/personaStyle";
import { endingLight, localClockSeconds, stoveLight } from "../scene/time";
import { TITLE_STILL, titleOpening } from "../scene/title";
import type { PortraitRenderer } from "../scene/portrait";
import type { PersonaId } from "../algorithm/reflection";
import type { TvSessionBridge } from "../scene/tvScreen";
import type { CaseFile } from "../data/politics";
import type { NewsReport } from "../data/news";

/** Where your head is turned, in degrees. */
export type Look = {
  /** Positive is to the right. */
  yaw: number;
  /** Positive is up. */
  pitch: number;
};

/** Project the two readings in the same camera and hand space as the phone.
    One local pixel is one screen pixel at the resting distance. */
export type PhoneProjection = {
  transform: string;
  depth: number;
  halfWidth: number;
  halfHeight: number;
};

/** What the storyboard wants the room to be. */
export type HutRoom = {
  darkness: number;
  pressure: number;
  /** Normalized hybrid arc progress (0..1), driving hand/body morph and daylight. */
  arcProgress: number;
  /** Emerging or final persona (null below arcProgress 0.30). */
  persona: PersonaId | null;
  /** How far the TV has been shoved towards you, 0 to 1. */
  tv: number;
  doorStep: number;
  flyers: readonly ("ad" | "red")[];
  tallyRed: readonly boolean[];
  scale: number | null;
  eyes: boolean;
  figures: number;
  locks: number;
  /** How much of the candle is left, 1 to 0. */
  candle: number;
  /** How high the stove burns, 1 to 0. */
  fire: number;
  ended: boolean;
};

type HutInput = {
  /** Where you want to look. The view eases to it. */
  look: Look;
  /** You are dragging the view around: it follows at once. */
  dragging: boolean;
  /** Lower the hand out of the way (e.g. when looking at the TV). */
  lowerHand: boolean;
  /** Videos you have swiped past. */
  videos: number;
  /** The broadcast shown on the CRT television. */
  report: NewsReport;
  /** The room as the storyboard has it now. */
  room: HutRoom;
  /** Opening bridge card on MirrorEnd, or null. */
  sessionBridge?: TvSessionBridge | null;
  /** A CASE FILES card on the TV, or null for the anchor. */
  caseFile: CaseFile | null;
  casePip: readonly [number, number];
  projection: RefObject<PhoneProjection | null>;
  /** The colour of the video on screen, like "#ff8a00". */
  glow: string;
  /** The phone's screen is dark: it throws no light on your hand. */
  screenOff: boolean;
  /** How far down its storyline the video on screen is, 0 to 1: the light
      the phone throws on your hand turns red and harsher with it. */
  heat: number;
  /** The panel is open beside the phone: the view moves over for it. */
  aside: boolean;
  /** Whether the loading screen's logo has decoded and is ready to paint. */
  logoReady: boolean;
  calibrating: boolean;
  gamma: number;
  /** Use the view from across the couch until Play is pressed. */
  title: boolean;
  paused: boolean;
  shot?: number;
  /** Real startup progress, from 0 to 1. */
  onProgress: (progress: number) => void;
  /** Show the menu once the phone has lit the face (or WebGL is unavailable). */
  onReady: () => void;
};

/** The pitch at which the phone is held up, and at which it has dropped. */
const HELD_AT = -18;
const DROPPED_AT = 0;
/** How fast the view catches up with where you look. */
const EASE = 6;
/** How long the thumb takes to come down on the glass, and to go back. */
const PRESS_MS = 60;
const LIFT_MS = 180;
/** The thumb drags the feed this far of the way to the next video. Then it
    lets go, and the feed runs on by itself. */
const STROKE = 0.85;
/** Where the tip goes along the glass in a swipe up, in the phone's space:
    from low on the screen to above its middle. */
const SWIPE_FROM: [number, number] = [8, -20];
const SWIPE_TO: [number, number] = [4, 8];
/** A tap: down on the glass, a moment on it, and off again. */
const TAP_DOWN_MS = 80;
const TAP_HOLD_MS = 60;
const TAP_UP_MS = 150;
/** Closer than this to a whole video, the feed counts as standing still. */
const STILL = 0.005;
/** How fast the tip follows where it should be on the glass. */
const TIP_EASE = 45;
/** Frames drawn before the hut counts as loaded: the first one is where the
    graphics card builds its programs, which can take seconds. */
const READY_AFTER = 2;
/** The light of a video at the deep end of its storyline. */
const HOT_GLOW = colorOf("#fe2c55");
/** Never stall startup if web fonts take too long to settle. */
const FONTS_TIMEOUT_MS = 1000;
/** How long the brightness slider has to be left alone before the hut's
    setup goes on. */
const SETTLE_MS = 250;
const BUSY_EVENTS = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "pointercancel",
  "keydown",
  "input",
] as const;
/** The scale's beam is a damped spring: it swings past a new reading, then
    settles, once every 2.5 seconds or so. */
const BEAM_SPRING = 6.3;
const BEAM_DAMPING = 2.2;
/** How far a swing may carry the beam past a full lean. */
const BEAM_SWING_MAX = 1.2;
/** A frame that takes the graphics card longer than this, in milliseconds,
    is too much for it: later, darker frames take a third as long again, the
    page itself has to be drawn too, and a card with no time left over makes
    the whole computer stutter. The hut is then drawn coarser (see
    COARSEST). */
const HEAVY_FRAME_MS = 14;

/** Where the scan tags point on the TV, in its own space: the middle of the
    set. */
const TV_MARK: Vec3 = [0, 290, 80];

/** Turns a point upside down: the page counts down, the hut counts up. */
const FLIP = scaling(1, -1, 1);

/**
 * Runs the hut: every frame it turns the view to where you look, lets time
 * pass, draws the hut on the canvas, and moves the real phone on the page
 * to where your hand holds it. With the panel open beside the phone, the
 * middle of the view is half way between the page's left edge and the panel.
 *
 * `scrolled` is how far the feed is scrolled, in videos: 1.5 is half way
 * from the second video to the third. The thumb moves with it.
 *
 * Time in the hut only moves while you look at the phone. Look up and it
 * stands still, so you never see it pass: it is just later than it was.
 */
export function useHutScene(
  stage: RefObject<HTMLElement | null>,
  canvas: RefObject<HTMLCanvasElement | null>,
  phone: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  scrolled: RefObject<number>,
  input: HutInput,
  anchors?: RefObject<HTMLElement | null>,
) {
  const latest = useRef(input);
  const portrait = useRef<PortraitRenderer | null>(null);
  useEffect(() => {
    latest.current = input;
  });

  useEffect(() => {
    const stageElement = stage.current;
    const canvasElement = canvas.current;
    const phoneElement = phone.current;
    const panelElement = panel.current;
    if (
      stageElement === null ||
      canvasElement === null ||
      phoneElement === null
    ) {
      return;
    }
    // Wait for the loading screen's logo and pixel fonts to paint before
    // running WebGL setup, then advance setup one real stage per frame so the
    // loading bar reflects actual work.
    const headRequest = new AbortController();
    let head: ArrayBuffer | null = null;
    let headPending = true;
    const headDeadline = performance.now() + 4000;
    fetch(expert, { signal: headRequest.signal })
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .then((model) => {
        if (model && model.byteLength % 48 === 0) head = model;
      })
      .catch(() => {
        /* Keep Play available offline. */
      })
      .finally(() => {
        headPending = false;
      });
    let loader: HutLoader | null = null;
    let renderer: HutRenderer | null = null;
    let setupDone = false;
    let drawn = 0;
    let titleSince: number | null = null;
    let menuReady = false;
    let logoPaintFrames = 0;
    let settling = false;
    /** How many steps coarser than usual the hut is drawn (see
        HEAVY_FRAME_MS). */
    let coarser = 0;
    let lastProgress = -1;
    const reportProgress = (value: number) => {
      const clamped = clamp(value, 0, 1);
      if (clamped <= lastProgress) return;
      lastProgress = clamped;
      latest.current.onProgress(clamped);
    };

    let fontsReady = typeof document === "undefined" || !("fonts" in document);
    let fontTimer = 0;
    if (!fontsReady) {
      const markFonts = () => {
        fontsReady = true;
        window.clearTimeout(fontTimer);
      };
      fontTimer = window.setTimeout(markFonts, FONTS_TIMEOUT_MS);
      document.fonts.ready.then(markFonts, markFonts);
    }
    // The graphics card can drop the picture (e.g. the tab was asleep for a
    // long time). Asking to get it back means setting the hut up again.
    const onLost = (event: Event) => event.preventDefault();
    const onRestored = () => {
      renderer = createHutRenderer(canvasElement);
    };
    canvasElement.addEventListener("webglcontextlost", onLost);
    canvasElement.addEventListener("webglcontextrestored", onRestored);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    let resizePending = false;
    let width = stageElement.clientWidth;
    let height = stageElement.clientHeight;
    const stacked = window.matchMedia(COMPACT_ROOM);
    let reach: number = ARM;
    let recapReach: number = ARM;
    let angle: number = HOLD_DEG;
    // Where the panel starts, from the left of the page.
    let panelLeft = panelElement?.offsetLeft ?? width;
    // The dots on the phone's screen are as big on the page as the hut's
    // pixels. The phone is laid out bigger than it is shown, so in its own
    // px they are bigger too.
    const sizeDots = () => {
      if (width < 1 || height < 1) return;
      // Bring the whole hand closer on smaller displays. The same transform
      // drives the WebGL rim, the thumb, and the interactive HTML screen.
      // In portrait, centre it between the upper reading and lower profile.
      const depth = (FOCAL * height) / 2;
      const normal = (PHONE.height * depth) / ARM;
      const side = clamp(width * 0.3, 144, 308) + (width > 930 ? 40 : 24);
      const availableWidth = stacked.matches ? width - 28 : width - 2 * side;
      // Leave room for both raised titles and the focus marks around the profile.
      const availableHeight = stacked.matches
        ? Math.max(height - 348, height * 0.4)
        : Math.max(normal, Math.min(height * 0.9, 660));
      const fitted = Math.min(
        availableHeight,
        (availableWidth * PHONE.height) / PHONE.width,
      );
      reach = (PHONE.height * depth) / Math.max(1, fitted);
      // The HUD has gone at the ending. Use that space for the reflection
      // and the small type on the recap, keeping the pause button clear.
      const recapHeight = Math.min(
        height * 0.8,
        height - 136,
        ((width - 56) * PHONE.height) / PHONE.width,
      );
      recapReach = stacked.matches
        ? (PHONE.height * depth) / Math.max(1, fitted, recapHeight)
        : reach;
      angle = stacked.matches
        ? -HELD_AT - 0.25
        : lerp(HOLD_DEG, -HELD_AT, smoothstep(0.7, 0.88, fitted / height));
      const shown = fitted / PHONE_PIXELS;
      const dot = hutPixel(width, height, coarser) / shown;
      phoneElement.style.setProperty("--room-dot", `${dot.toFixed(2)}px`);
    };
    sizeDots();
    const observer = new ResizeObserver(() => {
      resizePending = true;
      width = stageElement.clientWidth;
      height = stageElement.clientHeight;
      panelLeft = panelElement?.offsetLeft ?? width;
      sizeDots();
    });
    observer.observe(stageElement);
    if (panelElement !== null) observer.observe(panelElement);

    let { yaw, pitch } = latest.current.look;
    /** How far the middle of the view is from the middle of the page, in
        page widths. Not known until the first frame. */
    let shift: number | null = null;
    /** How dark the room is, eased so it never jumps. */
    let darkness = latest.current.room.darkness;
    let pressure = latest.current.room.pressure;
    let endingSeconds = 0;
    let recapLight = 0;
    let portraitSeconds = 0;
    let lastPortrait: PortraitRenderer | null = null;
    let sunriseSeconds = 0;
    let door = latest.current.room.doorStep;
    /** How high the stove burns, eased: a fire dies down and picks up
        slowly. */
    let burn = latest.current.room.fire;
    /** How far the TV has come, eased: each shove takes a couple of
        seconds. */
    let tv = latest.current.room.tv;
    /** The scale's beam, -1 to 1 like room.scale, and how fast it swings. */
    let beam = latest.current.room.scale ?? 0;
    let beamSpeed = 0;
    /** 0: phone held up, 1: hand dropped out of the way. */
    let handDrop = latest.current.lowerHand ? 1 : 0;
    let glow = colorOf(latest.current.glow);
    /** The video the feed last stood still on. */
    let rested = Math.round(scrolled.current);
    let press = 0;
    let tip: [number, number] = [...SWIPE_FROM];
    /** Where the last tap on the screen landed, and when. */
    let tapAt: [number, number] = [0, 0];
    let tappedAt = -Infinity;
    let before = performance.now();
    let pausedMs = 0;
    let lastShot: number | undefined;

    // A press on the screen (a button, a video) is a tap of the thumb, where
    // it was pressed. The phone is held almost face on, so its box on the
    // page tells where on the glass that is.
    const screen = phoneElement.querySelector(".room-phone-body");
    const onTap = (event: MouseEvent) => {
      if (screen === null || still.matches) return;
      const box = screen.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return;
      let x = event.clientX;
      let y = event.clientY;
      // From the keyboard, there is no pointer: tap the middle of what it
      // pressed.
      if (event.detail === 0 && event.target instanceof Element) {
        const pressed = event.target.getBoundingClientRect();
        x = pressed.left + pressed.width / 2;
        y = pressed.top + pressed.height / 2;
      }
      tapAt = [
        ((x - box.left) / box.width - 0.5) * PHONE.width,
        (0.5 - (y - box.top) / box.height) * PHONE.height,
      ];
      tappedAt = performance.now() - pausedMs;
    };
    phoneElement.addEventListener("click", onTap, true);

    // Setting the hut up holds the page for a moment at a time. While the
    // visitor is at the brightness slider it waits for a pause in between.
    let pressed = false;
    let busyUntil = 0;
    const onBusy = (event: Event) => {
      if (event.type === "pointerdown") pressed = true;
      if (event.type === "pointerup" || event.type === "pointercancel")
        pressed = false;
      busyUntil = performance.now() + SETTLE_MS;
    };
    for (const type of BUSY_EVENTS)
      window.addEventListener(type, onBusy, { capture: true, passive: true });
    let request = 0;

    const frame = (now: number) => {
      request = requestAnimationFrame(frame);
      if (
        latest.current.calibrating &&
        (pressed || performance.now() < busyUntil)
      ) {
        before = now;
        return;
      }
      if (!setupDone) {
        before = now;
        if (!latest.current.logoReady || !fontsReady) {
          return;
        }
        // Two painted frames after logo + fonts are ready so the eye logo is
        // guaranteed on screen before any WebGL call touches the main thread.
        if (logoPaintFrames < 2) {
          logoPaintFrames += 1;
          if (logoPaintFrames === 1) reportProgress(1 / 12);
          return;
        }
        if (loader === null) {
          loader = createHutLoader(canvasElement);
        }
        // A piece of setup can hold the page up for a moment. The frame
        // after one that got somewhere is left free, so the loading screen
        // shows how far it has come before the next piece starts.
        if (settling) {
          settling = false;
          return;
        }
        const was = loader.progress();
        const finished = loader.step(false);
        settling = loader.progress() > was;
        reportProgress(1 / 12 + loader.progress() * (9 / 12));
        if (!finished) return;
        setupDone = true;
        renderer = loader.renderer();
        if (renderer === null) {
          // No WebGL: there is nothing to wait for.
          menuReady = true;
          reportProgress(1);
          latest.current.onReady();
        }
        return;
      }
      // Give a slow portrait download a chance to finish before the
      // reveal, but never block the menu indefinitely on a failed request.
      if (renderer && headPending && now < headDeadline) return;
      // Warm up the renderer behind calibration, then save the phone's
      // first flash for the moment the visitor can see it.
      if (latest.current.calibrating && drawn >= READY_AFTER) {
        before = now;
        return;
      }
      if (latest.current.paused) {
        pausedMs += now - before;
        before = now;
        // Reproject the frozen frame once on rotation or resize, or the
        // physical phone no longer lines up with its screen.
        if (!resizePending) return;
      }
      resizePending = false;
      const interval = (now - before) / 1000;
      const elapsed = Math.min(interval, 0.1);
      before = now;
      const want = latest.current;
      // Settle the camera and daylight on the first frame of a jump.
      const jumped = import.meta.env.DEV && want.shot !== lastShot;
      const calm = still.matches || jumped;
      if (import.meta.env.DEV) lastShot = want.shot;

      const ease = want.dragging || calm ? 1 : 1 - Math.exp(-elapsed * EASE);
      yaw += (want.look.yaw - yaw) * ease;
      pitch += (want.look.pitch - pitch) * ease;

      const wantShift =
        want.aside && width > 0 ? panelLeft / (2 * width) - 0.5 : 0;
      shift =
        shift === null || calm
          ? wantShift
          : shift + (wantShift - shift) * (1 - Math.exp(-elapsed * EASE));

      // Only the wall clock runs in real time. Daylight follows the session.
      const room = want.room;
      const foreshadow = cabinForeshadowOf(room.persona);
      const driftEase = calm
        ? 1
        : 1 - Math.exp(-(room.ended ? interval * 1.6 : elapsed * 0.25));
      darkness += (room.darkness - darkness) * driftEase;
      pressure += (room.pressure - pressure) * driftEase;
      if (want.title) sunriseSeconds = 0;
      else if (jumped) sunriseSeconds = 5;
      else sunriseSeconds += elapsed;
      endingSeconds = room.ended ? (calm ? 4 : endingSeconds + interval) : 0;
      recapLight = room.ended
        ? lerp(
            recapLight,
            want.screenOff ? 0 : 1,
            calm ? 1 : 1 - Math.exp(-interval * 5),
          )
        : 0;
      const { sunset, dayHour, stove, tvBrightness } = endingLight(
        darkness,
        room.darkness,
        endingSeconds,
        recapLight,
      );
      door +=
        (room.doorStep - door) * (calm ? 1 : 1 - Math.exp(-elapsed * 0.35));
      // Slow on purpose: the TV creeps in over a few seconds, never jumps.
      tv += (room.tv - tv) * (calm ? 1 : 1 - Math.exp(-elapsed * 0.45));
      const wantBeam = room.scale ?? 0;
      if (calm) {
        beam = wantBeam;
        beamSpeed = 0;
      } else {
        beamSpeed += (wantBeam - beam) * BEAM_SPRING * elapsed;
        beamSpeed *= Math.exp(-BEAM_DAMPING * elapsed);
        beam = clamp(
          beam + beamSpeed * elapsed,
          -BEAM_SWING_MAX,
          BEAM_SWING_MAX,
        );
      }
      const baseDecay = pressure ** 1.6;
      const decay = clamp(baseDecay * foreshadow.decayScale, 0, 1);
      burn += (room.fire - burn) * (calm ? 1 : 1 - Math.exp(-elapsed * 0.3));
      const fire = stoveLight(burn, sunset, foreshadow.fireScale) * stove;
      const turned =
        smoothstep(0.3, 0.95, room.arcProgress) *
        smoothstep(0.24, 0.82, pressure);
      const handVis = blendedHandVisuals(room.persona, turned);

      // Look up or switch to the TV and your hand drops, out of the way.
      const wantDrop = want.lowerHand
        ? 1
        : clamp((pitch - HELD_AT) / (DROPPED_AT - HELD_AT), 0, 1);
      handDrop += (wantDrop - handDrop) * ease;
      const dip = radians(lerp(angle, REST_DEG, handDrop));
      const distance = lerp(
        reach,
        recapReach,
        smoothstep(0, 1.2, endingSeconds),
      );
      const arm = lerp(distance, ARM, handDrop);
      // A hand is never quite still.
      const runningSeconds = (now - pausedMs) / 1000;
      const beat = calm ? 0 : runningSeconds;
      const held = multiply(
        translation([
          EYE[0] + Math.sin(beat * 0.9) * 0.2,
          EYE[1] - arm * Math.sin(dip) + Math.sin(beat * 1.3) * 0.3,
          EYE[2] - arm * Math.cos(dip),
        ]),
        multiply(
          rotationX(-dip),
          rotationZ(radians(Math.sin(beat * 0.7) * 0.35)),
        ),
      );

      // The thumb swipes with the feed: down on the glass as soon as the
      // feed starts to move, and its tip goes up the glass exactly as far as
      // the feed has gone, for most of the way. Then it lets go.
      const at = scrolled.current;
      const whole = Math.round(at);
      if (Math.abs(at - whole) < STILL || Math.abs(at - rested) >= 1) {
        rested = whole;
      }
      const moved = at - rested;
      const moving = Math.abs(moved) >= STILL;
      const stroke = Math.min(Math.abs(moved) / STROKE, 1);
      const swiping = moving && stroke < 1 && !calm;
      if (moving) tappedAt = -Infinity;
      press = clamp(
        press + (elapsed * 1000) / (swiping ? PRESS_MS : -LIFT_MS),
        0,
        1,
      );
      let wantTip = tip;
      if (moving) {
        // Forwards it pushes the feed up; backwards it pulls it down.
        wantTip = mix2(SWIPE_FROM, SWIPE_TO, moved > 0 ? stroke : 1 - stroke);
      }
      // A tap, unless a swipe has taken over.
      const sinceTap = now - pausedMs - tappedAt;
      const tapLength = TAP_DOWN_MS + TAP_HOLD_MS + TAP_UP_MS;
      if (sinceTap >= 0 && sinceTap < tapLength) {
        wantTip = tapAt;
        const tapPress =
          sinceTap < TAP_DOWN_MS
            ? sinceTap / TAP_DOWN_MS
            : sinceTap < TAP_DOWN_MS + TAP_HOLD_MS
              ? 1
              : 1 - (sinceTap - TAP_DOWN_MS - TAP_HOLD_MS) / TAP_UP_MS;
        press = Math.max(press, tapPress);
      }
      // Off the glass, the tip is already where it will land.
      const follow = press === 0 ? 1 : 1 - Math.exp(-elapsed * TIP_EASE);
      tip = mix2(tip, wantTip, follow);

      const heat = clamp(want.heat, 0, 1);
      const wantGlow = scale(
        mix(colorOf(want.glow), HOT_GLOW, 0.7 * heat),
        1 + 0.5 * heat,
      );
      glow = mix(glow, wantGlow, 1 - Math.exp(-elapsed * 1.4));

      const view = multiply(
        rotationX(radians(-pitch)),
        multiply(rotationY(radians(yaw)), translation(scale(EYE, -1))),
      );

      // The real phone, put where the hut draws the hole for it. CSS and
      // WebGL agree on everything except which way is up.
      const depth = (FOCAL * height) / 2;
      const size = PHONE.height / PHONE_PIXELS;
      const pose: Mat4 = [
        translation([0, 0, depth]),
        FLIP,
        view,
        held,
        FLIP,
      ].reduce(multiply);
      const project = (unit: number) => {
        const matrix = multiply(pose, scaling(unit, unit, unit));
        return `perspective(${depth}px) matrix3d(${matrix.map((value) => value.toFixed(6)).join(",")})`;
      };
      phoneElement.style.left = `${(50 + shift * 100).toFixed(3)}%`;
      phoneElement.style.transform = project(size);
      const unit = distance / depth;
      want.projection.current = {
        transform: project(unit),
        depth,
        halfWidth: PHONE.width / (2 * unit),
        halfHeight: PHONE.height / (2 * unit),
      };

      const tremorX =
        !calm && handVis.tremor > 0.02
          ? Math.sin(beat * 26) * handVis.tremor
          : 0;
      const tremorY =
        !calm && handVis.tremor > 0.02
          ? Math.cos(beat * 19) * handVis.tremor * 0.65
          : 0;
      const tipWithTremor: [number, number] = [
        tip[0] + tremorX,
        tip[1] + tremorY,
      ];
      const extraW = room.eyes ? foreshadow.extraWatchers : 0;

      // Only count time after GPU warmup. On returning from gameplay
      // start already illuminated, without replaying the opening.
      if (!want.title) titleSince = null;
      else if (drawn >= READY_AFTER && titleSince === null) {
        titleSince =
          now - (menuReady || calm || !head ? TITLE_STILL * 1000 : 0);
      }

      let screenGlow: Vec3;
      if (want.title) {
        const age = titleSince === null ? 0 : (now - titleSince) / 1000;
        const opening = titleOpening(calm ? TITLE_STILL : age);
        screenGlow = opening.glow;
        if (!menuReady) {
          canvasElement.style.opacity = opening.showMenu
            ? ""
            : String(opening.opacity);
          if (opening.showMenu && drawn >= READY_AFTER) {
            menuReady = true;
            want.onReady();
          }
        }
      } else {
        screenGlow = want.screenOff
          ? [0, 0, 0]
          : scale(glow, room.ended ? 0.25 * recapLight : foreshadow.glowScale);
      }

      const picture: HutFrame = {
        gamma: want.gamma,
        titleHead: want.title ? head : null,
        width,
        height,
        view,
        shift,
        phone: held,
        props: {
          decay,
          clockSeconds: localClockSeconds(new Date()),
          tally: room.tallyRed,
          leaflets: room.flyers.map(leafletColor),
          doorStep: door,
          scale: beam,
          eyes: room.eyes,
          figures: Math.min(7, room.figures + extraW),
          locks: Math.min(7, room.locks + extraW),
          candle: room.candle,
          tv,
        },
        hand: { turned, persona: room.persona, press, tip: tipWithTremor },
        dayHour,
        sunriseSeconds: calm ? 5 : sunriseSeconds,
        sunset,
        tvBrightness,
        report: want.report,
        glow: screenGlow,
        phoneMode: want.screenOff ? "glass" : room.ended ? "recap" : "feed",
        fire,
        sessionBridge: want.sessionBridge ?? null,
        caseFile: want.caseFile,
        casePip: want.casePip,
        time: beat,
        tv,
        coarser,
      };
      // Never expose the bright first-person shot behind the dark menu
      // while the head is still on its way from the server.
      canvasElement.style.visibility = want.title && !head ? "hidden" : "";
      renderer?.draw(picture);
      // Start the reveal only once the mesh has loaded. A slow connection
      // must not skip straight to a fully lit face.
      if (lastPortrait !== portrait.current) {
        lastPortrait = portrait.current;
        portraitSeconds = 0;
      }
      if (lastPortrait) {
        portraitSeconds += interval;
        const reveal = calm
          ? 1
          : smoothstep(
              0,
              2.45,
              Math.min(endingSeconds - 0.65, portraitSeconds),
            );
        lastPortrait.draw(beat, reveal);
      }

      // The scan tags' marks on things in the room: put where the
      // hut has them, at the size they are at that distance.
      const layer = anchors?.current;
      if (layer) {
        for (const element of layer.children) {
          if (!(element instanceof HTMLElement)) continue;
          // The TV's mark goes where the TV is now.
          if (element.dataset.mark === "tv") {
            element.dataset.at = placeIn(tvPoseAt(tv), TV_MARK).join(",");
          }
          buildLabel(element, view, width, height, shift, depth);
        }
      }
      if (drawn < READY_AFTER) {
        drawn += 1;
        reportProgress((10 + drawn) / 12);
        if (drawn === READY_AFTER) {
          // Before the hut is shown: see how the graphics card copes with
          // it, and draw it coarser if it cannot. The quickest of a few
          // tries counts, so that a busy moment does not.
          while (renderer !== null && coarser < COARSEST) {
            const frameMs = Math.min(
              renderer.cost(picture),
              renderer.cost(picture),
              renderer.cost(picture),
            );
            if (frameMs <= HEAVY_FRAME_MS) break;
            coarser += 1;
            picture.coarser = coarser;
            renderer.draw(picture);
            console.info(
              `Hut: a frame took the graphics card ${frameMs.toFixed(1)} ms, so it is drawn coarser (step ${coarser} of ${COARSEST}).`,
            );
          }
          sizeDots();
        }
      }
    };
    request = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(request);
      headRequest.abort();
      window.clearTimeout(fontTimer);
      for (const type of BUSY_EVENTS)
        window.removeEventListener(type, onBusy, { capture: true });
      observer.disconnect();
      phoneElement.removeEventListener("click", onTap, true);
      canvasElement.removeEventListener("webglcontextlost", onLost);
      canvasElement.removeEventListener("webglcontextrestored", onRestored);
      loader?.dispose();
      renderer?.dispose();
    };
  }, [stage, canvas, phone, panel, scrolled, anchors]);
  return useCallback((renderer: PortraitRenderer | null) => {
    portrait.current = renderer;
  }, []);
}

/** `by` of the way from one point on the glass to another. */
function mix2(
  from: readonly [number, number],
  to: readonly [number, number],
  by: number,
): [number, number] {
  return [lerp(from[0], to[0], by), lerp(from[1], to[1], by)];
}
