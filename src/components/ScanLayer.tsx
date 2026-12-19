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
import { usePopup, usePopupSurface } from "../hooks/usePopup";
import ObjectProbe from "./ObjectProbe";
import { COMPACT_ROOM } from "../hooks/useMedia";
import PixelIcon from "./PixelIcon";
import type { PhoneProjection } from "../hooks/useHutScene";

const EDGE = 16;

const BOARD_GAP = 44;
const PROFILE_LEVEL = 0.48;
const FEEDBACK_LEVEL = 0.72;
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
function rootOf(
  anchor: Anchor,
  target: Rect,
  box: Rect,
  phone: Rect | null,
): Point {
  // Keep the diamond on the object when the reading or the glass
  // would hide a marker just outside its edge.
  if (overlap(box, target, 32) || (phone && overlap(target, phone, 24))) {
    return [(target.left + target.right) / 2, (target.top + target.bottom) / 2];
  }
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

/** Leave the fingertips and a slice of the TV visible when space permits. */
function hudGap(
  width: number,
  panelWidth: number,
  halfHeight: number,
  room: number,
  side: number,
): number {
  const minimum = clamp(width * 0.014, 10, 22);
  const extra = Math.min(
    halfHeight * (side === -1 ? 0.12 : 0.21),
    side === -1 ? 60 : 85,
  );
  return clamp(room - panelWidth - EDGE, minimum, minimum + extra);
}

/** Reuse the dimmed profile and feedback positions. Slide along the HUD
    to clear the object, keeping a short leader on the same side of the glass. */
function probeSpot(
  target: Rect,
  phone: Rect | null,
  menu: Rect | null,
  w: number,
  h: number,
  width: number,
  height: number,
  stacked: boolean,
): Spot {
  const centre = (target.left + target.right - w) / 2;
  const level = (target.top + target.bottom - h) / 2;
  const right = width - w - EDGE;
  const bottom = height - h - EDGE;
  const middle = (width - w) / 2;
  // When the hand drops or pans out, keep the reading near screen centre.
  const viewport = { left: 0, top: 0, right: width, bottom: height };
  const glass = phone && overlap(phone, viewport, 0) ? phone : null;
  const cy = glass ? (glass.top + glass.bottom) / 2 : height / 2;
  const half = glass ? (glass.bottom - glass.top) / 2 : height / 3;
  const leftEdge = glass?.left ?? width / 2;
  const rightEdge = glass?.right ?? width / 2;
  const docks = stacked
    ? [
        [Math.min(middle, (menu?.left ?? width) - w - 8), EDGE],
        [middle, bottom],
      ]
    : [
        [
          leftEdge - w - hudGap(width, w, half, leftEdge, -1),
          cy - half * PROFILE_LEVEL,
        ],
        [
          rightEdge + hudGap(width, w, half, width - rightEdge, 1),
          cy - half * FEEDBACK_LEVEL,
        ],
      ];
  const places = docks.flatMap(([dx, dy]) => {
    const dockX = clamp(dx, EDGE, right);
    const dockY = clamp(dy, EDGE, bottom);
    const options = [
      [dockX, dockY],
      [dockX, target.bottom + BOARD_GAP],
      [dockX, target.top - h - BOARD_GAP],
      [target.right + BOARD_GAP, dockY],
      [target.left - w - BOARD_GAP, dockY],
    ];
    if (menu) {
      options.push(
        [dockX, menu.bottom + 8],
        [dockX, menu.top - h - 8],
        [menu.left - w - 8, dockY],
      );
    }
    return options.map(([ox, oy]) => {
      const x = clamp(ox, EDGE, right);
      const y = clamp(oy, EDGE, bottom);
      const rect = { left: x, top: y, right: x + w, bottom: y + h };
      // The canvas clips the leader over the glass. Avoid sending it
      // through the phone unless neither side has room for the reading.
      const crosses =
        glass &&
        ((x + w / 2 <= glass.left && target.right >= glass.right) ||
          (x + w / 2 >= glass.right && target.left <= glass.left) ||
          (y + h / 2 <= glass.top && target.bottom >= glass.bottom) ||
          (y + h / 2 >= glass.bottom && target.top <= glass.top));
      // Score in pixels so grazing an edge costs less than crossing the room.
      const cost =
        Math.hypot(x - dockX, y - dockY) +
        Math.hypot(x - centre, y - level) * 0.5 +
        (crosses ? Math.max(w, h) : 0) +
        Math.sqrt(overlap(rect, target, BOARD_GAP)) * 3 +
        Math.sqrt(overlap(rect, target, 0)) * 5 +
        (glass ? Math.sqrt(overlap(rect, glass, 0)) * 5 : 0);
      return { x, y, cost, blocksMenu: menu && overlap(rect, menu, 8) > 0 };
    });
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
  const angle = still ? 0 : Math.PI / 20;
  const transform = (element: HTMLElement, side: number) => {
    if (!element.childElementCount) return;
    // Keep the profile steady as notes of different heights arrive.
    const available = Math.max(1, height - (side === 1 ? 84 : 40));
    const top = clamp(
      -pose.halfHeight * (side === 1 ? FEEDBACK_LEVEL : PROFILE_LEVEL),
      20 - height / 2,
      20 - height / 2 + available - element.offsetHeight,
    );
    // Keep the near edge in the viewport when the panels turn.
    const inner =
      pose.halfWidth +
      hudGap(
        width,
        element.offsetWidth,
        pose.halfHeight,
        width / 2 - pose.halfWidth,
        side,
      );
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
  const [popup, setPopup] = usePopup();
  const reading = typeof popup === "object" ? popup : null;
  const { ref: probeBox } = usePopupSurface({
    active: !!probe,
    anchor: reading?.trigger,
    onDismiss: () => setPopup(null),
  });

  // Let the pointer cross the gap between a mark and its reading. Once
  // selected, it stays open until another action dismisses it.
  useEffect(() => {
    const box = probeBox.current;
    if (!box || !reading || reading.expanded || reading.input !== "mouse")
      return;
    let timer: number;
    const stay = () => window.clearTimeout(timer);
    const leave = () => {
      stay();
      timer = window.setTimeout(
        () => setPopup((current) => (current === reading ? null : current)),
        300,
      );
    };
    const targets = [box, reading.trigger];
    for (const target of targets) {
      target.addEventListener("pointerenter", stay);
      target.addEventListener("pointerleave", leave);
    }
    return () => {
      stay();
      for (const target of targets) {
        target.removeEventListener("pointerenter", stay);
        target.removeEventListener("pointerleave", leave);
      }
    };
  }, [probeBox, reading, setPopup]);
  const leadHand = useRef<HTMLSpanElement>(null);

  // Retain the last reading just long enough for it to leave the room.
  const [leaving, setLeaving] = useState(feedback);
  // A live funnel can fill without changing its key.
  if (feedback && feedback !== leaving) setLeaving(feedback);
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
          // A long explanation can gain a line or two at phone widths.
          // Fit it above the resting glass without moving the video.
          const room = pose
            ? origin.height / 2 - pose.halfHeight - reading.offsetTop - 12
            : Infinity;
          reading.style.transform =
            room > 0 && reading.offsetHeight > room
              ? `scale(${room / reading.offsetHeight})`
              : "";
        }
      }

      const markers: Marker[] = [];
      const probing = now.probe !== null;
      const pBox = probeBox.current;
      if (now.probe && pBox) {
        const anchor = rectOf(now.probe.anchor);
        const target = anchor && {
          left: clamp(anchor.left, 0, origin.width),
          right: clamp(anchor.right, 0, origin.width),
          top: clamp(anchor.top, 0, origin.height),
          bottom: clamp(anchor.bottom, 0, origin.height),
        };
        pBox.style.visibility = target ? "visible" : "hidden";
        if (target) {
          const toggle = layer
            .closest(".room")
            ?.querySelector(".room-menu-toggle");
          const menu = toggle
            ? localRect(toggle.getBoundingClientRect(), origin)
            : null;
          // Leave a row for pause when an expanded reading is too wide
          // to sit beside it on a small screen.
          const available =
            menu && pBox.offsetWidth + EDGE + 8 > menu.left
              ? Math.max(menu.top, origin.height - menu.bottom) - EDGE - 8
              : origin.height - 2 * EDGE;
          const scale = Math.min(
            1,
            (origin.width - 2 * EDGE) / pBox.offsetWidth,
            available / pBox.offsetHeight,
          );
          const w = pBox.offsetWidth * scale;
          const h = pBox.offsetHeight * scale;
          const { x, y } = probeSpot(
            target,
            phone,
            menu,
            w,
            h,
            origin.width,
            origin.height,
            compact.matches,
          );
          pBox.style.transformOrigin = "0 0";
          pBox.style.transform = scale < 1 ? `scale(${scale})` : "";
          pBox.style.left = `${Math.round(x)}px`;
          pBox.style.top = `${Math.round(y)}px`;
          if (!pBox.hasAttribute("data-out")) pBox.dataset.out = "";
          const box = { left: x, top: y, right: x + w, bottom: y + h };
          const at = rootOf(now.probe.anchor, target, box, phone);
          const to = gripOf(box, at);
          if (
            target.left < target.right &&
            target.top < target.bottom &&
            Math.hypot(at[0] - to[0], at[1] - to[1]) >= 12
          ) {
            markers.push({
              at,
              to,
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
  }, [projection, probeBox]);

  return (
    <div
      className={["scan-layer", probe && "is-probing", className]
        .filter(Boolean)
        .join(" ")}
      ref={root}
      inert={paused}
    >
      <canvas className="scan-markers" ref={canvas} aria-hidden="true" />
      {probe && reading && (
        <ObjectProbe
          ref={probeBox}
          probe={probe}
          onToggle={() => {
            setPopup(reading.expanded ? null : { ...reading, expanded: true });
          }}
        />
      )}
      <span className="scan-lead" ref={leadHand} aria-hidden="true">
        <PixelIcon name="point" size={HAND} />
      </span>
      <div className="scan-profile" ref={file}>
        {profile}
      </div>
      <div
        className={feedback ? "scan-feedback" : "scan-feedback is-leaving"}
        ref={review}
        inert={!!probe || !feedback}
        role="status"
      >
        {feedback || leaving}
      </div>
    </div>
  );
}

export default ScanLayer;
