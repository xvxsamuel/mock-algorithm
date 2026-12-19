/*
 * The hut's sounds. All of them are real recordings (who made each one is
 * in src/assets/sounds/CREDITS.md), played through one mixer in three
 * layers:
 *
 *   - the room: each thing sounds from where it stands in the hut, turns
 *     with your head, and echoes in the same small room;
 *   - outside: birds in the trees, the wind around all four walls, and
 *     steps and the camera dulled by the window glass;
 *   - the system: the feed's own machinery and the phone dying, dry and in
 *     the middle of your head, like the HUD.
 *
 * Seven loops run all the time (fire, birds, forest, wind, the whistle at the door,
 * a low rumble and the TV's hum) and `setRoom` says how the hut is, which
 * sets how loud each one is. The wall clock ticks on its own. Everything
 * else is a single sound started with `play`.
 *
 * Every loudness is in LEVELS and `balance` below, to tune by ear.
 */

import {
  CAMERA_POLE,
  CLOCK,
  DOOR,
  EAVE,
  EYE,
  HALF_DEPTH,
  HALF_WIDTH,
  STOVE,
  TALLY,
  tvPoseAt,
  WINDOW,
} from "../scene/layout";
import { lerp, radians, smoothstep, type Vec3 } from "../scene/math";
import type { RoomMarkAnchor } from "./useStory";

export type SoundName =
  | "pickup"
  | "paper"
  | "chain"
  | "clink"
  | "drag"
  | "thump"
  | "door"
  | "scratch"
  | "knock"
  | "lock"
  | "puff"
  | "ember"
  | "creak"
  | "servo"
  | "step"
  | "boot"
  | "hud"
  | "relay"
  | "geiger"
  | "static"
  | "crt"
  | "boom"
  | "tick"
  | "tock";

/** How loud each sound is next to the others. Every file sounds as loud as
    every other (scripts/sound-pipeline/build.py sees to that), so these
    numbers are the mix, loudest first. Twice a number is clearly louder
    (6 dB); a tenth more is about the smallest step you can hear. What
    happens once is loud, what happens often is quiet. */
const LEVELS: Record<SoundName, number> = {
  // The phone dies.
  boom: 5,
  crt: 3.1,
  // What happens in the room and at the window, to be noticed.
  servo: 1.8,
  knock: 2.25,
  drag: 2.25,
  door: 2,
  thump: 1.8,
  lock: 1.8,
  step: 1.8,
  pickup: 1.6,
  paper: 1.55,
  boot: 1.55,
  static: 0.9,
  puff: 1.4,
  // Small things.
  chain: 1.3,
  scratch: 1.25,
  creak: 1.1,
  clink: 1,
  hud: 0.64,
  // What keeps coming back.
  ember: 0.8,
  relay: 0.56,
  tick: 1.15,
  tock: 1.15,
  geiger: 0.28,
};

type LoopName =
  "fire" | "birds" | "forest" | "wind" | "whistle" | "rumble" | "hum";

const LOOP_NAMES: readonly LoopName[] = [
  "fire",
  "birds",
  "forest",
  "wind",
  "whistle",
  "rumble",
  "hum",
];

/** Where things sound from, in the hut's own units (scene/layout.ts). */
export const SPOTS = {
  stove: [STOVE[0] + 60, 170, STOVE[2]],
  /** The flue above the stove, where the wind rumbles. */
  chimney: [STOVE[0], EAVE, STOVE[2]],
  clock: CLOCK,
  window: [
    (WINDOW.x0 + WINDOW.x1) / 2,
    (WINDOW.y0 + WINDOW.y1) / 2,
    -HALF_DEPTH,
  ],
  /** The padlocks, down the left side of the window frame. */
  locks: [WINDOW.x0, 520, -HALF_DEPTH + 20],
  camera: CAMERA_POLE.headAt,
  /** The trees, to the left and to the right of the window. */
  treesLeft: [(WINDOW.x0 + WINDOW.x1) / 2 - 1100, 700, -HALF_DEPTH - 900],
  treesRight: [(WINDOW.x0 + WINDOW.x1) / 2 + 1100, 700, -HALF_DEPTH - 900],
  /** The gravel under the window. */
  yard: [WINDOW.x0 + 120, 120, -HALF_DEPTH - 260],
  door: [HALF_WIDTH, 380, (DOOR.z0 + DOOR.z1) / 2],
  /** Where the flyers come in under the door. */
  doormat: [HALF_WIDTH - 70, 10, (DOOR.z0 + DOOR.z1) / 2],
  /** The brass scale on the side table (SCALE_AT in scene/hut.ts). */
  scale: [815, 250, -765],
  tally: [TALLY.x + TALLY.gap, TALLY.y - 40, -HALF_DEPTH],
  /** The candle on the shelf (CANDLE in scene/hut.ts). */
  candle: [-150, 560, -HALF_DEPTH + 50],
} as const satisfies Record<string, Vec3>;

