import type { ReflectionState } from "../algorithm/reflection";
import "./ReflectionFace.css";

/**
 * Your reflection in the black glass of the dead phone. For now one
 * neutral low-poly head, lit blue by the TV. The state is passed in so
 * face variants can plug in later without changing anything around it.
 */
function ReflectionFace({ state }: { state: ReflectionState }) {
  return (
    <div className="reflection" data-rage={state.rage.toFixed(2)}>
      <i className="reflection-sheen" aria-hidden="true" />
      <svg viewBox="0 0 200 300" aria-hidden="true">
        <polygon
          className="reflection-head"
          points="100,40 140,58 152,100 146,150 128,184 100,196 72,184 54,150 48,100 60,58"
        />
        <polygon
          className="reflection-body"
          points="20,300 34,250 70,224 100,232 130,224 166,250 180,300"
        />
        <rect className="reflection-eye" x="76" y="112" width="12" height="4" />
        <rect
          className="reflection-eye"
          x="112"
          y="112"
          width="12"
          height="4"
        />
      </svg>
      <span className="reflection-label">[ REFLECTION · FACE LATER ]</span>
    </div>
  );
}

export default ReflectionFace;
