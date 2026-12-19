import type { ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";

function ScanHabits({ profile }: { profile: ProfileState }) {
  const habits = profile.slots.filter(
    (slot) => slot.key === "attention" || slot.key === "mood",
  );
  return (
    <HudWindow name="YOU RIGHT NOW" label="You right now" className="hud-now">
      {habits.map((slot) => (
        <p className="hud-next" key={slot.key}>
          <span className="hud-k">{slot.label}</span>{" "}
          {slot.open ? slot.value : "—"}
        </p>
      ))}
      {profile.plays > 1 && (
        <p className="hud-next">
          The feed used {profile.topicTests} of the {profile.plays} videos you
          watched to test your interests.
        </p>
      )}
    </HudWindow>
  );
}

export default ScanHabits;