/** How far outside the walls the wind is heard from. */
const OUT = 550;

/** Outside the hut's four corners: front left and front right, then back
    right and back left. */
const CORNERS: readonly Vec3[] = [
  [-HALF_WIDTH - OUT, EAVE, -HALF_DEPTH - OUT],
  [HALF_WIDTH + OUT, EAVE, -HALF_DEPTH - OUT],
  [HALF_WIDTH + OUT, EAVE, HALF_DEPTH + OUT],
  [-HALF_WIDTH - OUT, EAVE, HALF_DEPTH + OUT],
];

/** The TV's speaker, when the TV has come `share` of the way to you. */
export function tvSpot(share: number): Vec3 {
  const { at } = tvPoseAt(share);
  return [at[0], 330, at[2]];
}

/** How the hut is right now. The loops and the clock follow it. */
export type RoomMix = {
  /** False until you pick the phone up: the room is silent. */
  live: boolean;
  /** The phone has died. */
  ended: boolean;
  /** 0 (a sunny afternoon) to 1 (night). */
  darkness: number;
  /** How strongly the feed drives disturbing effects. */
  pressure: number;
  /** How much fire is left in the stove, 1 to 0. */
  fire: number;
  /** How far the door has opened, 0 to 4. */
  door: number;
  /** How far the TV has come towards you, 0 to 1. */
  tv: number;
  /** How far through the run you are, 0 to 1. */
  arc: number;
  /** The thing in the room you are looking at: it comes forward. */
  focus: RoomMarkAnchor | null;
};

type Loop = {
  seconds: number;
  /** Where it stands. Two places are where the left and the right side of
      a stereo file stand. Four are two such pairs, each playing its own
      stretch of the file: a sound that is all around you. */
  at: Vec3 | readonly Vec3[];
  via: "room" | "glass" | "outdoors";
  /** How much of it the room echoes. */
  echo: number;
  /** What gets through of its highs, in Hz. Left out: all of them. */
  tone?: number;
};

/** `seconds` is how long each loop's file repeats after (`loop=` in
    scripts/sound-pipeline/build.py). The birds are softened by the glass
    less than the steps are: their song is all highs. */
const LOOPS: Record<LoopName, Loop> = {
  fire: { seconds: 20, at: SPOTS.stove, via: "room", echo: 0.3 },
  birds: {
    seconds: 60,
    at: [SPOTS.treesLeft, SPOTS.treesRight],
    via: "outdoors",
    echo: 0,
    tone: 4500,
  },
  forest: {
    seconds: 36,
    at: [SPOTS.treesLeft, SPOTS.treesRight],
    via: "outdoors",
    echo: 0,
    tone: 6200,
  },
  wind: { seconds: 30, at: CORNERS, via: "outdoors", echo: 0 },
  whistle: { seconds: 30, at: SPOTS.door, via: "outdoors", echo: 0 },
  rumble: { seconds: 20, at: SPOTS.chimney, via: "outdoors", echo: 0 },
  hum: { seconds: 4, at: tvSpot(0), via: "room", echo: 0.2 },
};

/** Each loop's file has this much of the loop again at both ends, so the
    silence an mp3 starts and ends with is never in the part that repeats.
    The same as LOOP_PAD in scripts/sound-pipeline/build.py. */
const LOOP_PAD = 0.5;

const MASTER = 0.8;
/** Where the volume set in the menu is kept, so that it holds after a
    reload. */
const VOLUME_KEY = "mock-algorithm:volume";
/** The volume to start at, from 0 to 1. At 1 everything plays as loud as
    it was mixed; the slider starts half way. */
export const DEFAULT_VOLUME = 0.5;
/** How loud the room's echo is, and how much of a sound is sent to it. */
const ECHO = 0.8;
const ECHO_SEND = 0.35;
/** What the window glass lets through, in Hz. */
const GLASS_HZ = 3000;
/** The room, next to the phone: while you scroll, while you look at
    something in it, and once the phone is dead. */
