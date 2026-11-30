import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Anchor, ScanTag as ScanTagData } from "../hooks/useStory";
import ScanTag from "./ScanTag";

/** Every thing a tag can point at, for the boot sweep. */
const ALL_ANCHORS: readonly Anchor[] = [
  "phone",
  "clock",
  "tv",
  "window",
  "fire",
  "plaques",
];

/** Keeps a box this far inside the page's edges. */
const EDGE = 16;
/** The columns beside the phone sit this far from its edges. */
const GAP = 28;
/** A tag that goes folds away for this long, so the boxes under it slide
    up instead of jumping. */
const LEAVE_MS = 360;

/** A box in one of the columns beside the phone. */
export type DockItem = { key: string; node: ReactNode };

type Rect = { left: number; top: number; right: number; bottom: number };

/** Where an anchor is on the page right now, or null if out of view. */
function anchorRect(anchor: Anchor, origin: DOMRect): Rect | null {
  const element =
    anchor === "phone"
      ? document.querySelector(".room-phone-body")
      : document.querySelector(`[data-mark="${anchor}"]`);
  if (!(element instanceof HTMLElement)) return null;
  if (element.style.visibility === "hidden") return null;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return {
    left: rect.left - origin.left,
    top: rect.top - origin.top,
    right: rect.right - origin.left,
    bottom: rect.bottom - origin.top,
  };
}

/** Corner brackets around a box, as one SVG path. */
function bracketsOf(r: Rect): string {
  const l = Math.min(14, (r.right - r.left) / 3, (r.bottom - r.top) / 3);
  return [
    `M${r.left} ${r.top + l}V${r.top}H${r.left + l}`,
    `M${r.right - l} ${r.top}H${r.right}V${r.top + l}`,
    `M${r.right} ${r.bottom - l}V${r.bottom}H${r.right - l}`,
    `M${r.left + l} ${r.bottom}H${r.left}V${r.bottom - l}`,
  ].join("");
}

/** A line from the box to the nearest point of what it points at: on the
    diagonal first, then straight. */
function leaderOf(box: Rect, target: Rect): string {
  const targetMiddle = (target.left + target.right) / 2;
  const boxMiddle = (box.left + box.right) / 2;
  const fromRight = targetMiddle > boxMiddle;
  const qx = fromRight ? box.right : box.left;
  const qy = box.top + 12;
  const px = Math.min(Math.max(qx, target.left), target.right);
  const py = Math.min(Math.max(qy, target.top), target.bottom);
  const dx = qx - px;
  const dy = qy - py;
  const d = Math.min(Math.abs(dx), Math.abs(dy));
  const ex = px + Math.sign(dx) * d;
  const ey = py + Math.sign(dy) * d;
  return `M${px} ${py}L${ex} ${ey}L${qx} ${qy}`;
}

type ScanLayerProps = {
  tags: readonly ScanTagData[];
  /** Brackets sweep over everything it watches, once. */
  booting?: boolean;
  /** Tags snap in one after the other, this far apart (ms). */
  stagger?: number;
  /** Stacked in the column left of the phone, above its tags. */
  left?: readonly DockItem[];
  /** Stacked in the column right of the phone, under its tags. */
  right?: readonly DockItem[];
  className?: string;
};

type Leaving = { tag: ScanTagData; batch: number };

/** Which column a tag goes in, or null if it sits next to what it points
    at. */
function dockOf(tag: ScanTagData): "left" | "right" | null {
  if (tag.place === "right-top") return "right";
  if (tag.place === "left-low") return "left";
  return null;
}

/**
 * Draws scan tags over the hut: each box, the line from it to what it
 * points at, and brackets around that thing. Things in the room move as
 * you look around, so the lines are redrawn every frame.
 */
