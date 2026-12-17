import { formatRungHeld } from "../algorithm/reflection";
import { LADDERS } from "../data/politics";
import type { ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";

/* The funnel in SVG units: a rim to stand on, then one band per step, each
   narrower than the one above, down to the tip. */
const WIDTH = 262;
const TIP = 58;
const RIM = 25;
const BAND = 24;
const GAP = 3;
/** The pixel person, 5 by 7, drawn at three times that size. */
const YOU = "M1 0h3v2H1zM0 2h5v3H0zM1 5h1v2H1zM3 5h1v2H3z";
const YOU_SCALE = 3;
const YOU_WIDTH = 5 * YOU_SCALE;
const YOU_HEIGHT = 7 * YOU_SCALE;
/** The step under test fills up in this many jumps. */
const FILL_STEPS = 8;

function topOf(step: number): number {
  return RIM + step * (BAND + GAP);
}

/**
 * The rabbit hole: a funnel that gets narrower with every step down. You
 * stand on the rim until it has confirmed a step, then drop into that band.
 * The step it is testing fills up like a glass while you watch and only
 * turns solid once it is full. A step you refused gets crossed out.
 */
function PushLadder({ profile }: { profile: ProfileState }) {
  const { push } = profile;
  if (push === null) return null;
  const rungs = LADDERS[push.side].rungs;
  const { level, testing, stalled } = push;
  const focus = testing?.level ?? stalled ?? Math.max(level, 0);
  const depth = rungs.length * BAND + (rungs.length - 1) * GAP;
  const height = RIM + depth + 2;

  /** A slice of the funnel between two depths, as polygon points. */
  const slice = (top: number, bottom: number): string => {
    const wall = (y: number) => ((WIDTH - TIP) / 2) * ((y - RIM) / depth);
    const a = wall(top);
    const b = wall(bottom);
    return `${a},${top} ${WIDTH - a},${top} ${WIDTH - b},${bottom} ${b},${bottom}`;
  };

  const youAt =
    level < 0
      ? [(WIDTH - YOU_WIDTH) / 2, RIM - YOU_HEIGHT - 2]
      : [WIDTH / 2 - 11 - YOU_WIDTH, topOf(level) + (BAND - YOU_HEIGHT) / 2];

  return (
    <HudWindow
      name="RABBIT HOLE"
      end={
        testing !== null
          ? `TESTING STEP ${testing.level + 1}`
          : stalled !== null
            ? "STOPPED"
            : formatRungHeld(level)
      }
      label="The rabbit hole"
      className="hud-hole"
    >
      <svg
        className="hud-funnel"
        viewBox={`-2 0 ${WIDTH + 4} ${height}`}
        aria-hidden="true"
      >
        {rungs.map((rung, i) => {
          const top = topOf(i);
          const classes = ["hud-band", `is-step-${i}`];
          if (i <= level) classes.push(i === level ? "is-now" : "is-done");
          if (testing?.level === i) classes.push("is-testing");
          if (stalled === i) classes.push("is-refused");
          const fill =
            testing?.level === i
              ? Math.round(testing.lean * FILL_STEPS) / FILL_STEPS
              : 0;
          return (
            <g key={rung.label} className={classes.join(" ")}>
              <polygon
                className="hud-band-wall"
                points={slice(top, top + BAND)}
              />
              {fill > 0 && (
                <polygon
                  className="hud-band-fill"
                  points={slice(top + BAND * (1 - fill), top + BAND)}
                />
              )}
              {stalled === i && (
                <line
                  x1={WIDTH / 2 - 24}
                  y1={top + BAND - 3}
                  x2={WIDTH / 2 + 24}
                  y2={top + 3}
                />
              )}
              <text x={WIDTH / 2} y={top + BAND / 2 + 1}>
                {i + 1}
              </text>
            </g>
          );
        })}
        <g
          className="hud-you"
          style={{ transform: `translate(${youAt[0]}px, ${youAt[1]}px)` }}
        >
          <path d={YOU} transform={`scale(${YOU_SCALE})`} />
        </g>
      </svg>
      <strong className="hud-title">{rungs[focus].title}</strong>
      {testing !== null && (
        <p className="hud-next">It is testing whether you will watch this.</p>
      )}
      {stalled !== null && (
        <p className="hud-next">
          You did not watch this, so it stopped pushing.
        </p>
      )}
    </HudWindow>
  );
}

export default PushLadder;
