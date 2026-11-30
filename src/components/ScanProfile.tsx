import type { ProfileState } from "../hooks/useStory";
import PixelIcon from "./PixelIcon";

/**
 * The always-on left panel: what the algorithm believes about you. It
 * starts empty. Each line opens when its notch on the confidence bar is
 * reached, and says how sure it was when it did.
 */
function ScanProfile({ profile }: { profile: ProfileState }) {
  const percent = Math.round(profile.confidence * 100);
  const classes = ["scan-panel", "scan-profile"];
  if (profile.red) classes.push("is-red");
  return (
    <section
      className={classes.join(" ")}
      aria-label="What it believes about you"
    >
      <header className="scan-head">
        <h2>YOU</h2>
        <span className="scan-count">
          <b>{profile.signals.toLocaleString("en-US")}</b>
          <small>SIGNALS</small>
        </span>
      </header>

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

      <div className="scan-explore">
        <span className="scan-k">TRIES NEW THINGS</span>
        <span className="scan-explore-bar" aria-hidden="true">
          <i style={{ width: `${Math.round(profile.explore * 100)}%` }} />
        </span>
        <span className="scan-explore-value">
          {Math.round(profile.explore * 100)}%
        </span>
      </div>

      <ul className="scan-slots">
        {profile.slots.map((slot) => {
          const state = !slot.open
            ? "is-locked"
            : slot.fresh
              ? "is-fresh"
              : "is-open";
          return (
            <li
              key={slot.key}
              className={`${state}${slot.red && slot.open ? " is-red" : ""}`}
            >
              <span className="scan-k">{slot.label}</span>
              {slot.open ? (
                <span className="scan-slot-value">
                  {slot.icon && <PixelIcon name={slot.icon} size={16} />}
                  {slot.value}
                  {slot.fresh && <em>NEW</em>}
                </span>
              ) : (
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
        <div className="scan-fakes">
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
