import { STAGES, type ProfileState } from "../hooks/useStory";

/**
 * Right above the phone, where your eyes already are: the four stages of
 * what it does with you, as a quest track. Done stages go quiet; only
 * the one now lights up, red once it starts pushing.
 */
function ScanStatus({ profile }: { profile: ProfileState }) {
  return (
    <ol className="hud-stages" aria-label="What the feed is doing with you">
      {STAGES.map((stage, i) => {
        const state =
          i === profile.stage ? "is-now" : i < profile.stage ? "is-done" : "";
        return (
          <li
            key={stage}
            className={`${state}${stage === "PUSH" ? " is-push" : ""}`}
            aria-current={i === profile.stage ? "step" : undefined}
          >
            {stage}
          </li>
        );
      })}
    </ol>
  );
}

export default ScanStatus;