const ROOM_SCROLLING = 1;
const ROOM_LOOKING = 1.6;
const ROOM_AFTER = 1.5;
/** How long the room holds its breath when the phone dies. */
const END_HUSH_MS = 1600;
/** The clock recordings include 10 ms of room tone before the escapement. */
const CLOCK_ATTACK = 0.01;
/** A sound asked for before its file was ready is dropped if this late. */
const LATE = 1.5;

type Shot = {
  /** Where in the hut it comes from. Leave out for a sound in your own
      hands or in the HUD: dry, in the middle. */
  at?: Vec3;
  /** On top of the sound's own level. */
  gain?: number;
  /** Seconds from now. */
  delay?: number;
  /** Above 1 is faster and higher. */
  rate?: number;
  /** Which recording of it (from 0). Left out, any but the last one. */
  take?: number;
  /** Outside the window: dulled by the glass, with no echo. */
  outside?: boolean;
  /** How much the room echoes it. */
  echo?: number;
};

type Rig = {
  ctx: AudioContext;
  master: GainNode;
  room: GainNode;
  outdoors: GainNode;
  glass: BiquadFilterNode;
  system: GainNode;
  echo: ConvolverNode;
  clock: GainNode;
  loops: Record<LoopName, { level: GainNode; tone: BiquadFilterNode }>;
  hum: PannerNode | null;
};

// As files of their own, however small: none of them is needed before the
// first click, so none should be packed into the page's script.
const FILES = import.meta.glob<string>("../assets/sounds/*.mp3", {
  eager: true,
  query: "?no-inline",
  import: "default",
});

/** "door-2.mp3" is the second recording of "door". */
function filesOf(name: string): string[] {
  return Object.entries(FILES)
    .filter(([path]) => {
      const file = (path.split("/").pop() ?? "").replace(/\.mp3$/, "");
      return file === name || file.replace(/-\d+$/, "") === name;
    })
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, url]) => url);
}

let rig: Rig | null = null;
let volume = storedVolume();

function storedVolume(): number {
  try {
    const kept = window.localStorage.getItem(VOLUME_KEY);
    const value = kept === null ? NaN : Number(kept);
    return Number.isFinite(value)
      ? Math.min(Math.max(value, 0), 1)
      : DEFAULT_VOLUME;
  } catch {
    // No storage here (a private window, or blocked): start at the default.
    return DEFAULT_VOLUME;
  }
}

/** How loud a sound is let through at a volume, from 0 to 1. Ears hear
    loudness by ratios, so the slider squares: half way sounds about half
    as loud, not nearly as loud. */
export function gainOf(value: number): number {
  return value * value;
}
let mix: RoomMix = {
  live: false,
  ended: false,
  darkness: 0,
  pressure: 0,
  fire: 1,
  door: 0,
  tv: 0,
  arc: 0,
  focus: null,
};
let look = { yaw: 0, pitch: -18 };
/** When the phone died, and until when the outside holds still (ms). */
let endedAt: number | null = null;
let hushUntil = 0;
/** Epoch second already queued, shared across repeated calls to the mixer. */
let scheduledSecond = -1;
let pendingTick: AudioBufferSourceNode | null = null;
let paused = false;
/** When the next ember pops and the next timber creaks (ms). */
let nextEmber = 0;
let nextCreak = 0;

const downloads = new Map<string, Promise<ArrayBuffer | null>>();
const decoding = new Map<string, Promise<AudioBuffer[]>>();
const ready = new Map<string, AudioBuffer[]>();
const lastTake = new Map<string, number>();

function download(url: string): Promise<ArrayBuffer | null> {
  let wait = downloads.get(url);
  if (wait === undefined) {
    wait = fetch(url)
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .catch(() => null);
    downloads.set(url, wait);
  }
  return wait;
}

/** Starts downloading every sound, so they are there by the first click. */
export function preloadSound(): void {
  for (const url of Object.values(FILES)) void download(url);
}

