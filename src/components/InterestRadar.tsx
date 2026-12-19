import { useRef } from "react";
import {
  CATEGORIES,
  ORGANIC_CATEGORIES,
  type Category,
} from "../data/categories";
import { useElementSize } from "../hooks/useElementSize";
import type { LinkNote } from "../hooks/useLinks";
import "./InterestRadar.css";

/** The shape never shrinks below this, so a new profile is a small dot. */
const CORE = 0.1;
/** Interest that fills an axis completely, until someone goes beyond it. */
const FULL = 1.5;
const SIZE = 260;
const CENTER = SIZE / 2;
const RADIUS = 92;
/** Extra room left and right so the labels stay inside the picture. */
const SIDE = 46;
/** The labels' smallest size on screen, in px, however small it is drawn. */
const LABEL_PX = 12;
/** Departure Mono's width per letter, as a share of the font size. */
const CHAR_EM = 350 / 550;
/** White Rabbit Pixel in the room HUD. */
const PROFILE_CHAR_EM = 13 / 22;

type InterestRadarProps = {
  topics: { name: Category; score: number }[];
  current: Category | null;
  /** The room tracks the eight ordinary interests separately from politics. */
  profile?: boolean;
  /** "more" or "less" for a topic a line from the phone just reached. */
  notes: LinkNote[];
};

/**
 * Your interests as a shape that grows towards what you watch. Topics you
 * reject collapse to the middle and their names turn pink.
 */
