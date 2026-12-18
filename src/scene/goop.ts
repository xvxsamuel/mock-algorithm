/*
 * The dark stuff that lives in the hut's things. When the feed has something
 * to tell you, it grows out of the object the news is about, as a tendril
 * that carries a wooden board over to you, and creeps round the board's
 * edges while it hangs there.
 *
 * Drawn on a small canvas that the page scales up without smoothing, so it
 * comes out in the same coarse pixels as the hut. Everything moves in steps.
 */

/** One pixel of goop is this many pixels of the page. */
export const GOOP_PIXEL = 3;

/** A rectangle on the page, in page pixels. */
export type GoopBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** What the goop is carrying: nothing special, something it learned
    (cyan), or something it is doing to you (red). */
export type GoopTone = "plain" | "cyan" | "red";

export type GoopTendril = {
  /** Where it grows from: the object, in page pixels. */
  from: readonly [number, number];
  /** Where it holds the board. */
  to: readonly [number, number];
  /** How far it has grown from the object, 0 to 1. */
  grow: number;
  tone: GoopTone;
  /** Thicker than usual above 1, thinner below. */
  weight: number;
  /** Any number: tells one tendril's wobble from another's. */
  seed: number;
};

export type GoopBoard = {
  box: GoopBox;
  /** How far the goop has crept round it, 0 to 1. */
  show: number;
  /** Where on its edge the tendril holds it, if one does. */
  grip: readonly [number, number] | null;
  tone: GoopTone;
  seed: number;
};

export type GoopRoot = {
  at: readonly [number, number];
  /** 0 to 1. */
  size: number;
  tone: GoopTone;
  seed: number;
};

export type GoopPicture = {
  /** Seconds, from any start. */
  time: number;
  tendrils: readonly GoopTendril[];
  boards: readonly GoopBoard[];
  roots: readonly GoopRoot[];
  /** Never drawn over: the phone's screen. */
  keepOut: GoopBox | null;
  /** Every board on the page. The goop passes behind them, and only creeps
      over the rim of the ones it holds. */
  solids: readonly GoopBox[];
  /** How far the session has gone, 0 to 1: there is more of it later on. */
  depth: number;
  /** No wobble, no drips. */
  still: boolean;
};

const BODY = "#0b0709";
const RIM = "#2c1c2b";
const SHINE = "#4a3348";
const TONES: Record<GoopTone, string | null> = {
  plain: null,
  cyan: "#25f4ee",
  red: "#fe2c55",
};

/** Moves this many times a second. */
const STEPS_PER_SECOND = 10;
/** How far over a board's rim the goop holding it creeps, in goop pixels. */
const CREEP = 3;

type Disc = readonly [x: number, y: number, r: number];
type Dot = readonly [x: number, y: number, colour: string];

/** A number from 0 to 1 that is always the same for the same `n`. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Like `hash`, but changing smoothly as `x` does. */
function noise(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(seed * 17 + i);
  const b = hash(seed * 17 + i + 1);
  return a + (b - a) * (f * f * (3 - 2 * f));
}

/** The goop's clock: it only ticks a few times a second. */
function stepped(seconds: number, still: boolean): number {
  return still ? 0 : Math.floor(seconds * STEPS_PER_SECOND) / STEPS_PER_SECOND;
}

function fillDisc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
): void {
  if (r <= 0) {
    ctx.fillRect(x, y, 1, 1);
    return;
  }
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy) + 0.4);
    ctx.fillRect(x - half, y + dy, half * 2 + 1, 1);
  }
}

/** A drop that swells on the underside of something, lets go and falls. */
function drip(
  discs: Disc[],
  x: number,
  y: number,
  time: number,
  seed: number,
  reach: number,
): void {
  const cycle = (time * (0.35 + hash(seed) * 0.25) + hash(seed + 1) * 3) % 3;
  if (cycle < 1.2) {
    const length = Math.floor((cycle / 1.2) * reach);
    for (let i = 0; i <= length; i++) discs.push([x, y + i, i < 2 ? 1 : 0]);
    discs.push([x, y + length + 1, length > reach * 0.5 ? 1 : 0]);
  } else if (cycle < 1.9) {
    const fallen = Math.floor(((cycle - 1.2) / 0.7) ** 2 * reach * 3);
    discs.push([x, y + reach + fallen, 1]);
    for (let i = 0; i < reach * 0.4; i++) discs.push([x, y + i, 0]);
  }
}

