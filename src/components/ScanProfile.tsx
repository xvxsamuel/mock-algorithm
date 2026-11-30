import type { ProfileState } from "../hooks/useStory";
import PixelIcon from "./PixelIcon";
import SlotChart from "./SlotChart";

/**
 * The panel left of the phone: what the algorithm believes about you. It
 * starts nearly empty. Each line opens when its notch on the confidence
 * bar is reached; only the next one still locked shows, and when.
 */
function ScanProfile({ profile }: { profile: ProfileState }) {
  const percent = Math.round(profile.confidence * 100);
  const learned = profile.slots.some((slot) => slot.open);
  // Only what it has learned, and the next thing it is working out.
  const next = profile.slots.find((slot) => !slot.open);
  const shown = profile.slots.filter((slot) => slot.open || slot === next);
  const classes = ["scan-profile"];
  if (profile.red) classes.push("is-red");
  return (
    <section
      className={classes.join(" ")}
      aria-label="What it believes about you"
    >
      <header className="scan-box scan-you">
        <div className="scan-head">
          <h2>YOU</h2>
          <span className="scan-count">
            <b>{profile.signals.toLocaleString("en-US")}</b>
            <small>THINGS NOTED</small>
          </span>
        </div>
        {/* Always the same. It watches everything you do, and you do not
            move. */}
        <div className="scan-motion">
          <span className="scan-k">MOTION</span>
          <strong>STILL</strong>
        </div>
      </header>

      <div className="scan-box">
        <div className="scan-sure">
          <span className="scan-k">HOW SURE IT IS</span>
          <strong>{percent}%</strong>
        </div>
        <div className="scan-sure-bar" aria-hidden="true">
          <i className="scan-sure-fill" style={{ width: `${percent}%` }} />
          {profile.slots.map((slot) => (
            <i
              key={slot.key}
              className={slot.open ? "scan-notch is-open" : "scan-notch"}
              style={{ left: `${slot.opensAt * 100}%` }}
            />
          ))}
        </div>

        <div className="scan-phase">
          <span className="scan-k">NOW</span>
          <span className="scan-phase-name">{profile.phase}</span>
        </div>
      </div>

      {learned && (
        <div className="scan-box scan-explore">
          <span className="scan-k">SHOWS YOU NEW STUFF</span>
          <span className="scan-explore-bar" aria-hidden="true">
            <i style={{ width: `${Math.round(profile.explore * 100)}%` }} />
          </span>
          <span className="scan-explore-value">
            {Math.round(profile.explore * 100)}%
          </span>
        </div>
      )}

      <ul className="scan-slots">
        {shown.map((slot) => {
          const state = !slot.open
            ? "is-locked"
            : slot.fresh
              ? "is-fresh"
              : "is-open";
          return (
            <li
              key={slot.key}
              className={`scan-box ${state}${slot.red && slot.open ? " is-red" : ""}`}
            >
              <span className="scan-k">{slot.label}</span>
              {slot.open && (
                <span className="scan-slot-value">
                  {slot.icon && <PixelIcon name={slot.icon} size={16} />}
                  {slot.value}
                  {slot.fresh && <em>NEW</em>}
                </span>
              )}
              {slot.open && slot.chart && <SlotChart chart={slot.chart} />}
              {!slot.open && (
                <span className="scan-slot-lock">
                  <span aria-hidden="true">▒▒▒▒</span>
                  <small>AT {Math.round(slot.opensAt * 100)}%</small>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {profile.fakes && (
        <div className="scan-box scan-fakes">
          <span className="scan-k">REAL FAKES SEEN</span>
          <strong>
            {profile.fakes.seen}
            <small>OF {profile.fakes.total}</small>
          </strong>
        </div>
      )}
    </section>
  );
}

export default ScanProfile;