/** Every recording of a sound, ready to play. */
function takesOf(ctx: AudioContext, name: string): Promise<AudioBuffer[]> {
  let wait = decoding.get(name);
  if (wait === undefined) {
    wait = Promise.all(
      filesOf(name).map(async (url) => {
        const data = await download(url);
        if (data === null) return null;
        try {
          return await ctx.decodeAudioData(data);
        } catch {
          return null;
        }
      }),
    ).then((list) => {
      const takes = list.filter((take): take is AudioBuffer => take !== null);
      ready.set(name, takes);
      return takes;
    });
    decoding.set(name, wait);
  }
  return wait;
}

/** Puts a sound at a place in the hut, for your two ears. How loud it is
    stays ours to set: the distance only changes where it comes from. */
function placed(ctx: AudioContext, at: Vec3): PannerNode {
  const node = ctx.createPanner();
  node.panningModel = "HRTF";
  node.rolloffFactor = 0;
  node.positionX.value = at[0];
  node.positionY.value = at[1];
  node.positionZ.value = at[2];
  return node;
}

const aimedAt = new WeakMap<AudioParam, number>();

/** Glides a dial to `value`, most of the way there after `seconds`. */
function aim(
  ctx: AudioContext,
  param: AudioParam,
  value: number,
  seconds: number,
): void {
  // Asked many times a second: only a new value is worth a new glide.
  if (Math.abs((aimedAt.get(param) ?? NaN) - value) < 1e-4) return;
  aimedAt.set(param, value);
  param.setTargetAtTime(value, ctx.currentTime, seconds / 3);
}

function turnHead(made: Rig): void {
  const { ctx } = made;
  const ear = ctx.listener;
  const yaw = radians(look.yaw);
  const pitch = radians(look.pitch);
  const x = Math.sin(yaw) * Math.cos(pitch);
  const y = Math.sin(pitch);
  const z = -Math.cos(yaw) * Math.cos(pitch);
  // Older Firefox has only the call, not the dials.
  if (ear.forwardX === undefined) {
    ear.setPosition(EYE[0], EYE[1], EYE[2]);
    ear.setOrientation(x, y, z, 0, 1, 0);
    return;
  }
  ear.positionX.value = EYE[0];
  ear.positionY.value = EYE[1];
  ear.positionZ.value = EYE[2];
  aim(ctx, ear.forwardX, x, 0.15);
  aim(ctx, ear.forwardY, y, 0.15);
  aim(ctx, ear.forwardZ, z, 0.15);
}

/** The last thing before the speakers. Sounds that land on the same
    moment can add up to more than the speakers take: this rounds such a
    peak off instead of letting it crackle. Anything quieter passes as is. */
function guard(ctx: AudioContext): AudioNode {
  const SOFT = 0.6;
  const REACH = 2;
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) {
    const x = ((i / (curve.length - 1)) * 2 - 1) * REACH;
    const over = Math.abs(x) - SOFT;
    curve[i] =
      over <= 0
        ? x
        : Math.sign(x) * (SOFT + (1 - SOFT) * Math.tanh(over / (1 - SOFT)));
  }
  const shrink = ctx.createGain();
  shrink.gain.value = 1 / REACH;
  const shaper = ctx.createWaveShaper();
  shaper.curve = curve;
  shaper.oversample = "2x";
  shrink.connect(shaper);
  shaper.connect(ctx.destination);
  return shrink;
}

function isSpread(at: Vec3 | readonly Vec3[]): at is readonly Vec3[] {
  return typeof at[0] !== "number";
}

function startLoop(made: Rig, name: LoopName): void {
  const { ctx } = made;
  const plan = LOOPS[name];
  const { level, tone } = made.loops[name];
  tone.type = "lowpass";
  tone.frequency.value = plan.tone ?? 18_000;
  level.gain.value = 0;
  tone.connect(level);
  // What the file plays into: once for a sound in one place, and once for
  // every two places of a sound that is spread out.
  const inputs: AudioNode[] = [];
  if (isSpread(plan.at)) {
    for (let first = 0; first < plan.at.length; first += 2) {
      // The file's left side from the one place, its right from the next.
      const sides = ctx.createChannelSplitter(2);
      plan.at.slice(first, first + 2).forEach((at, side) => {
        const place = placed(ctx, at);
        sides.connect(place, side);
        place.connect(tone);
      });
      inputs.push(sides);
    }
    level.connect(made[plan.via]);
  } else {
    const place = placed(ctx, plan.at);
    level.connect(place);
    place.connect(made[plan.via]);
    if (name === "hum") made.hum = place;
    inputs.push(tone);
  }
  if (plan.echo > 0) {
    const send = ctx.createGain();
    send.gain.value = plan.echo;
    level.connect(send);
    send.connect(made.echo);
  }
  void takesOf(ctx, `bed-${name}`).then(([buffer]) => {
    if (buffer === undefined) return;
    // Anywhere in the loop, so no two runs start on the same gust.
    const from = Math.random() * plan.seconds;
    inputs.forEach((input, copy) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = LOOP_PAD / 2;
      source.loopEnd = LOOP_PAD / 2 + plan.seconds;
      source.connect(input);
      // Each copy as far through the loop from the others as it can be, so
      // no two places ever play the same gust.
      const ahead = (copy / inputs.length) * plan.seconds;
      source.start(0, LOOP_PAD / 2 + ((from + ahead) % plan.seconds));
    });
  });
}