/** The line a tendril hangs along, in goop pixels. */
type Curve = {
  xs: readonly [number, number, number, number];
  ys: readonly [number, number, number, number];
  length: number;
  /** Across the tendril: the way a strand winding round it leans. */
  nx: number;
  ny: number;
};

type Hung = Pick<GoopTendril, "from" | "to" | "seed">;

function curveOf(tendril: Hung, time: number, still: boolean): Curve | null {
  const { seed } = tendril;
  const x0 = tendril.from[0] / GOOP_PIXEL;
  const y0 = tendril.from[1] / GOOP_PIXEL;
  const x3 = tendril.to[0] / GOOP_PIXEL;
  const y3 = tendril.to[1] / GOOP_PIXEL;
  const dx = x3 - x0;
  const dy = y3 - y0;
  const length = Math.hypot(dx, dy);
  if (length < 2) return null;
  const nx = -dy / length;
  const ny = dx / length;
  // It hangs under its own weight and never holds quite still.
  const sag = Math.min(length * 0.18, 22);
  const sway = still ? 0 : Math.min(length * 0.08, 7);
  const w1 = Math.sin(time * 1.3 + seed * 6.1) * sway;
  const w2 = Math.sin(time * 1.1 + seed * 3.7 + 2) * sway;
  return {
    xs: [x0, x0 + dx * 0.33 + nx * w1, x0 + dx * 0.66 + nx * w2, x3],
    ys: [
      y0,
      y0 + dy * 0.33 + ny * w1 + sag,
      y0 + dy * 0.66 + ny * w2 + sag,
      y3,
    ],
    length,
    nx,
    ny,
  };
}

function pointOn(curve: Curve, u: number): readonly [number, number] {
  const v = 1 - u;
  const a = v * v * v;
  const b = 3 * v * v * u;
  const c = 3 * v * u * u;
  const d = u * u * u;
  const { xs, ys } = curve;
  return [
    a * xs[0] + b * xs[1] + c * xs[2] + d * xs[3],
    a * ys[0] + b * ys[1] + c * ys[2] + d * ys[3],
  ];
}

/**
 * Where the growing end of a tendril is right now, in page pixels: a board
 * it is carrying rides there.
 */
export function tendrilTip(
  tendril: GoopTendril,
  seconds: number,
  still: boolean,
): readonly [number, number] {
  const curve = curveOf(tendril, stepped(seconds, still), still);
  if (curve === null) return tendril.to;
  const [x, y] = pointOn(curve, Math.min(Math.max(tendril.grow, 0), 1));
  return [Math.round(x) * GOOP_PIXEL, Math.round(y) * GOOP_PIXEL];
}

function tendrilDiscs(
  tendril: GoopTendril,
  time: number,
  depth: number,
  still: boolean,
  discs: Disc[],
  shine: Dot[],
  sparks: Dot[],
): void {
  const { seed } = tendril;
  const grow = Math.min(Math.max(tendril.grow, 0), 1);
  if (grow <= 0) return;
  const curve = curveOf(tendril, time, still);
  if (curve === null) return;
  const { length } = curve;

  const thick = tendril.weight * (1.05 + 0.5 * depth);
  const tone = TONES[tendril.tone];
  // A lump that travels down it to the board, like a swallow.
  const lump = still ? 2 : (time * 0.32 + hash(seed) * 2) % 1.5;
  // Knuckles, where it has grown in fits.
  const knuckles = [
    0.24 + hash(seed + 3) * 0.08,
    0.5,
    0.74 - hash(seed + 4) * 0.08,
  ];
  const count = Math.ceil(length * 1.15);
  let lowest: readonly [number, number, number] = [
    Math.round(curve.xs[0]),
    Math.round(curve.ys[0]),
    0,
  ];
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    if (u > grow) break;
    const v = 1 - u;
    const [x, y] = pointOn(curve, u);
    const near = Math.max(0, 1 - Math.abs(u - lump) / 0.07);
    const knuckle = knuckles.some((k) => Math.abs(u - k) * length < 1.2)
      ? 0.9
      : 0;
    const r = Math.round(
      thick * (0.7 + 1.7 * v * v * v + 1.1 * u ** 5) + near * 0.9 + knuckle,
    );
    const px = Math.round(x);
    const py = Math.round(y);
    discs.push([px, py, r]);
    if (py > lowest[1]) lowest = [px, py, r];
    if (r >= 1 && i % 5 === 2) shine.push([px - 1, py - r, SHINE]);
    if (tone !== null && near > 0.6 && r >= 1) sparks.push([px, py, tone]);
  }
  // A thin strand that winds round it.
  if (length > 16) {
    const lean = Math.min(length * 0.1, 5) * (hash(seed + 7) > 0.5 ? 1 : -1);
    const turns = Math.max(1, Math.round(length / 34));
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      if (u > grow) break;
      const [x, y] = pointOn(curve, u);
      const off = Math.sin(u * Math.PI * turns) * lean;
      if (Math.abs(off) < 1.5) continue;
      discs.push([
        Math.round(x + curve.nx * off),
        Math.round(y + curve.ny * off),
        0,
      ]);
    }
  }
  // The tip, feeling its way while it is still growing.
  if (grow < 1) {
    const [x, y] = pointOn(curve, grow);
    discs.push([Math.round(x), Math.round(y), Math.round(thick) + 1]);
  }
  if (!still && grow >= 1 && length > 26) {
    drip(
      discs,
      lowest[0],
      lowest[1] + lowest[2],
      time,
      seed + 9,
      6 + depth * 5,
    );
  }
}

