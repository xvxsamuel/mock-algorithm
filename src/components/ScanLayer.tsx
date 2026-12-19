import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ReactElement,
  type RefObject,
} from "react";
import type { Anchor, ProbeData, RoomMarkAnchor } from "../hooks/useStory";
import {
  drawMarkers,
  type Rect,
  type Point,
  type Marker,
} from "../scene/roomMarkers";
import ObjectProbe from "./ObjectProbe";
import { COMPACT_ROOM } from "../hooks/useMedia";
import PixelIcon from "./PixelIcon";
import type { PhoneProjection } from "../hooks/useHutScene";

const EDGE = 16;

const BOARD_GAP = 44;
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

type Spot = { x: number; y: number };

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

/** Attach to the visible object edge nearest the reading. */
function rootOf(anchor: Anchor, target: Rect, box: Rect): Point {
  const boardX = (box.left + box.right) / 2;
  const boardY = (box.top + box.bottom) / 2;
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

/** The inspection follows a room object, including while looking away from
    the phone. Prefer a place beside it and keep the object itself readable. */
function probeSpot(
  target: Rect,
  phone: Rect | null,
  menu: Rect | null,
  w: number,
  h: number,
  width: number,
  height: number,
): Spot {
  const centre = (target.left + target.right - w) / 2;
  const level = (target.top + target.bottom - h) / 2;
  const right = width - w - EDGE;
  const bottom = height - h - EDGE;
  const options = [
    [target.right + BOARD_GAP, level],
    [target.left - w - BOARD_GAP, level],
    [centre, target.bottom + BOARD_GAP],
    [centre, target.top - h - BOARD_GAP],
    [right, EDGE],
    [EDGE, EDGE],
    [right, bottom],
    [EDGE, bottom],
  ];
  if (menu) {
    // On small screens a wide reading may need its own row beside the phone.
    options.push([centre, menu.bottom + EDGE], [centre, menu.top - h - EDGE]);
  }
  if (phone) {
    options.push([centre, phone.top - h - 12], [centre, phone.bottom + 12]);
  }
  const places = options.map(([ox, oy]) => {
    const x = clamp(ox, EDGE, right);
    const y = clamp(oy, EDGE, bottom);
    const rect = { left: x, top: y, right: x + w, bottom: y + h };
    const cost =
      Math.hypot(x - centre, y - level) +
      overlap(rect, target, 8) * 2 +
      (phone ? overlap(rect, phone, 12) : 0);
    return { x, y, cost, blocksMenu: menu && overlap(rect, menu, 8) > 0 };
  });
  // Even a small overlap with the pause button makes it harder to tap.
  return places.reduce((a, b) => {
    if (a.blocksMenu !== b.blocksMenu) return a.blocksMenu ? b : a;
    return a.cost <= b.cost ? a : b;
  });
}

/** Hinge both panels about the inner edges in phone-local space. With a
    common focal length and equal opposite angles, their vanishing lines
    follow the same camera as the glass, even during a drag. */
function projectPanels(
  file: HTMLElement,
  review: HTMLElement,
  pose: PhoneProjection,
  width: number,
  height: number,
  still: boolean,
) {
  const inner = pose.halfWidth + clamp(width * 0.025, 12, 40);
  const angle = still ? 0 : Math.PI / 20;
  const transform = (element: HTMLElement, side: number) => {
    if (!element.childElementCount) return;
    // The profile stays put as notes of different heights arrive. Raise
    // short readings towards the top of the phone to leave the TV visible.
    const available = Math.max(1, height - (side === 1 ? 84 : 40));
    const top = clamp(
      -pose.halfHeight * (side === 1 ? 0.9 : 0.48),
      20 - height / 2,
      20 - height / 2 + available - element.offsetHeight,
    );
    // Keep the near edge in the viewport when the panels turn.
    const outer = inner + element.offsetWidth;
    const scale = Math.min(
      pose.depth / (pose.depth * Math.cos(angle) + outer * Math.sin(angle)),
      available / element.offsetHeight,
    );
    element.style.transform = [
      pose.transform,
      `translate3d(${side * inner}px, ${top}px, 0)`,
      `rotateY(${-side * angle}rad)`,
      `scale(${scale})`,
      side === -1 ? "translateX(-100%)" : "",
    ].join(" ");
  };
  transform(file, -1);
  transform(review, 1);
}

const NO_ANCHORS: readonly RoomMarkAnchor[] = [];

type ScanLayerProps = {
  paused?: boolean;
  projection?: RefObject<PhoneProjection | null>;
  /** Live hover/focus metric probe over a 3D room object, or null. */
  probe?: ProbeData | null;
  /** The one thing a hand leads you to point at, before you have found out
      that you can. */
  lead?: RoomMarkAnchor | null;
  /** Inspectable objects and recent changes, respectively. */
  awake?: readonly RoomMarkAnchor[];
  stirring?: readonly RoomMarkAnchor[];
  profile?: ReactNode;
  feedback?: ReactElement | null;
  className?: string;
};

/** Position the HUD around the phone and track the objects being inspected. */
function ScanLayer({
  paused = false,
  projection,
  probe = null,
  lead = null,
  awake = NO_ANCHORS,
  stirring = NO_ANCHORS,
  profile,
  feedback,
  className,
}: ScanLayerProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLDivElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const probeBox = useRef<HTMLDivElement>(null);
  const leadHand = useRef<HTMLSpanElement>(null);

  // Retain the last reading just long enough for it to leave the room.
  const [leaving, setLeaving] = useState(feedback);
  if (feedback && feedback.key !== leaving?.key) setLeaving(feedback);
  useEffect(() => {
    if (feedback || !leaving || paused) return;
    const timer = window.setTimeout(() => setLeaving(null), 180);
    return () => window.clearTimeout(timer);
  }, [feedback, leaving, paused]);

  const latest = useRef({
    paused,
    probe,
    lead,
    awake,
    stirring,
  });
  useEffect(() => {
    latest.current = {
      paused,
      probe,
      lead,
      awake,
      stirring,
    };
  });

  useEffect(() => {
    let request = 0;
    let drawn = "";
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const compact = window.matchMedia(COMPACT_ROOM);
    const woke = new Map<RoomMarkAnchor, number>();

    const frame = () => {
      request = requestAnimationFrame(frame);
      if (latest.current.paused) return;
      const layer = root.current;
      if (layer === null) return;
      const origin = layer.getBoundingClientRect();
      const nowMs = performance.now();
      const still = reducedMotion.matches;
      const now = latest.current;
      const rects = new Map<Anchor, Rect | null>();
      const rectOf = (anchor: Anchor) => {
        if (!rects.has(anchor)) rects.set(anchor, anchorRect(anchor, origin));
        return rects.get(anchor) ?? null;
      };
      const phone = rectOf("phone");

      const profile = file.current;
      const reading = review.current;
      const pose = projection?.current;
      if (profile && reading) {
        if (pose && !compact.matches) {
          projectPanels(
            profile,
            reading,
            pose,
            origin.width,
            origin.height,
            still,
          );
        } else {
          profile.style.transform = "";
          reading.style.transform = "";
        }
      }

      const markers: Marker[] = [];
      const probing = now.probe !== null;
      const pBox = probeBox.current;
      if (now.probe && pBox) {
        const target = rectOf(now.probe.anchor);
        pBox.style.visibility = target ? "visible" : "hidden";
        if (target) {
          const w = pBox.offsetWidth;
          const h = pBox.offsetHeight;
          const menu = layer
            .closest(".room")
            ?.querySelector(".room-menu-toggle");
          const { x, y } = probeSpot(
            target,
            phone,
            menu ? localRect(menu.getBoundingClientRect(), origin) : null,
            w,
            h,
            origin.width,
            origin.height,
          );
          pBox.style.left = `${Math.round(x)}px`;
          pBox.style.top = `${Math.round(y)}px`;
          if (!pBox.hasAttribute("data-out")) pBox.dataset.out = "";
          const box = { left: x, top: y, right: x + w, bottom: y + h };
          if (
            !outOfSight(target, origin.width, origin.height) &&
            !overlap(box, target, 8)
          ) {
            const at = rootOf(now.probe.anchor, target, box);
            markers.push({
              at,
              to: gripOf(box, at),
              tone: now.probe.hot ? "red" : "green",
              active: true,
            });
          }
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
        if (anchor === now.lead) continue;
        const target = inSight(anchor);
        if (target === null) continue;
        const age = nowMs - (woke.get(anchor) ?? nowMs);
        if (age < 0) continue;
        const stirs = now.stirring.includes(anchor);
        const waking = !still && woke.has(anchor) && age < WAKE_MS;
        markers.push({
          at: markerAt(anchor, target),
          active: stirs || waking,
          tone: stirs ? "red" : waking ? "green" : "plain",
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
          markers.push({ at: [x, y], active: true, tone: "green" });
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
  }, [projection]);

  return (
    <div
      className={["scan-layer", probe && "is-probing", className]
        .filter(Boolean)
        .join(" ")}
      ref={root}
      inert={paused}
    >
      <canvas className="scan-markers" ref={canvas} aria-hidden="true" />
      {probe && <ObjectProbe ref={probeBox} probe={probe} />}
      <span className="scan-lead" ref={leadHand} aria-hidden="true">
        <PixelIcon name="point" size={HAND} />
      </span>
      <div className="scan-profile" ref={file}>
        {profile}
      </div>
      <div
        className={feedback ? "scan-feedback" : "scan-feedback is-leaving"}
        ref={review}
        role="status"
      >
        {feedback || leaving}
      </div>
    </div>
  );
}

export default ScanLayer;
