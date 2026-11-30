import type { ProfileState } from "../hooks/useStory";
import ScanSlotValue from "./ScanSlotValue";
import SlotChart from "./SlotChart";

/**
 * Top left of the phone: who it thinks you are, as an ID card with a
 * scanned silhouette. It starts nearly blank; each line fills in when it
 * is sure enough, and the next one it is working out shows when.
 */
function ScanProfile({ profile }: { profile: ProfileState }) {
  const slot = (key: string) => profile.slots.find((s) => s.key === key);
  const age = slot("age");
  const topic = slot("topic");
  const next = profile.slots.find((s) => !s.open);
  return (
    <section className="scan-group scan-id" aria-label="Who it thinks you are">
      <div className="scan-box scan-id-card">
        <i className="scan-mug" aria-hidden="true">
          <i />
        </i>
        <div className="scan-id-rows">
          <div className="scan-head">
            <h2>YOU</h2>
            <span className="scan-count">
              <b>{profile.signals.toLocaleString("en-US")}</b>
              <small>THINGS NOTED</small>
            </span>
          </div>
          {/* Always the same. It watches everything you do, and you do not
              move. */}
          <div className="scan-id-row">
            <span className="scan-k">MOTION</span>
            <strong>STILL</strong>
          </div>
          {age && (
            <div className={`scan-id-row${age.fresh ? " is-fresh" : ""}`}>
              <span className="scan-k">AGE</span>
              <ScanSlotValue slot={age} />
            </div>
          )}
          {topic && (
            <div className={`scan-id-row${topic.fresh ? " is-fresh" : ""}`}>
              <span className="scan-k">INTO</span>
              <ScanSlotValue slot={topic} />
            </div>
          )}
        </div>
        {topic?.open && topic.chart && (
          <div className="scan-id-chart">
            <SlotChart chart={topic.chart} />
          </div>
        )}
      </div>
      {next && (
        <div className="scan-box scan-next">
          <span className="scan-k">WORKING OUT</span>
          <span>{next.label}</span>
          <small>AT {Math.round(next.opensAt * 100)}%</small>
        </div>
      )}
    </section>
  );
}

export default ScanProfile;
