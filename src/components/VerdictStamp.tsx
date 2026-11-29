import type { ExhibitState } from "../hooks/useStory";
import "./VerdictStamp.css";

/** The red rubber stamp that slams onto a real fake on the phone. */
function VerdictStamp({ state }: { state: ExhibitState }) {
  return (
    <div className="verdict" role="status">
      <span className="verdict-badge">REAL FAKE</span>
      {state.stamped && (
        <div className="verdict-stamp">
          <strong>{state.exhibit.verdict}</strong>
          <span>{state.exhibit.checker}</span>
        </div>
      )}
    </div>
  );
}

export default VerdictStamp;
