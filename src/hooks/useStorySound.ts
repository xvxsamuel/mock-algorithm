import { useEffect, useLayoutEffect, useRef } from "react";
import { tvShareOf, tvStepsTaken } from "../algorithm/story";
import { clamp } from "../scene/math";
import { stoveLight } from "../scene/time";
import {
  hushOutside,
  pauseSound,
  play,
  preloadSound,
  setListener,
  setRoom,
  SPOTS,
  tvSpot,
  unlockSound,
} from "./sound";
import type { Look } from "./useHutScene";
import { scaleNotchOf, type RoomMarkAnchor, type StoryState } from "./useStory";

/** What the sounds need to know that the storyboard does not. */
type Scene = {
  /** You have picked the phone up. */
  entered: boolean;
  paused: boolean;
  ended: boolean;
  /** Videos you have left behind. */
  pulls: number;
  look: Look;
  /** The thing in the room you are looking at. */
  focus: RoomMarkAnchor | null;
};

type Snapshot = {
  entered: boolean;
  ended: boolean;
  pulls: number;
  /** It has started its file on you. */
  tracking: boolean;
  /** The pop-up on screen, and whether it is a red one. */
  tag: string | null;
  tagRed: boolean;
  doorStep: number;
  flyers: number;
  lastFlyer: "ad" | "red" | null;
  tvSteps: number;
  locks: number;
  eyes: boolean;
  /** The scales' notch: they clink when they pass one. */
  scale: number | null;
  redTallies: number;
  cases: boolean;
};

/** The camera outside turns to you over your first videos. */
const CAMERA_TURNS = 6;
/** The door opens in this many steps. The last one is the ending's. */
const DOOR_STEPS = 4;

/** The phone dies in your hand, and the room is all that is left. */
function die(): void {
  play("crt");
  play("boom");
  play("thump", { take: 0, gain: 2 });
  // The room holds its breath. Then the candle goes out, and the door
  // swings open the rest of the way.
  play("puff", { at: SPOTS.candle, delay: 2.4 });
  play("door", { at: SPOTS.door, take: DOOR_STEPS - 1, delay: 3.4 });
}

/** Plays what changed in the hut between two looks at it. */
function cue(last: Snapshot, next: Snapshot): void {
  const tv = tvSpot(tvShareOf(next.tvSteps - 1));

  if ((next.entered && !last.entered) || (last.ended && !next.ended)) {
    play("pickup");
  }
  if (next.ended && !last.ended) die();
  // A single channel change introduces the reports, including after the recap.
  if (next.cases && !last.cases) {
    play("static", { at: tv, take: 0 });
    play("relay", { at: tv, delay: 0.02 });
  }
  if (next.ended || !next.entered) return;

  if (next.pulls > last.pulls) {
    if (next.pulls <= CAMERA_TURNS) {
      play("servo", { at: SPOTS.camera, outside: true });
    }
    // One note in your file for every video you leave.
    if (next.tracking) play("geiger", { delay: 0.25 });
  }
  if (next.tracking && !last.tracking) play("boot");
  if (next.tag !== null && next.tag !== last.tag && next.tag !== "tracking") {
    play("hud", next.tagRed ? { rate: 0.8, gain: 1.3 } : {});
    if (next.tagRed) play("relay", { delay: 0.06 });
  }

  if (next.flyers > last.flyers) {
    // Propaganda lands heavier than an ad.
    play(
      "paper",
      next.lastFlyer === "red"
        ? { at: SPOTS.doormat, rate: 0.78, gain: 1.3 }
        : { at: SPOTS.doormat },
    );
  }
  if (next.scale !== null && next.scale !== last.scale) {
    play("chain", { at: SPOTS.scale });
    play("clink", { at: SPOTS.scale, delay: 0.3 });
  }
  if (next.tvSteps > last.tvSteps) {
    // Each step it is dragged closer: louder, and with less room around it.
    const near = clamp((next.tvSteps - 1) / 4, 0, 1);
    const echo = 0.45 - 0.3 * near;
    const dragged = play("drag", {
      at: tv,
      take: next.tvSteps - 1,
      gain: 0.75 + 0.5 * near,
      echo,
    });
    play("thump", {
      at: tv,
      take: 1,
      delay: Math.max(dragged - 0.3, 1),
      gain: 0.6 + 0.6 * near,
      echo,
    });
  }
  if (next.doorStep > last.doorStep && next.doorStep < DOOR_STEPS) {
    // A longer creak every time.
    play("door", { at: SPOTS.door, take: next.doorStep - 1 });
  }
  if (next.redTallies > last.redTallies) {
    // One gouge, or a flurry when many marks turn red at once.
    const marks = Math.min(next.redTallies - last.redTallies, 3);
    for (let i = 0; i < marks; i++) {
      play("scratch", { at: SPOTS.tally, delay: i * 0.24, take: i });
    }
  }
  if (next.eyes && !last.eyes) {
    // Everything outside stops. Then something taps on the glass.
    hushOutside(3.4);
    play("knock", { at: SPOTS.window, delay: 3, echo: 0.5 });
  }
  for (let i = 0; i < next.locks - last.locks; i++) {
    // Someone walks up outside, and a padlock snaps shut on the window.
    const at = i * 1.2;
    play("step", { at: SPOTS.yard, outside: true, delay: at });
    play("step", { at: SPOTS.yard, outside: true, delay: at + 0.45 });
    play("lock", { at: SPOTS.locks, delay: at + 0.95 });
  }
}

/**
 * Plays the hut's sounds: tells the mixer how the room is, and starts a
 * sound whenever the storyboard changes something in it.
 */
export function useStorySound(story: StoryState, scene: Scene): void {
  const before = useRef<Snapshot | null>(null);

  useLayoutEffect(() => {
    pauseSound(!scene.entered || scene.paused);
  }, [scene.entered, scene.paused]);

  useEffect(() => {
    preloadSound();
    const unlock = () => unlockSound();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const { room } = story;
  const { entered, ended, focus } = scene;
  const shown = story.showing.at(0);
  const now: Snapshot = {
    entered,
    ended,
    pulls: scene.pulls,
    tracking: story.fired.tracking !== undefined,
    tag: shown?.key ?? null,
    tagRed: shown?.tone === "red",
    doorStep: Math.floor(room.doorStep),
    flyers: room.flyers.length,
    lastFlyer: room.flyers.at(-1) ?? null,
    tvSteps: tvStepsTaken(room.tv),
    locks: room.locks,
    eyes: room.eyes,
    scale: scaleNotchOf(room.scale),
    redTallies: room.tallyRed.filter(Boolean).length,
    cases: room.caseIndex !== null,
  };
  const key = JSON.stringify(now);

  useEffect(() => {
    const next = JSON.parse(key) as Snapshot;
    const last = before.current;
    before.current = next;
    if (last !== null) cue(last, next);
  }, [key]);

  // The stove as the hut draws it (useHutScene), without the persona's tint.
  const fire = stoveLight(room.fire, room.darkness);
  const { darkness, pressure, doorStep, tv, arcProgress } = room;
  useEffect(() => {
    setRoom({
      live: entered,
      ended,
      darkness,
      pressure,
      fire,
      door: doorStep,
      tv,
      arc: arcProgress,
      focus,
    });
  }, [
    entered,
    ended,
    darkness,
    pressure,
    fire,
    doorStep,
    tv,
    arcProgress,
    focus,
  ]);

  const { yaw, pitch } = scene.look;
  useEffect(() => {
    setListener(yaw, pitch);
  }, [yaw, pitch]);
}
