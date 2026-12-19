import { useId } from "react";
import type { Descent } from "../hooks/useReelFeedback";
import HudWindow from "./HudWindow";

const WIDTH = 234;
const TIP = 62;
const BAND = 28;
const GAP = 4;
const YOU =
  "M4 0h2v4H4zM9 0h2v4H9zM3 4h9v6H3zM0 10h15v9H0zM3 19h3v6H3zM9 19h3v6H9z";
const ARROW = "M0 0h2v2h2v2h2v2h2v2h-2v2h-2v2h-2v2h-2z";

/** The marker, arrow and leader all point at the last confirmed step.
    The band below it fills as evidence builds, without moving the player. */
function PushLadder({ descent }: { descent: Descent }) {
  const { topic, previous, layer, total, state, from, to, progress } = descent;
  const selected = state === "reached" ? layer : previous;
  const gradient = useId();
  const depth = total * (BAND + GAP) - GAP;
  const middle = (selected - 1) * (BAND + GAP) + BAND / 2;
  const edge = (y: number) => ((WIDTH - TIP) / 2) * (y / depth);
  const slice = (top: number, bottom: number) =>
    `${edge(top)},${top} ${WIDTH - edge(top)},${top} ${WIDTH - edge(bottom)},${bottom} ${edge(bottom)},${bottom}`;

  return (
    <HudWindow
      name="RABBIT HOLE"
      label={`${topic} rabbit hole, step ${selected} of ${total}`}
      className={`hud-hole is-${state}`}
    >
      <div className="hole-category">
        <span className="hud-k">CATEGORY</span>
        <span className="hud-category">{topic}</span>
      </div>
      <p className="hole-definition">
        The longer a topic holds attention, the more extreme the clips can get.
      </p>
      <svg
        className="hud-funnel"
        viewBox={`-16 -2 ${WIDTH + 32} ${depth + 6}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={gradient}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="0"
            y1="0"
            y2={depth}
          >
            <stop stopColor="#829781" />
            <stop offset="1" stopColor="#263e35" />
          </linearGradient>
        </defs>
        {Array.from({ length: total }, (_, i) => {
          const step = i + 1;
          const top = i * (BAND + GAP);
          const bottom = top + BAND;
          const current = step === selected;
          return (
            <g key={step} className={current ? "is-current" : undefined}>
              <polygon
                className="hole-band"
                points={slice(top, bottom)}
                fill={`url(#${gradient})`}
              />
              {step === layer && state === "testing" && progress > 0 && (
                <polygon
                  className="hole-fill"
                  points={slice(bottom - BAND * progress, bottom)}
                />
              )}
              {step === layer && state === "stopped" && (
                <path
                  className="hole-stop"
                  d={`M${WIDTH / 2 - 20} ${bottom - 3}l40 -22`}
                />
              )}
              <text x={WIDTH / 2 + (current ? 10 : 0)} y={top + BAND / 2 + 1}>
                {step}
              </text>
            </g>
          );
        })}
        <path
          className="hole-arrow"
          transform={`translate(${edge(middle) - 13} ${middle - 7})`}
          d={ARROW}
        />
        <path
          className="hole-lead"
          d={`M${WIDTH - edge(middle)} ${middle}H${WIDTH + 14}V${depth + 4}`}
        />
        <g transform={`translate(${WIDTH / 2 - 15} ${middle - 10})`}>
          <g
            className="hole-person"
            style={{
              ["--drop-from" as string]: `${(previous - selected) * (BAND + GAP)}px`,
            }}
          >
            <path transform="scale(.8)" d={YOU} />
          </g>
        </g>
      </svg>
      <div className="hole-step">
        <div className="hole-status">
          <span>
            STEP {selected}/{total}
          </span>
          {state === "testing"
            ? `TESTING ${layer}`
            : state === "stopped"
              ? "STOPPED HERE"
              : "MOVED DEEPER"}
        </div>
        <p>
          {state === "stopped" ? (
            <>
              The feed tried <b>{to}</b> twice, then stopped.
            </>
          ) : state === "testing" ? (
            <>
              After <b>{from}</b>, the feed is testing <b>{to}</b>.
            </>
          ) : (
            <>
              The feed went from <b>{from}</b> to <b>{to}</b>.
            </>
          )}
        </p>
      </div>
    </HudWindow>
  );
}

export default PushLadder;
