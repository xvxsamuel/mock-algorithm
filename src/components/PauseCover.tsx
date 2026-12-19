import { usePopupSurface } from "../hooks/usePopup";
import PixelIcon from "./PixelIcon";
import "./PauseCover.css";

type PauseCoverProps = { onResume: () => void };

/**
 * Over the phone while the simulation is paused: the feed can't be
 * scrolled under it, and a press anywhere on it goes on.
 */
function PauseCover({ onResume }: PauseCoverProps) {
  const cover = usePopupSurface({ onDismiss: onResume });

  return (
    <div {...cover} className="pause-dialog" aria-label="Paused">
      <button
        type="button"
        className="pause-cover"
        aria-label="Paused. Resume"
        onClick={onResume}
      >
        <span className="pause-cover-box">
          <PixelIcon name="pause" size={32} />
          <span>Paused</span>
        </span>
        <span className="pause-cover-hint">Tap to go on</span>
      </button>
    </div>
  );
}

export default PauseCover;
