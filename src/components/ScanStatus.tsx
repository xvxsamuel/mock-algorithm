import type { ProfileState } from "../hooks/useStory";

/**
 * Right above the phone, where your eyes already are: how sure it is about
 * you, and what it is doing with you now.
 */
function ScanStatus({ profile }: { profile: ProfileState }) {
  const percent = Math.round(profile.confidence * 100);
  return (
    <div
      className="scan-status"
      aria-label="How sure it is, and what it does now"
    >
      <div className="scan-box scan-status-sure">
        <span className="scan-k">SURE</span>
        <strong>{percent}%</strong>
        <i className="scan-status-bar" aria-hidden="true">
          <i style={{ width: `${percent}%` }} />
        </i>
      </div>
      <div className={`scan-status-now${profile.red ? " is-red" : ""}`}>
        <span className="scan-k">NOW</span>
        <strong>{profile.phase}</strong>
      </div>
    </div>
  );
}

export default ScanStatus;
