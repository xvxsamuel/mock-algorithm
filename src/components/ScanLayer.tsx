import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  Anchor,
  ProbeData,
  RoomMarkAnchor,
  ScanTag as ScanTagData,
} from "../hooks/useStory";
import {
  drawGoop,
  GOOP_PIXEL,
  tendrilTip,
  type GoopBoard,
  type GoopBox,
  type GoopRoot,
  type GoopTendril,
  type GoopTone,
} from "../scene/goop";
import ObjectProbe from "./ObjectProbe";
import PixelIcon from "./PixelIcon";
import ScanTag from "./ScanTag";

type Rect = GoopBox;
type Point = readonly [number, number];

const EDGE = 16;
const GAP = 28;
const NEAR = 10;
const PLATE = 14;
const CORNER = 34;
/** How far a board hangs from the object it grew out of. */
const BOARD_GAP = 58;
/** A tendril takes this long to carry its board out of the object, the goop
    this long to creep round the board, and both this long to go back. */
const GROW_MS = 520;
const HALO_MS = 420;
const LEAVE_MS = 460;
/** The carrying happens in this many jumps. */
const RIDE_STEPS = 8;
/** A board swings on its tendril as it stops: degrees, one after another. */
const SETTLE = [-2.2, 1.4, -0.6];
const SETTLE_MS = 270;
/** A board stays where it was put unless another place is better by this
    much: enough not to hop about while you look around, not so much that
    it is left in a corner when the place beside its object is free again. */
const STAY = 900;
/** How quickly a board follows its object when you look around (0 to 1). */
const FOLLOW = 0.22;
/** The goop shows on the things you can point at one after another, this
    far apart, and each swells for this long as it does. */
const WAKE_GAP_MS = 260;
const WAKE_MS = 700;
/** Where on each thing its goop sits, as a share of the way across and
    down the part of it you can point at: on the thing, off its face. */
const BUD: Record<RoomMarkAnchor, Point> = {
  clock: [0.86, 0.16],
  tally: [0.56, 0.76],
  tv: [0.92, 0.97],
  scale: [0.84, 0.14],
  window: [0.9, 0.22],
  fire: [0.88, 0.1],
  door: [0.12, 0.2],
  body: [0.5, 0.2],
};
/** The hand that leads you to a thing is this big, and its fingertip is
    this far from its own left edge. */
const HAND = 36;
const HAND_TIP = 10;

/** A board that stays: `anchor` is the object in the room it hangs from. */
export type DockItem = {
  key: string;
  node: ReactNode;
  anchor?: Anchor;
  tone?: "cyan" | "red";
};

type Spot = { x: number; y: number; pick: number };
/** How far along a board is: `grow` out of its object (0 to 1), `show` of
    the goop round it (0 to 1), and `held` milliseconds since it arrived. */
type Phase = { grow: number; show: number; held: number };
/** Where a tendril has hold of a board, and where its end is right now. */
type Hold = { grip: Point; tip: Point };

function anchorRect(anchor: Anchor, origin: DOMRect): Rect | null {
  const element =
    anchor === "phone"
      ? document.querySelector(".room-phone-body")
      : document.querySelector(`[data-mark="${anchor}"]`);
  if (!(element instanceof HTMLElement)) return null;
  if (element.style.visibility === "hidden") return null;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return localRect(rect, origin);
}

