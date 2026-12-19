import type { Descent } from "../hooks/useReelFeedback";
import HudWindow from "./HudWindow";

/** A band per layer of this particular topic. Only point to the layer
    reached on the last reel, never the one the feed might try next. */
function PushLadder({ descent }: { descent: Descent }) {
  const { topic, layer, total, from, to } = descent;
  const height = total * 20;
  const halfWidthAt = (index: number) => Math.round(52 - (index / total) * 42);
  return (
    <HudWindow
      name="RABBIT HOLE"
      hot
      end={topic}
      label={`${topic} rabbit hole, layer ${layer} of ${total}`}
      className="hud-hole"
    >
      <strong>
        LAYER {layer} OF {total}
      </strong>
      <div>
        <p>
          First <b>{from}</b>
        </p>
        <p>
          Now <b>{to}</b>
        </p>
      </div>
      <svg viewBox={`0 0 128 ${height}`} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => {
          const y = i * 20;
          const half = halfWidthAt(i);
          const step = half - halfWidthAt(i + 1);
          const current = i + 1 === layer;
          return (
            <g
              key={i}
              className={
                current ? "is-current" : i < layer ? "is-past" : undefined
              }
            >
              <rect x={64 - half} y={y} width={half * 2} height={20} />
              <path
                className="hole-edge"
                d={`M${64 - half} ${y}v20h${step} M${64 + half} ${y}v20h${-step}`}
              />
              {current && (
                <path
                  d={`M${51 - half} ${y + 2}v14h3v-3h3v-3h3v-2h-3v-3h-3v-3z`}
                />
              )}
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
