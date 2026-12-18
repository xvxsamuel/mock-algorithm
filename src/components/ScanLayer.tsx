import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  Anchor,
  ProbeData,
  RoomMarkAnchor,
  ScanTag as ScanTagData,
} from "../hooks/useStory";
import {
  drawMarkers,
  type Rect,
  type Point,
  type Marker,
} from "../scene/roomMarkers";
import ObjectProbe from "./ObjectProbe";
import PixelIcon from "./PixelIcon";
import ScanTag from "./ScanTag";

const EDGE = 16;

const NEAR = 10;
const PLATE = 14;
const CORNER = 34;
const BOARD_GAP = 44;
const LEAVE_MS = 140;
/** A board stays where it was put unless another place is better by this
    much: enough not to hop about while you look around, not so much that
    it is left in a corner when the place beside its object is free again. */
const STAY = 900;
/** How quickly a board follows its object when you look around (0 to 1). */
const FOLLOW = 0.22;
const WAKE_GAP_MS = 180;
const WAKE_MS = 700;
/** Keep the markers off the readable areas of the room objects. */
const MARK_AT: Record<RoomMarkAnchor, Point> = {
  clock: [0.86, 0.16],
  tally: [0.56, 0.76],
  tv: [0.92, 0.97],
  scale: [0.84, 0.14],
  window: [0.12, 0.15],
  fire: [0.88, 0.1],
  door: [0.12, 0.2],
  body: [0.5, 0.2],
};
/** The hand that leads you to a thing is this big, and its fingertip is
    this far from its own left edge. */
const HAND = 36;
const HAND_TIP = 10;

export type DockItem = { key: string; node: ReactNode };
type Spot = { x: number; y: number; pick: number };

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

/** Closest attachment on the panel, away from its corners. */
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

