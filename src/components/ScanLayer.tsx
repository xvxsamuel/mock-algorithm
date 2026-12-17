import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ROOM_MARK_ANCHORS,
  type Anchor,
  type ProbeData,
  type ScanTag as ScanTagData,
} from "../hooks/useStory";
import ObjectProbe from "./ObjectProbe";
import ScanTag from "./ScanTag";

/** All 9 room anchors (phone + 8 hoverable room objects) for the boot sweep. */
const ALL_ANCHORS: readonly Anchor[] = ["phone", ...ROOM_MARK_ANCHORS];

const EDGE = 16;
const GAP = 28;
const NEAR = 10;
const PLATE = 14;
const CORNER = 34;
const LEAVE_MS = 360;

export type DockItem = { key: string; node: ReactNode };

type Rect = { left: number; top: number; right: number; bottom: number };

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

function bracketsOf(r: Rect): string {
  const l = Math.min(14, (r.right - r.left) / 3, (r.bottom - r.top) / 3);
  return [
    `M${r.left} ${r.top + l}V${r.top}H${r.left + l}`,
    `M${r.right - l} ${r.top}H${r.right}V${r.top + l}`,
    `M${r.right} ${r.bottom - l}V${r.bottom}H${r.right - l}`,
    `M${r.left + l} ${r.bottom}H${r.left}V${r.bottom - l}`,
  ].join("");
}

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
  /** Live hover/focus metric probe over a 3D room object, or null. */
  probe?: ProbeData | null;
  booting?: boolean;
  stagger?: number;
  topLeft?: readonly DockItem[];
  topRight?: readonly DockItem[];
  bottomLeft?: readonly DockItem[];
  bottomRight?: readonly DockItem[];
  above?: readonly DockItem[];
  below?: readonly DockItem[];
  className?: string;
};

type Dock = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

type Leaving = { tag: ScanTagData; batch: number };

function dockOf(tag: ScanTagData): Dock | null {
  if (tag.place === "right-top") return "topRight";
  if (tag.place === "left-low") return "bottomLeft";
  return null;
}

function ScanLayer({
  tags,
  probe = null,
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
  const probeBox = useRef<HTMLDivElement>(null);
  const probeLine = useRef<SVGPathElement>(null);
  const latest = useRef({ tags, booting, probe });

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
    latest.current = { tags, booting, probe };
  });

  useEffect(() => {
    let request = 0;
    const frame = () => {
      request = requestAnimationFrame(frame);
      const layer = root.current;
      if (layer === null) return;
      const origin = layer.getBoundingClientRect();
      const { tags: now, booting: sweep, probe: activeProbe } = latest.current;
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
          const y = Math.min(
            Math.max(cy, EDGE + PLATE),
            origin.height - h - EDGE,
          );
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

      const phone = rectOf("phone");

      // Position hovered ObjectProbe cleanly beside its target without overlapping the phone
      const pBox = probeBox.current;
      const pLine = probeLine.current;
      if (activeProbe && pBox && pLine) {
        const target = rectOf(activeProbe.anchor);
        if (target === null) {
          pBox.style.visibility = "hidden";
          pLine.setAttribute("d", "");
        } else {
          pBox.style.visibility = "visible";
          const w = pBox.offsetWidth || 312;
          const h = pBox.offsetHeight || 220;
          const clampX = (vx: number) =>
            Math.min(Math.max(vx, EDGE), origin.width - w - EDGE);
          const clampY = (vy: number) =>
            Math.min(Math.max(vy, EDGE + PLATE), origin.height - h - EDGE);
          const overlaps = (a: Rect, b: Rect, pad = 10) =>
            a.left < b.right + pad &&
            a.right > b.left - pad &&
            a.top < b.bottom + pad &&
            a.bottom > b.top - pad;

          const targetMidX = (target.left + target.right) / 2;
          const phoneMidX = phone
            ? (phone.left + phone.right) / 2
            : origin.width / 2;
          const rightOfPhone = targetMidX >= phoneMidX;

          const candidates: readonly [number, number][] = rightOfPhone
            ? [
                [target.right + 18, target.top - 8],
                [origin.width - w - EDGE, target.bottom + 18],
                [origin.width - w - EDGE, target.top - h - 18],
                [target.left - w - 18, target.top - 8],
              ]
            : [
                [target.left - w - 18, target.top - 8],
                [EDGE, target.bottom + 18],
                [EDGE, target.top - h - 18],
                [target.right + 18, target.top - 8],
              ];

          let chosenX = clampX(rightOfPhone ? origin.width - w - EDGE : EDGE);
          let chosenY = clampY(target.top - 8);
          for (const [cx, cy] of candidates) {
            const x = clampX(cx);
            const y = clampY(cy);
            const boxRect: Rect = {
              left: x,
              top: y,
              right: x + w,
              bottom: y + h,
            };
            const hitsPhone = phone !== null && overlaps(boxRect, phone, 14);
            const hitsTarget = overlaps(boxRect, target, 6);
            if (!hitsPhone && !hitsTarget) {
              chosenX = x;
              chosenY = y;
              break;
            }
          }

          pBox.style.left = `${chosenX.toFixed(0)}px`;
          pBox.style.top = `${chosenY.toFixed(0)}px`;
          pLine.setAttribute(
            "d",
            leaderOf(
              {
                left: chosenX,
                top: chosenY,
                right: chosenX + w,
                bottom: chosenY + h,
              },
              target,
            ),
          );
        }
      } else if (pLine) {
        pLine.setAttribute("d", "");
      }

      const wanted = new Set<Anchor>(now.map((tag) => tag.anchor));
      if (activeProbe) wanted.add(activeProbe.anchor);
      if (sweep) for (const anchor of ALL_ANCHORS) wanted.add(anchor);
      for (const [anchor, path] of marks.current) {
        const target = wanted.has(anchor as Anchor)
          ? rectOf(anchor as Anchor)
          : null;
        path.setAttribute("d", target === null ? "" : bracketsOf(target));
      }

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
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, []);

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

  const red = new Set<Anchor>(
    tags.filter((t) => t.tone === "red").map((t) => t.anchor),
  );
  if (probe?.hot) red.add(probe.anchor);

  return (
    <div
      className={["scan-layer", probe && "is-probing", className]
        .filter(Boolean)
        .join(" ")}
      ref={root}
    >
      <svg className="scan-lines" aria-hidden="true">
        {ALL_ANCHORS.map((anchor) => (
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
        <path
          className={probe?.hot ? "scan-line is-red" : "scan-line"}
          ref={probeLine}
        />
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
      {probe && <ObjectProbe ref={probeBox} probe={probe} />}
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
