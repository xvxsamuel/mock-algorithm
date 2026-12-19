import { forwardRef, type CSSProperties } from "react";
import type { ProbeData, RoomMarkAnchor } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import PixelIcon, { type PixelIconName } from "./PixelIcon";
import { Meter } from "./ScanTag";
import SlotChart from "./SlotChart";

type ObjectProbeProps = {
  probe: ProbeData;
  onToggle: () => void;
  style?: CSSProperties;
};

const ICONS: Record<RoomMarkAnchor, PixelIconName> = {
  clock: "clock",
  fire: "stove",
  tv: "tv",
  tally: "tally",
  door: "door",
  scale: "scales",
  body: "hand",
  window: "window",
};

/** The object is the keyboard trigger. Its reading offers the same
    action to a pointer without adding a second stop in the Tab order. */
const ObjectProbe = forwardRef<HTMLDivElement, ObjectProbeProps>(
  function ObjectProbe({ probe, style, onToggle }, ref) {
    return (
      <div
        ref={ref}
        id="room-reading"
        data-object={probe.anchor}
        className="object-probe"
        style={style}
        role="status"
        aria-live="polite"
      >
        <HudWindow
          name={probe.title}
          hot={probe.hot}
          learned={!probe.hot}
          label={`${probe.title}: ${probe.value}`}
          className="object-probe-win"
        >
          <div className="probe-head">
            <span className="scan-icon">
              <PixelIcon name={ICONS[probe.anchor]} size={32} />
            </span>
            <div>
              <span className="hud-k">{probe.caption}</span>
              <strong className="probe-value">{probe.value}</strong>
            </div>
          </div>
          {probe.meter !== undefined && (
            <Meter value={probe.meter} blocks={14} red={probe.hot} />
          )}
          {probe.chart && (
            <div className="probe-chart">
              <SlotChart chart={probe.chart} />
            </div>
          )}
          {probe.expanded && probe.fact && (
            <p className="probe-fact">{probe.fact}</p>
          )}
          {probe.expanded && probe.source && (
            <p className="probe-fact probe-source">Source · {probe.source}</p>
          )}
          <button
            type="button"
            className="probe-action"
            tabIndex={-1}
            onPointerDown={(event) => event.preventDefault()}
            onClick={onToggle}
          >
            {probe.input === "keyboard" && <span>ENTER</span>}
            {probe.expanded
              ? "Close"
              : probe.source
                ? "Show source"
                : "Show details"}
          </button>
        </HudWindow>
      </div>
    );
  },
);

export default ObjectProbe;
