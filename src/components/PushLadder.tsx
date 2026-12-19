import type { Descent } from "../hooks/useReelFeedback";
import HudWindow from "./HudWindow";

/** A band per layer of this particular topic. Only point to the layer
    reached on the last reel, never the one the feed might try next. */
function PushLadder({ descent }: { descent: Descent }) {
  const { topic, layer, total, from, to } = descent;
  const height = total * 20;
  const widthAt = (y: number) => 50 - (y / height) * 34;
  return (
    <HudWindow
      name="RABBIT HOLE"
      hot
      end={topic}
      label={`${topic} rabbit hole, layer ${layer} of ${total}`}
      className="hud-hole"
    >
      <div>
        <strong>
          LAYER {layer} OF {total}
        </strong>
        <p>
          First <b>{from}</b>
        </p>
        <p>
          Now <b>{to}</b>
        </p>
      </div>
      <svg viewBox={`0 0 116 ${height}`} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => {
          const y = i * 20;
          const a = widthAt(y);
          const b = widthAt(y + 17);
          const current = i + 1 === layer;
          return (
            <g
              key={i}
              className={
                current ? "is-current" : i < layer ? "is-past" : undefined
              }
            >
              <polygon
                points={`${64 - a},${y} ${64 + a},${y} ${64 + b},${y + 17} ${64 - b},${y + 17}`}
              />
              {current && <path d={`M${51 - a} ${y + 2}v13l9-6.5z`} />}
              <text x="64" y={y + 13} textAnchor="middle">
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>
    </HudWindow>
  );
}

export default PushLadder;