function boardDiscs(
  board: GoopBoard,
  time: number,
  depth: number,
  still: boolean,
  discs: Disc[],
  shine: Dot[],
  sparks: Dot[],
): void {
  const show = Math.min(Math.max(board.show, 0), 1);
  if (show <= 0) return;
  const left = Math.round(board.box.left / GOOP_PIXEL);
  const top = Math.round(board.box.top / GOOP_PIXEL);
  const right = Math.round(board.box.right / GOOP_PIXEL);
  const bottom = Math.round(board.box.bottom / GOOP_PIXEL);
  const gripX = board.grip === null ? null : board.grip[0] / GOOP_PIXEL;
  const gripY = board.grip === null ? null : board.grip[1] / GOOP_PIXEL;
  const drift = still ? 0 : time * 0.22;
  const much = 0.7 + 0.55 * depth;
  const tone = TONES[board.tone];
  // It crawls round the board from where the tendril holds it.
  const reach = show * (Math.hypot(right - left, bottom - top) + 10);

  // In patches, not all the way round: thickest where the tendril holds
  // on, at the corners, and underneath, where it pools. Thin on top.
  const wide = right - left;
  const tall = bottom - top;
  const edge = (x: number, y: number, along: number, lift: number) => {
    const n =
      0.7 * noise(board.seed, along * 0.045 + drift) +
      0.3 * noise(board.seed + 5, along * 0.17 - drift * 1.6);
    let r = (n - 0.5) * 16 * much + lift;
    const corner =
      Math.min(x - left, right - x) + Math.min(y - top, bottom - y);
    if (corner < 6) r += (1 - corner / 6) * 2.2;
    if (gripX !== null && gripY !== null) {
      const d = Math.hypot(x - gripX, y - gripY);
      if (d > reach) return;
      r = Math.min(r, (reach - d) / 3);
      if (d < 18) r += (1 - d / 18) * 4;
    } else {
      r *= show;
    }
    if (r < 0.35) return;
    const size = Math.min(Math.round(r), 7);
    discs.push([x, y, size]);
    if (size >= 3 && along % 7 === 0) shine.push([x - 1, y - size + 1, SHINE]);
    if (tone !== null && size >= 3 && hash(board.seed + along) > 0.93) {
      sparks.push([x + (hash(along) > 0.5 ? size : -size), y, tone]);
    }
  };
  for (let i = 0; i <= wide; i++) edge(left + i, top, i, -0.9);
  for (let i = 0; i <= tall; i++) edge(right, top + i, wide + i, 0);
  for (let i = 0; i <= wide; i++) edge(right - i, bottom, wide + tall + i, 1);
  for (let i = 0; i <= tall; i++) {
    edge(left, bottom - i, wide * 2 + tall + i, 0);
  }

  if (still || show < 1) return;
  const drops = 2 + Math.round(depth * 3);
  for (let i = 0; i < drops; i++) {
    const x = Math.round(
      left + 4 + hash(board.seed * 3 + i) * Math.max(right - left - 8, 1),
    );
    drip(discs, x, bottom + 2, time, board.seed + i * 7, 4 + depth * 6);
  }
}

