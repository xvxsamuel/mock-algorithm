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
];

/** Keeps a box this far inside the page's edges. */
const EDGE = 16;
/** The groups beside the phone sit this far from its edges. */
const GAP = 28;
/** The chips above and below the phone sit this far from it. */
const NEAR = 10;
/** Room for the name plates on the windows' top edges. */
const PLATE = 14;
/** Room for the buttons in the bottom right corner of the screen. */
const CORNER = 34;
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
  /** Near the top of the screen: your file and what comes next (left),
      and the pop-ups (right, over the TV). */
  topLeft?: readonly DockItem[];
  topRight?: readonly DockItem[];
  /** You right now, level with the phone's bottom (left, under its
      tags), and the rabbit hole in the bottom right corner. */
  bottomLeft?: readonly DockItem[];
  bottomRight?: readonly DockItem[];
  /** Centred right above and right below the phone. */
  above?: readonly DockItem[];
  below?: readonly DockItem[];
  className?: string;
};

type Dock = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

type Leaving = { tag: ScanTagData; batch: number };

/** Which group a tag joins, or null if it sits next to what it points
    at. */
function dockOf(tag: ScanTagData): Dock | null {
  if (tag.place === "right-top") return "topRight";
  if (tag.place === "left-low") return "bottomLeft";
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
  topLeft = [],
  topRight = [],
  bottomLeft = [],
  bottomRight = [],
  above = [],
  below = [],
  className,
}: ScanLayerProps) {
  const root = useRef<HTMLDivElement>(null);
  const boxes = useRef(new Map<string, HTMLDivElement>());
  const lines = useRef(new Map<string, SVGPathElement>());
  const marks = useRef(new Map<string, SVGPathElement>());
  const docks = useRef(new Map<string, HTMLDivElement>());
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
        // A tag that sits next to something hidden or out of view goes
        // too, instead of piling up in the corner.
        if (tag.place === "near") {
          box.style.visibility = target === null ? "hidden" : "";
        }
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

      // The groups sit beside the phone: two level with its top, two with its
      // bottom (pushed down if the top ones grow into them), and the chips
      // right above and below it.
      const phone = rectOf("phone");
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
        // Both columns start near the top of the screen, and the right one
        // keeps to the screen's edge, so the TV beside the phone stays in
        // view. The left one holds your file and what comes next; under
        // it, level with the phone's bottom, you right now. The rabbit
        // hole sits in the bottom right corner, under the TV.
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
          const below = a.h > 0 ? top + a.h + NEAR : top;
          const bottom =
            side < 0 ? phone.bottom - b.h : origin.height - b.h - EDGE - CORNER;
          place(lower, x(b.w), Math.max(bottom, below));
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
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, []);

  /** The tags in one group, newest on top, and the ones folding away. */
  const docked = (side: Dock) => [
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
        {ALL_ANCHORS.concat(["scale", "door"]).map((anchor) => (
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
      {(
        [
          ["topLeft", null, topLeft],
          ["bottomLeft", "bottomLeft", bottomLeft],
          ["topRight", "topRight", topRight],
          ["bottomRight", null, bottomRight],
          ["above", null, above],
          ["below", null, below],
        ] as const
      ).map(([name, tagsHere, items]) => (
        <div
          key={name}
          className={`scan-dock is-${name}`}
          ref={(element) => {
            if (element) docks.current.set(name, element);
            else docks.current.delete(name);
          }}
        >
          {tagsHere && docked(tagsHere)}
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
