import type { ExhibitState } from "../hooks/useStory";
import "./VerdictStamp.css";

/** The red rubber stamp that slams onto a real fake on the phone, once
    you have watched it a while. Before that, nothing marks it out. */
function VerdictStamp({ state }: { state: ExhibitState }) {
  return (
    <div className="verdict" role="status">
      {state.stamped && (
        <div className="verdict-stamp">
          <small>REAL CASE</small>
          <strong>{state.exhibit.verdict}</strong>
          <span>{state.exhibit.checker}</span>
        </div>
      )}
    </div>
  );
}

export default VerdictStamp;