/** Attach to the visible object edge nearest the reading. */
function rootOf(anchor: Anchor, target: Rect, box: Rect): Point {
  const boardX = (box.left + box.right) / 2;
  const boardY = (box.top + box.bottom) / 2;
  if (anchor === "phone") {
    const right = boardX > (target.left + target.right) / 2;
    return [
      right ? target.right + 4 : target.left - 4,
      clamp(boardY, target.top + 50, target.bottom - 50),
    ];
  }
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
    // Try a gap immediately above or below a fixed panel.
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

type ScanLayerProps = {
  paused?: boolean;
  tags: readonly ScanTagData[];
  /** Live hover/focus metric probe over a 3D room object, or null. */
  probe?: ProbeData | null;
  /** The one thing a hand leads you to point at, before you have found out
      that you can. */
  lead?: RoomMarkAnchor | null;
  /** Inspectable objects and recent changes, respectively. */
  awake?: readonly RoomMarkAnchor[];
  stirring?: readonly RoomMarkAnchor[];
  topLeft?: readonly DockItem[];
  topRight?: readonly DockItem[];
  bottomLeft?: readonly DockItem[];
  bottomRight?: readonly DockItem[];
  above?: readonly DockItem[];
  below?: readonly DockItem[];
  className?: string;
};

type Leaving = { tag: ScanTagData; batch: number };

/** Position the HUD around the phone and track the objects being inspected. */
function ScanLayer({
  paused = false,
  tags,
  probe = null,
  lead = null,
  awake = NO_ANCHORS,
  stirring = NO_ANCHORS,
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
    if (paused) return;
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
  }, [batch, paused]);

  const latest = useRef({
    paused,
    tags,
    leaving: seen.leaving,
    probe,
    lead,
    awake,
    stirring,
  });
  useEffect(() => {
    latest.current = {
      paused,
      tags,
      leaving: seen.leaving,
      probe,
      lead,
      awake,
      stirring,
    };
  });

  useEffect(() => {
    let request = 0;
    let drawn = "";
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const compact = window.matchMedia(
      "(max-width: 930px), (max-aspect-ratio: 11/10)",
    );
    const spots = new Map<string, Spot>();
    const woke = new Map<RoomMarkAnchor, number>();

    const frame = () => {
      request = requestAnimationFrame(frame);
      if (latest.current.paused) return;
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
          element.style.transform =
            compact.matches && name !== "above"
              ? ""
              : `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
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
          const x = (w: number) => (side < 0 ? EDGE : origin.width - w - EDGE);
          place(upper, x(a.w), top);
          const belowY = a.h > 0 ? top + a.h + NEAR : top;
          const bottom = origin.height - b.h - EDGE - CORNER;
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

      const markers: Marker[] = [];
      const linked = new Set<Anchor>();
      const probing = now.probe !== null;
      const placeReading = (
        element: HTMLElement,
        x: number,
        y: number,
        w: number,
        h: number,
        anchor: Anchor,
        tone: Marker["tone"],
        connect: boolean,
      ) => {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
        if (!element.hasAttribute("data-out")) element.dataset.out = "";
        if (!connect) return;
        const target = rectOf(anchor);
        if (!target || outOfSight(target, origin.width, origin.height)) return;
        const box = { left: x, top: y, right: x + w, bottom: y + h };
        const at = rootOf(anchor, target, box);
        const to = gripOf(box, at);
        linked.add(anchor);
        if (
          at[0] > box.left - 8 &&
          at[0] < box.right + 8 &&
          at[1] > box.top - 8 &&
          at[1] < box.bottom + 8
        )
          return;
        markers.push({ at, to, tone, active: true });
      };

      const coming = now.tags.map((tag) => ({ tag, gone: false }));
      const going = now.leaving.map(({ tag }) => ({ tag, gone: true }));
      const active = [...coming, ...going];
      for (const { tag, gone } of active) {
        const box = boxes.current.get(tag.key);
        if (!box) continue;
        const target = rectOf(tag.anchor);
        const w = box.offsetWidth;
        const h = box.offsetHeight;
        let spot = spots.get(tag.key);
        if (!gone) {
          let want: Spot;
          if (compact.matches) {
            want = { x: Math.round((origin.width - w) / 2), y: EDGE, pick: 0 };
          } else if (tag.place === "near") {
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
        placeReading(
          box,
          x,
          y,
          w,
          h,
          tag.anchor,
          tag.tone,
          !probing && !gone && !compact.matches,
        );
      }
      for (const key of spots.keys())
        if (!active.some(({ tag }) => tag.key === key)) spots.delete(key);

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
          placeReading(
            pBox,
            x,
            y,
            w,
            h,
            now.probe.anchor,
            now.probe.hot ? "red" : "cyan",
            true,
          );
        }
      }

      const markerAt = (anchor: RoomMarkAnchor, target: Rect): Point => [
        target.left + (target.right - target.left) * MARK_AT[anchor][0],
        target.top + (target.bottom - target.top) * MARK_AT[anchor][1],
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
      const marked = new Set<RoomMarkAnchor>([...now.awake, ...now.stirring]);
      for (const anchor of probing ? [] : marked) {
        if (anchor === now.lead || linked.has(anchor)) continue;
        const target = inSight(anchor);
        if (target === null) continue;
        const age = nowMs - (woke.get(anchor) ?? nowMs);
        if (age < 0) continue;
        const stirs = now.stirring.includes(anchor);
        const waking = !still && woke.has(anchor) && age < WAKE_MS;
        markers.push({
          at: markerAt(anchor, target),
          active: stirs || waking,
          tone: stirs ? "red" : waking ? "cyan" : "plain",
        });
      }

      // And a hand that leads you to the first of them.
      const hand = leadHand.current;
      const leadTo = now.lead === null || probing ? null : inSight(now.lead);
      if (hand) {
        if (leadTo === null || now.lead === null) {
          delete hand.dataset.on;
        } else {
          const [x, y] = markerAt(now.lead, leadTo);
          markers.push({ at: [x, y], active: true, tone: "cyan" });
          hand.dataset.on = "";
          hand.style.transform = `translate(${Math.round(x - HAND_TIP)}px, ${Math.round(y + 8)}px)`;
        }
      }

      const surface = canvas.current;
      if (!surface) return;
      const state =
        markers.length === 0
          ? "empty"
          : JSON.stringify(
              [origin.width, origin.height, markers, phone],
              (_, value) =>
                typeof value === "number" ? Math.round(value) : value,
            );
      if (state === drawn) return;
      drawn = state;
      drawMarkers(surface, origin.width, origin.height, markers, phone);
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
      inert={paused}
    >
      <canvas className="scan-markers" ref={canvas} aria-hidden="true" />
      {/* Keep the same element mounted through its exit animation. */}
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
            <div key={item.key} className="scan-slot">
              <div>{item.node}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default ScanLayer;