function InterestRadar({
  topics,
  current,
  notes,
  profile = false,
}: InterestRadarProps) {
  const ref = useRef<SVGSVGElement>(null);
  const { width, height } = useElementSize(ref);
  // How big one unit of the drawing is on screen.
  const scale =
    width > 0 && height > 0
      ? Math.min(width / (SIZE + SIDE * 2), height / SIZE)
      : 1;
  const categories = profile ? ORGANIC_CATEGORIES : CATEGORIES;
  const pointAt = (i: number, r: number) =>
    polar(i, profile ? r * 0.8 : r, categories.length);
  const labelSize = profile
    ? Math.min(22, Math.max(17, 12 / scale))
    : Math.max(LABEL_PX, LABEL_PX / scale);
  const scores = new Map(topics.map((topic) => [topic.name, topic.score]));
  const max = profile
    ? 1
    : Math.max(FULL, ...topics.map((topic) => topic.score));
  const points = categories.map((name, i) => {
    const score = scores.get(name) ?? 0;
    // Square root, so a small interest is still visible next to a big one.
    const r =
      score > 0 ? CORE + (1 - CORE) * Math.sqrt(score / max) : CORE * 0.5;
    return pointAt(i, r);
  });
  const shape = `M ${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L ")} Z`;

  return (
    <svg
      ref={ref}
      className="radar"
      viewBox={`${-SIDE} 0 ${SIZE + SIDE * 2} ${SIZE}`}
      role="img"
      aria-label={
        profile
          ? `Interests inferred from your viewing. Strongest first: ${
              topics
                .filter((t) => t.name !== "news" && t.score > 0)
                .map((t) => t.name)
                .join(", ") || "none yet"
            }`
          : "Interest profile"
      }
      data-link-hub=""
    >
      {[0.33, 0.66, 1].map((ring) => (
        <path
          key={ring}
          className="radar-ring"
          d={`M ${categories.map((_, i) => xy(pointAt(i, ring))).join(" L ")} Z`}
        />
      ))}
      {categories.map((name, i) => {
        const end = pointAt(i, 1);
        return (
          <line
            key={name}
            className={
              name === current ? "radar-axis is-current" : "radar-axis"
            }
            x1={CENTER}
            y1={CENTER}
            x2={end.x}
            y2={end.y}
          />
        );
      })}
      <path className="radar-shape" d={shape} />
      {points.map((point, i) => (
        <circle
          key={categories[i]}
          className="radar-dot"
          cx={point.x}
          cy={point.y}
          r={categories[i] === current ? 4 : 2.5}
        />
      ))}
      {categories.map((name, i) => {
        const label = pointAt(i, profile ? 1.46 : 1.2);
        const score = scores.get(name) ?? 0;
        const tone =
          name === current ? "is-current" : score < -0.05 ? "is-down" : "";
        if (profile) {
          const title = name === "finance" ? "MONEY" : name.toUpperCase();
          const w = Math.ceil(title.length * labelSize * PROFILE_CHAR_EM) + 10;
          const h = labelSize + 6;
          // Keep the side labels outside the polygon, with room for COOKING.
          const side = i === 2 || i === 6;
          const offset = side ? SIZE / 2 + SIDE - w / 2 : i % 2 ? 115 : 0;
          const x = CENTER + (label.x < CENTER ? -offset : offset);
          return (
            <g
              key={name}
              className={`radar-tag ${tone}`}
              transform={`translate(${x} ${label.y})`}
              data-link={`topic:${name}`}
            >
              <rect x={-w / 2} y={-h / 2} width={w} height={h} />
              <text
                style={{ fontSize: labelSize }}
                textAnchor="middle"
                dominantBaseline="middle"
                y={1}
              >
                {title}
              </text>
            </g>
          );
        }
        return (
          <text
            key={name}
            className={`radar-label ${tone}`}
            style={{ fontSize: labelSize }}
            x={label.x}
            y={label.y}
            textAnchor={anchor(label.x)}
            dominantBaseline="middle"
            data-link={`topic:${name}`}
          >
            {name}
          </text>
        );
      })}
      {/* By the topic's own name, so it reads "more cooking". Drawn here,
          not by the line, so it is always right where the name is. */}
      {notes.map((note) => {
        const i = categories.findIndex(
          (name) => `topic:${name}` === note.target,
        );
        if (i < 0) return null;
        const label = pointAt(i, 1.2);
        const side = anchor(label.x);
        // Where the name's middle is: the labels hang off their anchor.
        const width = (name: string) => name.length * labelSize * CHAR_EM;
        const nameWidth = width(categories[i]);
        const middle =
          side === "start"
            ? label.x + nameWidth / 2
            : side === "end"
              ? label.x - nameWidth / 2
              : label.x;
        let x: number;
        let y: number;
        let noteAnchor: "start" | "middle";
        if (side === "middle") {
          // Top and bottom names: no room above or below, so it sits after
          // the name on the same line.
          x = middle + nameWidth / 2 + labelSize * 0.6;
          y = label.y;
          noteAnchor = "start";
        } else {
          // Side names: centred over the name, or under it on the bottom
          // half, and never past the edge of the picture.
          const half = width(note.label) / 2;
          x = Math.min(Math.max(middle, -SIDE + half), SIZE + SIDE - half);
          y = label.y + (label.y > CENTER + 8 ? 1 : -1) * labelSize * 1.15;
          noteAnchor = "middle";
        }
        return (
          <text
            key={note.id}
            className={`radar-note is-${note.tone}`}
            style={{
              fontSize: labelSize,
              animationDelay: `${note.delay}ms`,
              animationDuration: `${note.duration - note.delay}ms`,
            }}
            x={x}
            y={y}
            textAnchor={noteAnchor}
            dominantBaseline="middle"
          >
            {note.label}
          </text>
        );
      })}
    </svg>
  );
}

function polar(i: number, r: number, count: number) {
  const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
  return {
    x: CENTER + Math.cos(angle) * RADIUS * r,
    y: CENTER + Math.sin(angle) * RADIUS * r,
  };
}

function xy(point: { x: number; y: number }): string {
  return `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
}

function anchor(x: number): "start" | "middle" | "end" {
  if (Math.abs(x - CENTER) < 8) return "middle";
  return x > CENTER ? "start" : "end";
}

export default InterestRadar;
