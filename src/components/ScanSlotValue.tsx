import type { ProfileSlot } from "../hooks/useStory";
import PixelIcon from "./PixelIcon";

/** What it has worked out for one profile line, or a blank until then. */
function ScanSlotValue({ slot }: { slot: ProfileSlot }) {
  if (!slot.open) {
    return (
      <span className="scan-slot-lock">
        <span aria-hidden="true">▒▒▒▒</span>
      </span>
    );
  }
  return (
    <span className="scan-slot-value">
      {slot.icon && <PixelIcon name={slot.icon} size={16} />}
      {slot.value}
      {slot.fresh && <em>NEW</em>}
    </span>
  );
}

export default ScanSlotValue;