function build(ctx: AudioContext): Rig {
  const master = ctx.createGain();
  master.gain.value = MASTER * gainOf(volume);
  master.connect(guard(ctx));

  const room = ctx.createGain();
  room.gain.value = 0;
  room.connect(master);
  const system = ctx.createGain();
  system.connect(master);
  const outdoors = ctx.createGain();
  outdoors.connect(room);
  const glass = ctx.createBiquadFilter();
  glass.type = "lowpass";
  glass.frequency.value = GLASS_HZ;
  glass.Q.value = 0.5;
  glass.connect(outdoors);

  const echo = ctx.createConvolver();
  const echoLevel = ctx.createGain();
  echoLevel.gain.value = ECHO;
  echo.connect(echoLevel);
  echoLevel.connect(room);
  void takesOf(ctx, "room").then(([impulse]) => {
    if (impulse !== undefined) echo.buffer = impulse;
  });

  const clock = ctx.createGain();
  const clockAt = placed(ctx, SPOTS.clock);
  const clockEcho = ctx.createGain();
  clockEcho.gain.value = 0.5;
  clock.connect(clockAt);
  clockAt.connect(room);
  clock.connect(clockEcho);
  clockEcho.connect(echo);

  const loop = () => ({
    level: ctx.createGain(),
    tone: ctx.createBiquadFilter(),
  });
  const made: Rig = {
    ctx,
    master,
    room,
    outdoors,
    glass,
    system,
    echo,
    clock,
    loops: {
      fire: loop(),
      birds: loop(),
      forest: loop(),
      wind: loop(),
      whistle: loop(),
      rumble: loop(),
      hum: loop(),
    },
    hum: null,
  };
  for (const name of LOOP_NAMES) startLoop(made, name);
  // The phone first: it is the first thing you hear.
  void takesOf(ctx, "pickup");
  for (const name of Object.keys(LEVELS)) void takesOf(ctx, name);
  turnHead(made);
  balance(made);
  window.setInterval(() => direct(made), 200);
  return made;
}

