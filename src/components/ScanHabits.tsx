import {
  ATTENTION_STEPS,
  MOOD_STEPS,
  type ProfileSlot,
  type ProfileState,
} from "../hooks/useStory";
import HudWindow from "./HudWindow";

/** A meter in named steps: the one you are on lit. */
function Steps({
  label,
  slot,
  steps,
  redEnd = false,
}: {
  label: string;
  slot: ProfileSlot | undefined;
  steps: readonly string[];
  /** The last step lights red: the one red thing in this box. */
  redEnd?: boolean;
}) {
  const at = slot?.open ? steps.indexOf(slot.value) : -1;
  return (
    <div className="hud-steps">
      <span className="hud-k">{label}</span>
      <ol>
        {steps.map((step, i) => (
          <li
            key={step}
            className={[
              i === at ? "is-now" : "",
              redEnd && i === steps.length - 1 ? "is-end" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Bottom left: you right now. How long you stay on things and how you
 * feel, each a row of named steps, and how often it still shows you
 * something new.
 */
function ScanHabits({ profile }: { profile: ProfileState }) {
  const attention = profile.slots.find((s) => s.key === "attention");
  const mood = profile.slots.find((s) => s.key === "mood");
  const every = Math.max(Math.round(1 / Math.max(profile.explore, 0.01)), 1);
  return (
    <HudWindow name="YOU RIGHT NOW" label="You right now" className="hud-now">
      <Steps label="ATTENTION SPAN" slot={attention} steps={ATTENTION_STEPS} />
      <Steps label="MOOD" slot={mood} steps={MOOD_STEPS} redEnd />
      <p className="hud-next">
        <span className="hud-k">SOMETHING NEW</span>{" "}
        {every === 1 ? "every video" : `1 in ${every} videos`}
      </p>
    </HudWindow>
  );
}

export default ScanHabits;