function ScanLayer({
  tags,
  booting = false,
  stagger = 0,
  left = [],
  right = [],
  className,
}: ScanLayerProps) {
  const root = useRef<HTMLDivElement>(null);
  const boxes = useRef(new Map<string, HTMLDivElement>());
  const lines = useRef(new Map<string, SVGPathElement>());
  const marks = useRef(new Map<string, SVGPathElement>());
  const leftDock = useRef<HTMLDivElement>(null);
  const rightDock = useRef<HTMLDivElement>(null);
  const latest = useRef({ tags, booting });

  // Tags that just went: kept a moment, folding away. State, the React way.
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
      .filter((tag) => !keys.has(tag.key) && dockOf(tag) !== null)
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

  useEffect(() => {
    latest.current = { tags, booting };
  });

  useEffect(() => {
    let request = 0;
    const frame = () => {
      request = requestAnimationFrame(frame);
      const layer = root.current;
      if (layer === null) return;
      const origin = layer.getBoundingClientRect();
      const { tags: now, booting: sweep } = latest.current;
      const rects = new Map<Anchor, Rect | null>();
      const rectOf = (anchor: Anchor) => {
        if (!rects.has(anchor)) rects.set(anchor, anchorRect(anchor, origin));
        return rects.get(anchor) ?? null;
      };

      for (const tag of now) {
        const box = boxes.current.get(tag.key);
        const line = lines.current.get(tag.key);
        const target = rectOf(tag.anchor);
        if (!box || !line) continue;
        if (tag.place === "near" && target !== null) {
          const [ox, oy] = tag.offset ?? [40, 40];
          const cx = (target.left + target.right) / 2 + ox;
          const cy = (target.top + target.bottom) / 2 + oy;
          const w = box.offsetWidth;
          const h = box.offsetHeight;
          const x = Math.min(Math.max(cx, EDGE), origin.width - w - EDGE);
          const y = Math.min(Math.max(cy, EDGE), origin.height - h - EDGE);
          box.style.left = `${x.toFixed(0)}px`;
          box.style.top = `${y.toFixed(0)}px`;
        }
        if (target === null) {
          line.setAttribute("d", "");
          continue;
        }
        const r = box.getBoundingClientRect();
        line.setAttribute(
          "d",
          leaderOf(
            {
              left: r.left - origin.left,
              top: r.top - origin.top,
              right: r.right - origin.left,
              bottom: r.bottom - origin.top,
            },
            target,
          ),
        );
      }

      const wanted = new Set<Anchor>(now.map((tag) => tag.anchor));
      if (sweep) for (const anchor of ALL_ANCHORS) wanted.add(anchor);
      for (const [anchor, path] of marks.current) {
        const target = wanted.has(anchor as Anchor)
          ? rectOf(anchor as Anchor)
          : null;
        path.setAttribute("d", target === null ? "" : bracketsOf(target));
      }

      // The columns hug the phone, level with its top.
      const phone = rectOf("phone");
      const leftElement = leftDock.current;
      const rightElement = rightDock.current;
      if (phone && leftElement && rightElement) {
        const top = Math.max(phone.top, EDGE);
        const leftX = Math.max(
          phone.left - GAP - leftElement.offsetWidth,
          EDGE,
        );
        const rightX = Math.min(
          phone.right + GAP,
          origin.width - rightElement.offsetWidth - EDGE,
        );
        leftElement.style.transform = `translate(${leftX.toFixed(0)}px, ${top.toFixed(0)}px)`;
        rightElement.style.transform = `translate(${rightX.toFixed(0)}px, ${top.toFixed(0)}px)`;
      }
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, []);

  /** The tags in one column, newest on top, and the ones folding away. */
  const docked = (side: "left" | "right") => [
    ...tags
      .filter((tag) => dockOf(tag) === side)
      .map((tag) => (
        <div key={tag.key} className="scan-slot">
          <div>
            <ScanTag
              tag={tag}
              ref={(element) => {
                if (element) boxes.current.set(tag.key, element);
                else boxes.current.delete(tag.key);
              }}
            />
          </div>
        </div>
      )),
    ...seen.leaving
      .filter((item) => dockOf(item.tag) === side)
      .map((item) => (
        <div key={`gone-${item.tag.key}`} className="scan-slot is-leaving">
          <div>
            <ScanTag tag={item.tag} />
          </div>
        </div>
      )),
  ];

  const red = new Set(
    tags.filter((t) => t.tone === "red").map((t) => t.anchor),
  );

  return (
    <div
      className={["scan-layer", className].filter(Boolean).join(" ")}
      ref={root}
    >
      <svg className="scan-lines" aria-hidden="true">
        {ALL_ANCHORS.concat(["scale", "door", "evidence"]).map((anchor) => (
          <path
            key={anchor}
            className={red.has(anchor) ? "scan-mark is-red" : "scan-mark"}
            ref={(element) => {
              if (element) marks.current.set(anchor, element);
              else marks.current.delete(anchor);
            }}
          />
        ))}
        {tags.map((tag, i) => (
          <path
            key={tag.key}
            className={tag.tone === "red" ? "scan-line is-red" : "scan-line"}
            style={{ animationDelay: `${i * stagger}ms` }}
            ref={(element) => {
              if (element) lines.current.set(tag.key, element);
              else lines.current.delete(tag.key);
            }}
          />
        ))}
      </svg>
      {tags.map((tag, i) =>
        dockOf(tag) === null ? (
          <ScanTag
            key={tag.key}
            tag={tag}
            className={`is-${tag.place}`}
            style={{ animationDelay: `${i * stagger}ms` }}
            ref={(element) => {
              if (element) boxes.current.set(tag.key, element);
              else boxes.current.delete(tag.key);
            }}
          />
        ) : null,
      )}
      <div className="scan-dock is-left" ref={leftDock}>
        {left.map((item) => (
          <div key={item.key} className="scan-slot">
            <div>{item.node}</div>
          </div>
        ))}
        {docked("left")}
      </div>
      <div className="scan-dock is-right" ref={rightDock}>
        {docked("right")}
        {right.map((item) => (
          <div key={item.key} className="scan-slot">
            <div>{item.node}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default ScanLayer;