/** Sets how loud everything that is always there should be right now. */
function balance(made: Rig): void {
  const { ctx, loops } = made;
  const now = ctx.currentTime * 1000;
  const { darkness, fire, tv, focus } = mix;
  const near = (anchor: RoomMarkAnchor) => (focus === anchor ? 1.8 : 1);

  // The whole room: silent before you pick the phone up, a step forward
  // while you look at it, and when the phone dies it holds its breath and
  // then is all that is left.
  const sinceEnd = endedAt === null ? null : now - endedAt;
  if (!mix.live) aim(ctx, made.room.gain, 0, 0.3);
  else if (sinceEnd === null)
    aim(ctx, made.room.gain, focus ? ROOM_LOOKING : ROOM_SCROLLING, 1.2);
  else if (sinceEnd < END_HUSH_MS) aim(ctx, made.room.gain, 0.03, 0.08);
  else aim(ctx, made.room.gain, ROOM_AFTER, 4);

  const hushed = now < hushUntil;
  aim(ctx, made.outdoors.gain, hushed ? 0.05 : 1, hushed ? 0.5 : 2.5);

  // Birds while there is daylight; the wind takes over as it gets dark.
  // (Each of their places reaches both ears, so they need less than the
  // other loops for the same loudness: the more places, the less.)
  aim(
    ctx,
    loops.birds.level.gain,
    0.25 * (1 - smoothstep(0.05, 0.5, darkness)) * near("window"),
    2,
  );
  // Leaves and insects carry the quiet gap between birdsong and the wind.
  const evening = smoothstep(0.05, 0.52, darkness);
  const night = smoothstep(0.55, 0.96, darkness);
  aim(
    ctx,
    loops.forest.level.gain,
    (0.13 + 0.12 * evening) * (1 - 0.9 * night) * near("window"),
    2.5,
  );
  aim(ctx, loops.forest.tone.frequency, 6200 - 3000 * night, 2);
  // Two slow, unequal periods keep the gusts independent of the file loop.
  const gust = 1 + 0.17 * Math.sin(now / 3700) + 0.1 * Math.sin(now / 1930);
  aim(ctx, loops.wind.tone.frequency, 900 + 1700 * gust + 1000 * night, 2);
  aim(
    ctx,
    loops.wind.level.gain,
    (0.025 + 0.15 * smoothstep(0.12, 0.9, darkness)) * gust * near("window"),
    2,
  );
  aim(ctx, loops.rumble.level.gain, 0.37 * mix.pressure ** 1.6, 2);
  // It whistles through the door as far as the door stands open.
  aim(
    ctx,
    loops.whistle.level.gain,
    0.31 * (mix.door / 4) ** 1.2 * gust * near("door"),
    2,
  );
  // The fire gets quieter and duller as it burns down.
  aim(
    ctx,
    loops.fire.level.gain,
    0.45 * (0.11 + 0.89 * fire) * near("fire"),
    2,
  );
  aim(ctx, loops.fire.tone.frequency, 2500 + 9000 * fire, 2);
  // The TV hums from the start, far off and muffled. Each step closer it
  // is louder and sharper.
  aim(ctx, loops.hum.level.gain, (0.05 + 0.34 * tv ** 1.2) * near("tv"), 2);
  aim(ctx, loops.hum.tone.frequency, 900 + 7000 * tv, 2);
  if (made.hum !== null) {
    const at = tvSpot(tv);
    aim(ctx, made.hum.positionX, at[0], 2);
    aim(ctx, made.hum.positionZ, at[2], 2);
  }
  aim(ctx, made.clock.gain, (0.8 + 0.35 * mix.arc) * near("clock"), 1.2);
}

/** Runs a few times a second: keeps the clock ticking, and lets the fire
    pop and the timber creak now and then. */
function direct(made: Rig): void {
  const { ctx } = made;
  if (paused) return;
  balance(made);
  if (!mix.live || volume === 0 || ctx.state !== "running") return;
  scheduleClock(made);

  const now = ctx.currentTime * 1000;
  // A dying fire pops: the lower it burns, the longer between pops.
  if (mix.fire < 0.5 && !mix.ended && now >= nextEmber) {
    if (nextEmber > 0) {
      play("ember", { at: SPOTS.stove, gain: 0.6 + Math.random() * 0.4 });
    }
    nextEmber =
      now + lerp(16_000, 7000, mix.fire / 0.5) * (0.5 + Math.random());
  }
  // At night the timber works, somewhere in the walls or the roof.
  if (mix.pressure > 0.5 && now >= nextCreak) {
    if (nextCreak > 0) {
      play("creak", {
        at: [
          (Math.random() * 2 - 1) * HALF_WIDTH,
          500 + Math.random() * 600,
          (Math.random() * 2 - 1) * HALF_DEPTH,
        ],
        gain: 0.6 + Math.random() * 0.5,
        echo: 0.5,
      });
    }
    nextCreak = now + 20_000 + Math.random() * 30_000;
  }
}

/** Schedule against the same whole seconds the hands display. Recompute the
 * deadline after tab suspension or a system time change, with no catch-up. */
function scheduleClock({ ctx, clock }: Rig): void {
  const wall = Date.now() / 1000;
  const second = Math.floor(wall) + 1;
  if (second === scheduledSecond || second - wall > 0.6) return;
  const name = second % 2 === 0 ? "tick" : "tock";
  const takes = ready.get(name);
  if (!takes?.length) return;
  const source = ctx.createBufferSource();
  // Cycle through all eight recorded pairs before reusing one.
  source.buffer = takes[Math.floor(second / 2) % takes.length];
  const level = ctx.createGain();
  level.gain.value = LEVELS[name];
  source.connect(level);
  level.connect(clock);
  source.onended = () => level.disconnect();
  const latency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  source.start(
    ctx.currentTime + Math.max(0, second - wall - CLOCK_ATTACK - latency),
  );
  scheduledSecond = second;
  pendingTick = source;
}

