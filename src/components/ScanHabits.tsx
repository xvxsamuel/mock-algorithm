import type { ProfileSlot, ProfileState } from "../hooks/useStory";
import ScanSlotValue from "./ScanSlotValue";
import SlotChart from "./SlotChart";

function Line({ slot, label }: { slot: ProfileSlot; label: string }) {
  const classes = ["scan-habit"];
  if (slot.red && slot.open) classes.push("is-red");
  if (slot.fresh) classes.push("is-fresh");
  return (
    <div className={classes.join(" ")}>
      <div className="scan-habit-head">
        <span className="scan-k">{label}</span>
        <ScanSlotValue slot={slot} />
      </div>
      {slot.open && slot.chart && <SlotChart chart={slot.chart} />}
    </div>
  );
}

/**
 * Bottom left of the phone: you right now. How long you stay on things,
 * how you feel, and how often it still tries something new on you.
 */
function ScanHabits({ profile }: { profile: ProfileState }) {
  const attention = profile.slots.find((s) => s.key === "attention");
  const mood = profile.slots.find((s) => s.key === "mood");
  const explore = Math.round(profile.explore * 100);
  return (
    <section className="scan-group scan-habits" aria-label="You right now">
      <span className="scan-group-tab">YOU RIGHT NOW</span>
      <div className="scan-box scan-habits-box">
        {attention?.open && <Line slot={attention} label="ATTENTION" />}
        {mood?.open && <Line slot={mood} label="MOOD" />}
        <div className="scan-habit scan-explore">
          <span className="scan-k">SHOWS YOU NEW STUFF</span>
          <span className="scan-explore-bar" aria-hidden="true">
            <i style={{ width: `${explore}%` }} />
          </span>
          <span className="scan-explore-value">{explore}%</span>
        </div>
      </div>
    </section>
  );
}

export default ScanHabits;
