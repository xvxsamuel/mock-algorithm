import { LADDERS } from "../data/politics";
import type { ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";

/* The funnel in SVG units: a rim to stand on, then one band per step, each
   narrower than the one above, down to the tip. Both sides keep some room
   for the marker that picks out one step. */
const SIDE = 14;
const WIDTH = 234;
const TIP = 54;
const RIM = 31;
const BAND = 27;
const GAP = 3;
/** The pixel person, 15 by 25: head, body and legs in 3 px squares, with
    two short rabbit ears on top. */
const YOU =
  "M4 0h2v4H4zM9 0h2v4H9zM3 4h9v6H3zM0 10h15v9H0zM3 19h3v6H3zM9 19h3v6H9z";
const YOU_WIDTH = 15;
const YOU_HEIGHT = 25;
/** A stepped arrowhead pointing right, 8 by 14. */
const ARROW = "M0 0h2v2h2v2h2v2h2v2h-2v2h-2v2h-2v2h-2z";
const ARROW_WIDTH = 8;
const ARROW_HEIGHT = 14;
/** The step under test fills up in this many jumps. */
const FILL_STEPS = 8;

/** What is going on at the step the window is telling you about. */
type StepState = "trying" | "stopped" | "here" | "next";

const STATE_LABEL: Record<StepState, string> = {
  trying: "BEING TRIED ON YOU",
  stopped: "STOPPED HERE",
  here: "YOU ARE HERE",
  next: "UP NEXT",
};

function topOf(step: number): number {
  return RIM + step * (BAND + GAP);
}

/**
 * The rabbit hole: a funnel that gets narrower with every step down. You
 * stand on the rim until a step has held you, then drop into that band.
 * One step is picked out with a ring, an arrow and a line down to the box
 * under the funnel, which quotes what that step's videos tell you. What is
 * happening with them is said once, when it changes. The step being tried on you fills up like a
 * glass while you watch; a step you did not stay on gets crossed out.
 */
function PushLadder({ profile }: { profile: ProfileState }) {
  const { push } = profile;
  if (push === null) return null;
  const rungs = LADDERS[push.side].rungs;
  const { level, testing, stalled } = push;
  const focus = testing?.level ?? stalled ?? Math.max(level, 0);
  const state: StepState =
    testing !== null
      ? "trying"
      : stalled !== null
        ? "stopped"
        : level >= 0
          ? "here"
          : "next";
  const depth = rungs.length * BAND + (rungs.length - 1) * GAP;
  const height = RIM + depth + 2;

  /** How far the funnel's wall has come in from the side at a depth. */
  const wall = (y: number) => ((WIDTH - TIP) / 2) * ((y - RIM) / depth);

  /** A slice of the funnel between two depths, as polygon points. */
  const slice = (top: number, bottom: number): string => {
    const a = wall(top);
    const b = wall(bottom);
    return `${a},${top} ${WIDTH - a},${top} ${WIDTH - b},${bottom} ${b},${bottom}`;
  };

  const youAt =
    level < 0
      ? [Math.round((WIDTH - YOU_WIDTH) / 2), RIM - YOU_HEIGHT - 2]
      : [WIDTH / 2 - 11 - YOU_WIDTH, topOf(level) + (BAND - YOU_HEIGHT) / 2];

  const focusTop = topOf(focus);
  const focusMiddle = Math.round(focusTop + BAND / 2);
  const focusEdge = wall(focusMiddle);

  const line =
    state === "trying"
      ? "Watch them and you go one step down."
      : state === "stopped"
        ? "They were tried on you. You did not stay on them, so the pushing stopped."
        : state === "next"
          ? "They are tried on you next."
          : level === rungs.length - 1
            ? "This is the bottom. You stayed on the videos at every step."
            : "You stayed on these videos, so you went down to this step.";

  return (
    <HudWindow
      name="RABBIT HOLE"
      expands
      label="The rabbit hole"
      className="hud-hole"
    >
      <svg
        className="hud-funnel"
        viewBox={`${-SIDE} 0 ${WIDTH + SIDE * 2} ${height}`}
        aria-hidden="true"
      >
        {rungs.map((rung, i) => {
          const top = topOf(i);
          const classes = ["hud-band", `is-step-${i}`];
          if (i <= level) classes.push(i === level ? "is-now" : "is-done");
          if (testing?.level === i) classes.push("is-testing");
          if (stalled === i) classes.push("is-refused");
          if (focus === i) classes.push("is-picked");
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
                  y1={top + BAND - 4}
                  x2={WIDTH / 2 + 24}
                  y2={top + 4}
                />
              )}
              <text x={WIDTH / 2} y={top + BAND / 2 + 1}>
                {i + 1}
              </text>
            </g>
          );
        })}
        {/* The step the box below is about: a ring round its band, an arrow
            pointing at it, and a line from it down into the box. */}
        <g className="hud-pick-mark">
          <polygon
            className="hud-pick-ring"
            points={slice(focusTop, focusTop + BAND)}
          />
          <g
            transform={`translate(${Math.round(focusEdge) - ARROW_WIDTH - 4} ${
              focusMiddle - ARROW_HEIGHT / 2
            })`}
          >
            <path className="hud-pick-arrow" d={ARROW} />
          </g>
          <path
            className="hud-pick-lead"
            d={`M${Math.round(WIDTH - focusEdge) + 1} ${focusMiddle}H${
              WIDTH + SIDE - 1
            }V${height}`}
          />
        </g>
        <g
          className="hud-you"
          style={{ transform: `translate(${youAt[0]}px, ${youAt[1]}px)` }}
        >
          <path d={YOU} />
        </g>
      </svg>
      <div className={`hud-step is-${state}`}>
        <p className="hud-step-top">
          <span className="hud-step-chip">STEP {focus + 1}</span>
          <span className="hud-step-state">{STATE_LABEL[state]}</span>
        </p>
        <strong className="hud-title">{rungs[focus].title}</strong>
        {/* Said once when the step changes, then folded away until you
            point at the board. */}
        <p key={`${focus} ${state}`} className="hud-next hud-once">
          {line}
        </p>
      </div>
    </HudWindow>
  );
}

export default PushLadder;