function rootDiscs(
  root: GoopRoot,
  time: number,
  still: boolean,
  discs: Disc[],
  sparks: Dot[],
): void {
  const size = Math.min(Math.max(root.size, 0), 1);
  if (size <= 0) return;
  const x = root.at[0] / GOOP_PIXEL;
  const y = root.at[1] / GOOP_PIXEL;
  // A clump where it comes out of the thing.
  for (let i = 0; i < 6; i++) {
    const angle = hash(root.seed + i) * Math.PI * 2;
    const far = hash(root.seed + i + 20) * 5 * size;
    const beat = still ? 0 : Math.sin(time * 2.2 + i * 1.7) * 0.7;
    const r = Math.round((1.3 + hash(root.seed + i + 40) * 2.2) * size + beat);
    discs.push([
      Math.round(x + Math.cos(angle) * far),
      Math.round(y + Math.sin(angle) * far * 0.8),
      r,
    ]);
  }
  // And thin feelers, spreading over it.
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5 + hash(root.seed + i + 60) * 0.16) * Math.PI * 2;
    const long = (5 + hash(root.seed + i + 80) * 6) * size;
    const curl = hash(root.seed + i + 90) > 0.5 ? 1 : -1;
    for (let s = 3; s <= long; s++) {
      const bend = angle + curl * (s / 26);
      discs.push([
        Math.round(x + Math.cos(bend) * s),
        Math.round(y + Math.sin(bend) * s * 0.8),
        s < long * 0.35 ? 1 : 0,
      ]);
    }
  }
  const tone = TONES[root.tone];
  if (tone !== null && size >= 1) {
    sparks.push([Math.round(x), Math.round(y), tone]);
  }
}

/** Leaves `box`, drawn in by `inset` goop pixels, out of what is painted next. */
function cutOut(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  box: GoopBox,
  inset: number,
): void {
  const left = Math.round(box.left / GOOP_PIXEL) + inset;
  const top = Math.round(box.top / GOOP_PIXEL) + inset;
  const right = Math.round(box.right / GOOP_PIXEL) - inset;
  const bottom = Math.round(box.bottom / GOOP_PIXEL) - inset;
  if (right <= left || bottom <= top) return;
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip("evenodd");
}

/**
 * Draws one frame of goop. The canvas is `width` by `height` goop pixels:
 * the page's size divided by GOOP_PIXEL.
 */
export function drawGoop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  picture: GoopPicture,
): void {
  ctx.clearRect(0, 0, width, height);
  const time = stepped(picture.time, picture.still);
  const depth = Math.min(Math.max(picture.depth, 0), 1);
  // What reaches across the room, and what clings to the boards.
  const reaching: Disc[] = [];
  const clinging: Disc[] = [];
  const shine: Dot[] = [];
  const sparks: Dot[] = [];
  const glints: Dot[] = [];
  for (const root of picture.roots) {
    rootDiscs(root, time, picture.still, reaching, sparks);
  }
  for (const tendril of picture.tendrils) {
    tendrilDiscs(tendril, time, depth, picture.still, reaching, shine, sparks);
  }
  for (const board of picture.boards) {
    boardDiscs(board, time, depth, picture.still, clinging, glints, glints);
  }
  if (reaching.length === 0 && clinging.length === 0) return;

  // Tendrils pass behind every board; what clings to a board shows on its
  // rim. A lighter rim goes down first, so it still shows in a dark room.
  const paint = (
    discs: readonly Disc[],
    inset: number,
    colour: string,
    grow: number,
    dots: readonly Dot[],
  ) => {
    if (discs.length === 0) return;
    ctx.save();
    if (picture.keepOut !== null) {
      cutOut(ctx, width, height, picture.keepOut, 0);
    }
    for (const box of picture.solids) cutOut(ctx, width, height, box, inset);
    ctx.fillStyle = colour;
    for (const [x, y, r] of discs) fillDisc(ctx, x, y, r + grow);
    for (const [x, y, dot] of dots) {
      ctx.fillStyle = dot;
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.restore();
  };
  paint(reaching, 0, RIM, 1, []);
  paint(clinging, CREEP, RIM, 1, []);
  paint(reaching, 0, BODY, 0, [...shine, ...sparks]);
  paint(clinging, CREEP, BODY, 0, glints);
}
