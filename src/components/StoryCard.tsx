import type { CSSProperties } from "react";
import type { CardFace } from "../hooks/useStory";
import "./StoryCard.css";

type StoryCardProps = {
  face: CardFace;
  /** Width in px; the card is always 9:16. */
  width?: number;
  tilt?: number;
  className?: string;
  style?: CSSProperties;
};

/** One of the seven cards the hand deals: parchment, walnut, oxblood. */
function StoryCard({
  face,
  width = 150,
  tilt = 0,
  className,
  style,
}: StoryCardProps) {
  return (
    <article
      className={["story-card", className].filter(Boolean).join(" ")}
      style={{
        ...style,
        zoom: width / 150,
        rotate: `${tilt}deg`,
      }}
      aria-label={`${face.head}: ${face.lines.map((l) => l.text).join(", ")}`}
    >
      <header>{face.head}</header>
      <div className="story-card-lines">
        {face.lines.map((line, i) => (
          <span
            key={i}
            className={[
              `is-${line.size ?? "s"}`,
              line.tone === "ox" ? "is-ox" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {line.text}
          </span>
        ))}
      </div>
      <footer>
        <span>@the.algorithm</span>
        <span>{face.n}</span>
      </footer>
    </article>
  );
}

/** The back of a card: what the stack shows. */
export function CardBack({
  width = 84,
  tilt = 0,
}: {
  width?: number;
  tilt?: number;
}) {
  return (
    <div
      className="story-card-back"
      style={{
        width,
        height: Math.round((width * 16) / 9),
        rotate: `${tilt}deg`,
      }}
      aria-hidden="true"
    >
      <i />
    </div>
  );
}

export default StoryCard;