function localRect(rect: DOMRect, origin: DOMRect): Rect {
  return {
    left: rect.left - origin.left,
    top: rect.top - origin.top,
    right: rect.right - origin.left,
    bottom: rect.bottom - origin.top,
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

/** How much of `a` lies on `b`, with some room kept round `b`. */
function overlap(a: Rect, b: Rect, pad: number): number {
  const w = Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad);
  const h = Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Where on a board's edge a tendril coming from `from` takes hold. */
function gripOf(box: Rect, from: Point): Point {
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const dx = from[0] - cx;
  const dy = from[1] - cy;
  const halfW = (box.right - box.left) / 2;
  const halfH = (box.bottom - box.top) / 2;
  if (Math.abs(dx) * halfH > Math.abs(dy) * halfW) {
    return [
      dx > 0 ? box.right : box.left,
      clamp(from[1], box.top + 12, box.bottom - 12),
    ];
  }
  return [
    clamp(from[0], box.left + 16, box.right - 16),
    dy > 0 ? box.bottom : box.top,
  ];
}

/** Whether a thing is out of the picture: behind you, or past its edge. */
function outOfSight(
  target: Rect | null,
  width: number,
  height: number,
): boolean {
  if (target === null) return true;
  const x = (target.left + target.right) / 2;
  const y = (target.top + target.bottom) / 2;
  return x < 0 || x > width || y < 0 || y > height;
}

/** Whether a thing that is out of the picture is off to the left of it. */
function offLeft(target: Rect | null, width: number): boolean {
  return target !== null && (target.left + target.right) / 2 < width / 2;
}

/** Where a tendril to `box` leaves the thing it grows from. */
function rootOf(
  anchor: Anchor,
  target: Rect | null,
  box: Rect,
  width: number,
  height: number,
): Point {
  const boardX = (box.left + box.right) / 2;
  const boardY = (box.top + box.bottom) / 2;
  if (target !== null && anchor === "phone") {
    const right = boardX > (target.left + target.right) / 2;
    return [
      right ? target.right - 4 : target.left + 4,
      clamp(boardY, target.top + 50, target.bottom - 50),
    ];
  }
  if (target === null) {
    // Behind you: it comes in over the nearer edge of the picture.
    return [boardX < width / 2 ? -40 : width + 40, box.top - 70];
  }
  if (outOfSight(target, width, height)) {
    // Past the edge of the picture: it comes in from where the thing is.
    return [
      offLeft(target, width) ? -40 : width + 40,
      clamp((target.top + target.bottom) / 2, 0, height),
    ];
  }
  // Just past the edge of the thing that faces the board, so the goop comes
  // out from behind it and does not cover it. Further out on the TV, which
  // has a frame round its picture.
  const edgeX = clamp(boardX, target.left, target.right);
  const edgeY = clamp(boardY, target.top, target.bottom);
  const far = Math.hypot(boardX - edgeX, boardY - edgeY);
  const out = Math.min(anchor === "tv" ? 18 : 6, far);
  return far === 0
    ? [edgeX, edgeY]
    : [
        edgeX + ((boardX - edgeX) / far) * out,
        edgeY + ((boardY - edgeY) / far) * out,
      ];
}

/**
 * Where a board goes: beside the object it is about, on the side away from
 * the phone if there is room, never over the phone or another board, and
 * not over the TV (`screen`) unless the board is about the TV.
 * `held` is where it was put last time: it stays there unless somewhere
 * else is clearly better.
 */
function roamSpot(
  anchor: Anchor,
  target: Rect | null,
  phone: Rect | null,
  keepClear: readonly Rect[],
  screen: Rect | null,
  w: number,
  h: number,
  width: number,
  height: number,
  held: number,
): Spot {
  const clampX = (x: number) => clamp(x, EDGE, width - w - EDGE);
  const clampY = (y: number) => clamp(y, EDGE, height - h - EDGE);
  const phoneMiddle = phone ? (phone.left + phone.right) / 2 : width / 2;
  const gone = outOfSight(target, width, height);
  /** Each place it could go, and how much it is liked before anything is
      in the way (less is better; never, if it cannot go there now). */
  const options: [x: number, y: number, liked: number][] = [];
  if (anchor === "phone" && phone) {
    options.push(
      [phone.right + BOARD_GAP, phone.top + 64, 0],
      [phone.left - w - BOARD_GAP, phone.top + 64, 400],
    );
  } else if (target === null || gone) {
    for (let i = 0; i < 4; i++) options.push([0, 0, Infinity]);
    // Past the edge of the picture: at that edge, level with it.
    options.push(
      target === null
        ? [0, 0, Infinity]
        : [
            offLeft(target, width) ? EDGE : width - w - EDGE,
            (target.top + target.bottom) / 2 - h / 2,
            1400,
          ],
    );
  } else {
    const middle = (target.left + target.right) / 2;
    const level = (target.top + target.bottom) / 2 - h * 0.3;
    const out = middle >= phoneMiddle ? 1 : -1;
    const beside = (side: number) =>
      side > 0 ? target.right + BOARD_GAP : target.left - w - BOARD_GAP;
    options.push(
      [beside(out), level, 0],
      [middle - w / 2 + out * 60, target.bottom + BOARD_GAP, 400],
      [middle - w / 2 + out * 60, target.top - h - BOARD_GAP, 800],
      [beside(-out), level, 1200],
      [0, 0, Infinity],
    );
  }
  // Somewhere to go when the thing is behind you or every place by it is
  // taken.
  options.push(
    [width - w - EDGE, EDGE + 44, 1600],
    [EDGE, height - h - EDGE - 70, 2000],
  );

  const places = options.map(([ox, oy, liked]) => {
    const x = clampX(ox);
    let y = clampY(oy);
    let cost = liked;
    // A board that stays is in the way: hang just under it or sit just on
    // top of it instead, whichever is nearer and fits. Under it, the
    // tendril comes out from behind that board.
    const blocked = keepClear.filter(
      (other) =>
        overlap({ left: x, top: y, right: x + w, bottom: y + h }, other, 8) > 0,
    );
    if (blocked.length > 0) {
      const under = Math.max(...blocked.map((other) => other.bottom)) + 10;
      const over = Math.min(...blocked.map((other) => other.top)) - h - 10;
      const fits = [under, over].filter(
        (to) => to >= EDGE && to + h <= height - EDGE,
      );
      if (fits.length > 0) {
        y = fits.reduce((a, b) => (Math.abs(a - y) <= Math.abs(b - y) ? a : b));
        cost += 150;
      }
    }
    const rect = { left: x, top: y, right: x + w, bottom: y + h };
    // Being pushed along the wall by the top or bottom of the picture costs
    // little; being pushed off its side of the object costs a lot.
    cost += Math.abs(x - ox) * 60 + Math.abs(y - oy) * 10;
    if (phone) cost += overlap(rect, phone, 18) * 12;
    for (const other of keepClear) cost += overlap(rect, other, 8) * 5;
    if (screen && anchor !== "tv") cost += overlap(rect, screen, 6) * 4;
    if (target && !gone && anchor !== "phone") {
      cost += overlap(rect, target, 4) * 2;
    }
    return { x, y, cost };
  });
  let pick = 0;
  for (let i = 1; i < places.length; i++) {
    if (places[i].cost < places[pick].cost) pick = i;
  }
  if (
    held >= 0 &&
    held < places.length &&
    places[held].cost <= places[pick].cost + STAY
  ) {
    pick = held;
  }
  return { x: places[pick].x, y: places[pick].y, pick };
}

const NO_ANCHORS: readonly RoomMarkAnchor[] = [];

function seedOf(key: string): number {
  let seed = 7;
  for (let i = 0; i < key.length; i++) {
    seed = (seed * 31 + key.charCodeAt(i)) % 9973;
  }
  return seed / 97;
}

/** A thing in the room that what is on the phone is about. */
export type RoomLink = { anchor: RoomMarkAnchor; tone: GoopTone };

type ScanLayerProps = {
  tags: readonly ScanTagData[];
  /** Live hover/focus metric probe over a 3D room object, or null. */
  probe?: ProbeData | null;
  /** The one thing a hand leads you to point at, before you have found out
      that you can. */
  lead?: RoomMarkAnchor | null;
  /** The things that show they can be pointed at: a little goop on each. */
  awake?: readonly RoomMarkAnchor[];
  /** The things that changed just now: their goop swells. */
  stirring?: readonly RoomMarkAnchor[];
  /** The goop reaches from this thing to the phone. */
  link?: RoomLink | null;
  /** The goop has hold of the phone itself. */
  holdsPhone?: boolean;
  stagger?: number;
  /** How far the session has gone, 0 to 1: the goop thickens with it. */
  depth?: number;
  topLeft?: readonly DockItem[];
  topRight?: readonly DockItem[];
  bottomLeft?: readonly DockItem[];
  bottomRight?: readonly DockItem[];
  above?: readonly DockItem[];
  below?: readonly DockItem[];
  className?: string;
};

type Leaving = { tag: ScanTagData; batch: number };

/**
 * Everything the feed tells you, laid over the room. Each board hangs from
 * the object it is about, on a tendril that grows out of that object and
 * pulls the board back in when it has been read. Boards that stay (your
 * file, the rabbit hole) sit in the corners round the phone.
 */
function ScanLayer({
  tags,
  probe = null,
  lead = null,
  awake = NO_ANCHORS,
  stirring = NO_ANCHORS,
  link = null,
  holdsPhone = false,
  stagger = 0,
  depth = 0,
  topLeft = [],
  topRight = [],
  bottomLeft = [],
  bottomRight = [],
  above = [],
  below = [],
  className,
}: ScanLayerProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const boxes = useRef(new Map<string, HTMLDivElement>());
  const docks = useRef(new Map<string, HTMLDivElement>());
  const slots = useRef(new Map<string, HTMLDivElement>());
  const probeBox = useRef<HTMLDivElement>(null);
  const leadHand = useRef<HTMLSpanElement>(null);

  const [seen, setSeen] = useState<{
    tags: readonly ScanTagData[];
    leaving: Leaving[];
    batch: number;
  }>({ tags, leaving: [], batch: 0 });
  const tagKeys = tags.map((tag) => tag.key).join("|");
  if (seen.tags.map((tag) => tag.key).join("|") !== tagKeys) {
    const keys = new Set(tags.map((tag) => tag.key));
    const batch = seen.batch + 1;
    const gone = seen.tags
      .filter((tag) => !keys.has(tag.key))
      .map((tag) => ({ tag, batch }));
    setSeen({
      tags,
      batch,
      leaving: [
        ...seen.leaving.filter((item) => !keys.has(item.tag.key)),
        ...gone,
      ],
    });
  }
  const batch = seen.batch;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSeen((old) =>
        old.leaving.length === 0
          ? old
          : {
              ...old,
              leaving: old.leaving.filter((item) => item.batch > batch),
            },
      );
    }, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [batch]);

  const tethered = [
    ...topLeft,
    ...topRight,
    ...bottomLeft,
    ...bottomRight,
    ...above,
    ...below,
  ].filter((item) => item.anchor !== undefined);
  const latest = useRef({
    tags,
    leaving: seen.leaving,
    probe,
    lead,
    awake,
    stirring,
    link,
    holdsPhone,
    depth,
    stagger,
    tethered,
  });
  useEffect(() => {
    latest.current = {
      tags,
      leaving: seen.leaving,
      probe,
      lead,
      awake,
      stirring,
      link,
      holdsPhone,
      depth,
      stagger,
      tethered,
    };
  });

  useEffect(() => {
    let request = 0;
    let drawn = "";
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    /** When each tendril started to grow, and when it started to let go. */
    const born = new Map<string, number>();
    const left = new Map<string, number>();
    const spots = new Map<string, Spot>();
    /** When the goop first showed on each thing you can point at. */
    const woke = new Map<RoomMarkAnchor, number>();
    /** The thing the goop reaches to the phone from, and the one before. */
    let linked: RoomLink | null = null;
    let unlinked: RoomLink | null = null;

    const frame = () => {
      request = requestAnimationFrame(frame);
      const layer = root.current;
      if (layer === null) return;
      const origin = layer.getBoundingClientRect();
      const nowMs = performance.now();
      const now = latest.current;
      const rects = new Map<Anchor, Rect | null>();
      const rectOf = (anchor: Anchor) => {
        if (!rects.has(anchor)) rects.set(anchor, anchorRect(anchor, origin));
        return rects.get(anchor) ?? null;
      };
      const phone = rectOf("phone");

      // The boards that stay, in their corners round the phone.
      if (phone) {
        const place = (name: string, x: number, y: number) => {
          const element = docks.current.get(name);
          if (!element) return;
          element.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
        };
        const size = (name: string) => {
          const element = docks.current.get(name);
          return element
            ? { w: element.offsetWidth, h: element.offsetHeight }
            : { w: 0, h: 0 };
        };
        const top = EDGE + PLATE;
        const columns: [string, string, number][] = [
          ["topLeft", "bottomLeft", -1],
          ["topRight", "bottomRight", 1],
        ];
        for (const [upper, lower, side] of columns) {
          const a = size(upper);
          const b = size(lower);
          const x = (w: number) =>
            side < 0
              ? Math.max(phone.left - GAP - w, EDGE)
              : Math.max(phone.right + GAP, origin.width - w - EDGE);
          place(upper, x(a.w), top);
          const belowY = a.h > 0 ? top + a.h + NEAR : top;
          const bottom =
            side < 0 ? phone.bottom - b.h : origin.height - b.h - EDGE - CORNER;
          const maxY = Math.max(top, origin.height - b.h - EDGE);
          place(lower, x(b.w), Math.min(Math.max(bottom, belowY), maxY));
        }
        const middle = (phone.left + phone.right) / 2;
        const centred = (w: number) =>
          Math.min(Math.max(middle - w / 2, EDGE), origin.width - w - EDGE);
        const up = size("above");
        place("above", centred(up.w), Math.max(phone.top - up.h - NEAR, EDGE));
        const down = size("below");
        place(
          "below",
          centred(down.w),
          Math.min(phone.bottom + NEAR, origin.height - down.h - EDGE),
        );
      }

      const keepClear: Rect[] = [];
      for (const element of docks.current.values()) {
        if (element.childElementCount === 0) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) continue;
        keepClear.push(localRect(rect, origin));
      }

      const tendrils: GoopTendril[] = [];
      const boards: GoopBoard[] = [];
      const roots: GoopRoot[] = [];
      const alive = new Set<string>();
      const jumps = (grow: number) =>
        Math.round(grow * RIDE_STEPS) / RIDE_STEPS;
      const comeOf = (key: string, delay = 0): Phase => {
        alive.add(key);
        left.delete(key);
        if (still) return { grow: 1, show: 1, held: SETTLE_MS };
        let at = born.get(key);
        if (at === undefined) {
          at = nowMs + delay;
          born.set(key, at);
        }
        const age = nowMs - at;
        // It lunges out, and slows as it gets to you.
        const t = clamp(age / GROW_MS, 0, 1);
        return {
          grow: jumps(1 - (1 - t) ** 3),
          show: clamp((age - GROW_MS) / HALO_MS, 0, 1),
          held: age - GROW_MS,
        };
      };
      const goOf = (key: string): Phase => {
        alive.add(key);
        if (still) return { grow: 0, show: 0, held: SETTLE_MS };
        let at = left.get(key);
        if (at === undefined) {
          at = nowMs;
          left.set(key, at);
        }
        // The goop lets go of the edges first, then it is snatched back.
        const t = clamp((nowMs - at) / LEAVE_MS, 0, 1);
        const back = clamp((t - 0.3) / 0.7, 0, 1);
        return {
          grow: jumps(1 - back * back),
          show: 1 - clamp(t / 0.3, 0, 1),
          held: SETTLE_MS,
        };
      };
      const tether = (
        key: string,
        anchor: Anchor,
        box: Rect,
        tone: GoopTone,
        weight: number,
        phase: Phase,
        // Only the tendril: the goop round the board is drawn elsewhere.
        bare = false,
      ): Hold | null => {
        const target = rectOf(anchor);
        const from = rootOf(anchor, target, box, origin.width, origin.height);
        const seed = seedOf(key);
        if (
          from[0] > box.left - 8 &&
          from[0] < box.right + 8 &&
          from[1] > box.top - 8 &&
          from[1] < box.bottom + 8
        ) {
          // The thing is right behind the board: it holds it from there.
          if (bare) return null;
          boards.push({
            box,
            show: Math.max(phase.grow * 0.999, phase.show),
            grip: null,
            tone,
            seed: seed + 1,
          });
          return null;
        }
        const grip = gripOf(box, from);
        const tendril = {
          from,
          to: grip,
          grow: phase.grow,
          tone,
          weight,
          seed,
        };
        tendrils.push(tendril);
        // The goop only creeps round the board once the tendril has set it
        // down.
        if (!bare) {
          boards.push({ box, show: phase.show, grip, tone, seed: seed + 1 });
        }
        if (
          target !== null &&
          anchor !== "phone" &&
          !outOfSight(target, origin.width, origin.height)
        ) {
          // Smaller on small things, so they can still be seen.
          const small = Math.min(
            target.right - target.left,
            target.bottom - target.top,
          );
          roots.push({
            at: from,
            size: Math.min(phase.grow * 3, 1) * clamp(small / 110, 0.5, 1),
            tone,
            seed,
          });
        }
        return { grip, tip: tendrilTip(tendril, nowMs / 1000, still) };
      };
      /** Puts a board where its tendril has carried it so far. */
      const ride = (
        element: HTMLElement,
        x: number,
        y: number,
        hold: Hold | null,
        phase: Phase,
      ) => {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
        if (phase.grow <= 0) {
          delete element.dataset.out;
          unseen.add(element);
          return;
        }
        element.dataset.out = "";
        if (hold === null) {
          element.style.transform = "";
          return;
        }
        element.style.transformOrigin = `${Math.round(hold.grip[0] - x)}px ${Math.round(hold.grip[1] - y)}px`;
        if (phase.grow < 1) {
          const dx = Math.round(hold.tip[0] - hold.grip[0]);
          const dy = Math.round(hold.tip[1] - hold.grip[1]);
          const scale = 0.22 + 0.78 * phase.grow;
          element.style.transform = `translate(${dx}px, ${dy}px) scale(${scale.toFixed(3)})`;
          return;
        }
        const swing =
          phase.held >= 0 && phase.held < SETTLE_MS
            ? SETTLE[Math.floor((phase.held / SETTLE_MS) * SETTLE.length)]
            : 0;
        element.style.transform = swing === 0 ? "" : `rotate(${swing}deg)`;
      };
      /** Boards that are still inside their object. */
      const unseen = new Set<Element>();
      /** Looking at one object: only its goop shows. */
      const probing = now.probe !== null;

      // Boards that come and go: beside the object they are about.
      const coming = now.tags.map((tag, i) => ({ tag, gone: false, i }));
      const going = now.leaving.map(({ tag }) => ({ tag, gone: true, i: 0 }));
      for (const { tag, gone, i } of [...coming, ...going]) {
        const box = boxes.current.get(tag.key);
        if (!box) continue;
        const target = rectOf(tag.anchor);
        const w = box.offsetWidth;
        const h = box.offsetHeight;
        let spot = spots.get(tag.key);
        if (!gone) {
          let want: Spot;
          if (tag.place === "near") {
            if (target === null) {
              box.style.visibility = "hidden";
              continue;
            }
            const [ox, oy] = tag.offset ?? [40, 40];
            want = {
              x: clamp(
                (target.left + target.right) / 2 + ox,
                EDGE,
                origin.width - w - EDGE,
              ),
              y: clamp(
                (target.top + target.bottom) / 2 + oy,
                EDGE + PLATE,
                origin.height - h - EDGE,
              ),
              pick: 0,
            };
          } else {
            want = roamSpot(
              tag.anchor,
              target,
              phone,
              keepClear,
              rectOf("tv"),
              w,
              h,
              origin.width,
              origin.height,
              spot?.pick ?? -1,
            );
          }
          box.style.visibility = "";
          if (spot === undefined || still) {
            spot = want;
          } else {
            spot = {
              x: spot.x + (want.x - spot.x) * FOLLOW,
              y: spot.y + (want.y - spot.y) * FOLLOW,
              pick: want.pick,
            };
          }
          spots.set(tag.key, spot);
        }
        if (spot === undefined) continue;
        const x = Math.round(spot.x);
        const y = Math.round(spot.y);
        const phase = gone ? goOf(tag.key) : comeOf(tag.key, i * now.stagger);
        if (probing) {
          ride(box, x, y, null, phase);
          continue;
        }
        const hold = tether(
          tag.key,
          tag.anchor,
          { left: x, top: y, right: x + w, bottom: y + h },
          tag.tone,
          1,
          phase,
        );
        ride(box, x, y, hold, phase);
      }
      for (const key of spots.keys()) if (!alive.has(key)) spots.delete(key);

      // The board for the object under the pointer: beside it, clear of the
      // phone.
      const pBox = probeBox.current;
      if (now.probe && pBox) {
        const target = rectOf(now.probe.anchor);
        if (target === null) {
          pBox.style.visibility = "hidden";
        } else {
          pBox.style.visibility = "visible";
          const w = pBox.offsetWidth || 312;
          const h = pBox.offsetHeight || 220;
          const spot = roamSpot(
            now.probe.anchor,
            target,
            phone,
            [],
            rectOf("tv"),
            w,
            h,
            origin.width,
            origin.height,
            -1,
          );
          const x = Math.round(spot.x);
          const y = Math.round(spot.y);
          const key = `probe ${now.probe.anchor}`;
          const phase = comeOf(key);
          const hold = tether(
            key,
            now.probe.anchor,
            { left: x, top: y, right: x + w, bottom: y + h },
            now.probe.hot ? "red" : "cyan",
            0.9,
            phase,
          );
          ride(pBox, x, y, hold, phase);
        }
      }

      // The boards that stay hang from their object as well.
      for (const item of probing ? [] : now.tethered) {
        const board = slots.current.get(item.key)?.querySelector(".hud-win");
        if (!(board instanceof HTMLElement) || item.anchor === undefined) {
          continue;
        }
        const rect = board.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) continue;
        const key = `dock ${item.key}`;
        tether(
          key,
          item.anchor,
          localRect(rect, origin),
          item.tone ?? "plain",
          0.8,
          comeOf(key),
        );
      }

      // At the end the goop has hold of the phone, and reaches to it from
      // the thing that what is on its screen is about.
      if (phone && !probing) {
        if (now.holdsPhone) {
          boards.push({
            box: phone,
            show: comeOf("holds phone").show,
            grip: null,
            tone: "plain",
            seed: 5,
          });
        }
        const next = now.link;
        if (next?.anchor !== linked?.anchor) {
          unlinked = linked;
          linked = next;
        }
        if (linked !== null) {
          const key = `link ${linked.anchor}`;
          tether(
            key,
            linked.anchor,
            phone,
            linked.tone,
            0.9,
            comeOf(key),
            true,
          );
        }
        if (unlinked !== null) {
          const key = `link ${unlinked.anchor}`;
          const phase = goOf(key);
          if (phase.grow <= 0 || unlinked.anchor === linked?.anchor) {
            unlinked = null;
          } else {
            tether(
              key,
              unlinked.anchor,
              phone,
              unlinked.tone,
              0.9,
              phase,
              true,
            );
          }
        }
      }

      // The things you can point at: a little goop sits on each, where it
      // does not cover it. It shows on them one after another, and swells on
      // one that has just changed.
      const budOf = (anchor: RoomMarkAnchor, target: Rect): Point => [
        target.left + (target.right - target.left) * BUD[anchor][0],
        target.top + (target.bottom - target.top) * BUD[anchor][1],
      ];
      const inSight = (anchor: RoomMarkAnchor): Rect | null => {
        const target = rectOf(anchor);
        return outOfSight(target, origin.width, origin.height) ? null : target;
      };
      now.awake
        .filter((anchor) => !woke.has(anchor))
        .forEach((anchor, i) => woke.set(anchor, nowMs + i * WAKE_GAP_MS));
      for (const anchor of woke.keys()) {
        if (!now.awake.includes(anchor)) woke.delete(anchor);
      }
      const budded = new Set<RoomMarkAnchor>([...now.awake, ...now.stirring]);
      for (const anchor of probing ? [] : budded) {
        if (anchor === now.lead) continue;
        const target = inSight(anchor);
        if (target === null) continue;
        const age = nowMs - (woke.get(anchor) ?? nowMs);
        if (age < 0) continue;
        const stirs = now.stirring.includes(anchor);
        const waking = !still && woke.has(anchor) && age < WAKE_MS;
        roots.push({
          at: budOf(anchor, target),
          size: stirs || waking ? 1 : 0.5,
          tone: stirs ? "red" : waking ? "cyan" : "plain",
          seed: seedOf(anchor),
        });
      }

      // And a hand that leads you to the first of them.
      const hand = leadHand.current;
      const leadTo = now.lead === null || probing ? null : inSight(now.lead);
      if (hand) {
        if (leadTo === null || now.lead === null) {
          delete hand.dataset.on;
        } else {
          const [x, y] = budOf(now.lead, leadTo);
          roots.push({
            at: [x, y],
            size: still || Math.floor(nowMs / 450) % 2 === 0 ? 1 : 0.7,
            tone: "cyan",
            seed: seedOf(now.lead),
          });
          hand.dataset.on = "";
          hand.style.transform = `translate(${Math.round(x - HAND_TIP)}px, ${Math.round(y + 8)}px)`;
        }
      }

      for (const key of born.keys()) if (!alive.has(key)) born.delete(key);
      for (const key of left.keys()) if (!alive.has(key)) left.delete(key);

      // Every board there is: tendrils pass behind them.
      const solids: Rect[] = [];
      const shown = probing
        ? layer.querySelectorAll(".object-probe .hud-win")
        : layer.querySelectorAll(".hud-win");
      for (const element of shown) {
        if (unseen.has(element)) continue;
        if (element.parentElement && unseen.has(element.parentElement))
          continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) continue;
        solids.push(localRect(rect, origin));
      }

      const surface = canvas.current;
      const ctx = surface?.getContext("2d");
      if (!surface || !ctx) return;
      const cw = Math.ceil(origin.width / GOOP_PIXEL);
      const ch = Math.ceil(origin.height / GOOP_PIXEL);
      // Only when something moved or it is time for its next step.
      const state = [
        cw,
        ch,
        still ? 0 : Math.floor(nowMs / 100),
        ...tendrils.flatMap((t) => [...t.from, ...t.to, t.grow * 50]),
        ...roots.flatMap((r) => [...r.at, r.size * 20]),
        ...boards.flatMap((b) => [
          b.box.left,
          b.box.top,
          b.box.right,
          b.show * 30,
        ]),
        ...solids.flatMap((b) => [b.left, b.top, b.right, b.bottom]),
      ]
        .map((n) => Math.round(n))
        .join(",");
      if (state === drawn) return;
      drawn = state;
      if (surface.width !== cw || surface.height !== ch) {
        surface.width = cw;
        surface.height = ch;
        surface.style.width = `${cw * GOOP_PIXEL}px`;
        surface.style.height = `${ch * GOOP_PIXEL}px`;
      }
      drawGoop(ctx, cw, ch, {
        time: nowMs / 1000,
        tendrils,
        boards,
        roots,
        keepOut: phone,
        solids,
        depth: now.depth,
        still,
      });
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, []);

  return (
    <div
      className={["scan-layer", probe && "is-probing", className]
        .filter(Boolean)
        .join(" ")}
      ref={root}
    >
      <canvas className="scan-goop" ref={canvas} aria-hidden="true" />
      {/* One list, so a board that is let go is the same one that hung
          there, and only folds away. */}
      {[
        ...tags.map((tag) => ({ tag, gone: false })),
        ...seen.leaving.map(({ tag }) => ({ tag, gone: true })),
      ].map(({ tag, gone }) => (
        <ScanTag
          key={tag.key}
          tag={tag}
          className={gone ? `is-${tag.place} is-leaving` : `is-${tag.place}`}
          ref={(element) => {
            if (element) boxes.current.set(tag.key, element);
            else boxes.current.delete(tag.key);
          }}
        />
      ))}
      {probe && <ObjectProbe ref={probeBox} probe={probe} />}
      <span className="scan-lead" ref={leadHand} aria-hidden="true">
        <PixelIcon name="point" size={HAND} />
      </span>
      {(
        [
          ["topLeft", topLeft],
          ["bottomLeft", bottomLeft],
          ["topRight", topRight],
          ["bottomRight", bottomRight],
          ["above", above],
          ["below", below],
        ] as const
      ).map(([name, items]) => (
        <div
          key={name}
          className={`scan-dock is-${name}`}
          ref={(element) => {
            if (element) docks.current.set(name, element);
            else docks.current.delete(name);
          }}
        >
          {items.map((item) => (
            <div
              key={item.key}
              className="scan-slot"
              ref={(element) => {
                if (element) slots.current.set(item.key, element);
                else slots.current.delete(item.key);
              }}
            >
              <div>{item.node}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default ScanLayer;
