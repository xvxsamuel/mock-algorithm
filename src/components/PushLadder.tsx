import { LADDERS } from "../data/politics";
import type { ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";

/**
 * The rabbit hole: five blocks going down like stairs, with you standing
 * on the step you are on. Only that step is lit, and only its claim is
 * big; the next one waits below.
 */
function PushLadder({ profile }: { profile: ProfileState }) {
  const { push } = profile;
  if (push === null) return null;
  const rungs = LADDERS[push.side].rungs;
  const at = Math.max(push.level, 0);
  const next = rungs[at + 1];
  return (
    <HudWindow
      name="RABBIT HOLE"
      end={`STEP ${at + 1} OF ${rungs.length}`}
      label="The rabbit hole"
      className="hud-hole"
    >
      <ol className="hud-stairs">
        {rungs.map((rung, i) => {
          const state =
            i === at
              ? "is-now"
              : i < at
                ? "is-done"
                : i === at + 1
                  ? "is-next"
                  : "";
          return (
            <li key={rung.label} className={`is-step-${i} ${state}`}>
              {i + 1}
              {i === at && <i className="hud-you" aria-label="You are here" />}
            </li>
          );
        })}
      </ol>
      <strong className="hud-title">{rungs[at].title}</strong>
      {next && (
        <p className="hud-next">
          <span className="hud-k">NEXT</span> {next.title}
        </p>
      )}
    </HudWindow>
  );
}

export default PushLadder;