/** Freeze loops and scheduled effects together. The wall clock alone
 * follows local time, so discard the old tick and resync on resume. */
export function pauseSound(next: boolean): void {
  if (paused === next) return;
  paused = next;
  if (!rig) return;
  if (paused) {
    pendingTick?.stop();
    pendingTick = null;
    scheduledSecond = -1;
    void rig.ctx.suspend();
  } else {
    void rig.ctx.resume();
  }
}

/** Starts audio. Browsers only allow it after a click or a key. */
export function unlockSound(): void {
  if (paused) return;
  if (rig !== null) {
    if (rig.ctx.state === "suspended") void rig.ctx.resume();
    return;
  }
  if (typeof window.AudioContext !== "function") return;
  rig = build(new window.AudioContext());
}

/** Sets how loud the room is, from 0 (silent) to 1, and keeps it. */
export function setVolume(value: number): void {
  volume = Math.min(Math.max(value, 0), 1);
  try {
    window.localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // Not kept, then; it still holds until the page is closed.
  }
  if (rig !== null)
    aim(rig.ctx, rig.master.gain, MASTER * gainOf(volume), 0.15);
}

export function getVolume(): number {
  return volume;
}

/** Tells the mixer how the hut is. Call it whenever something changes. */
export function setRoom(next: RoomMix): void {
  if (rig && next.ended && !mix.ended) endedAt = rig.ctx.currentTime * 1000;
  if (!next.ended) endedAt = null;
  if (next.live && !mix.live) {
    nextEmber = 0;
    nextCreak = 0;
  }
  mix = next;
  if (rig !== null) balance(rig);
}

/** Which way you are looking, in degrees, as the hut's camera has it. */
export function setListener(yaw: number, pitch: number): void {
  look = { yaw, pitch };
  if (rig !== null) turnHead(rig);
}

/** Everything outside goes quiet for a while. */
export function hushOutside(seconds: number): void {
  if (!rig) return;
  hushUntil = (rig.ctx.currentTime + seconds) * 1000;
  balance(rig);
}

function start(
  made: Rig,
  name: SoundName,
  takes: AudioBuffer[],
  shot: Shot,
  late: number,
): number {
  if (takes.length === 0) return 0;
  const { ctx } = made;
  let take = shot.take;
  if (take === undefined) {
    // Never the same recording twice in a row.
    take = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && take === lastTake.get(name)) {
      take = (take + 1) % takes.length;
    }
  }
  take = Math.min(Math.max(take, 0), takes.length - 1);
  lastTake.set(name, take);
  const buffer = takes[take];

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  // And never quite the same: a touch higher or lower, louder or softer.
  const rate = (shot.rate ?? 1) * (0.97 + Math.random() * 0.06);
  source.playbackRate.value = rate;
  const level = ctx.createGain();
  level.gain.value =
    LEVELS[name] * (shot.gain ?? 1) * (0.9 + Math.random() * 0.2);
  source.connect(level);
  const nodes: AudioNode[] = [level];
  if (shot.at === undefined) {
    level.connect(made.system);
  } else {
    const place = placed(ctx, shot.at);
    level.connect(place);
    place.connect(shot.outside ? made.glass : made.room);
    nodes.push(place);
    const echo = shot.echo ?? (shot.outside ? 0 : ECHO_SEND);
    if (echo > 0) {
      const send = ctx.createGain();
      send.gain.value = echo;
      level.connect(send);
      send.connect(made.echo);
      nodes.push(send);
    }
  }
  source.onended = () => {
    for (const node of nodes) node.disconnect();
  };
  source.start(ctx.currentTime + 0.01 + Math.max((shot.delay ?? 0) - late, 0));
  return buffer.duration / rate;
}

/**
 * Plays a sound, and says how long it lasts in seconds (0 when nothing
 * plays yet: before the first click, at no volume, or its file still loading).
 */
export function play(name: SoundName, shot: Shot = {}): number {
  const made = rig;
  if (paused || made === null || volume === 0) return 0;
  const takes = ready.get(name);
  if (takes !== undefined) return start(made, name, takes, shot, 0);
  // Asked for before its file was ready, like the phone on the first click.
  const asked = made.ctx.currentTime;
  void takesOf(made.ctx, name).then((loaded) => {
    const late = made.ctx.currentTime - asked;
    if (late < LATE) start(made, name, loaded, shot, late);
  });
  return 0;
}
