import { forwardRef, type CSSProperties } from "react";
import type { ProbeData, RoomMarkAnchor } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import PixelIcon, { type PixelIconName } from "./PixelIcon";
import { Meter } from "./ScanTag";
import SlotChart from "./SlotChart";

type ObjectProbeProps = {
  probe: ProbeData;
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

const CONTROL = { keyboard: "ENTER", touch: "TAP AGAIN" };

/** The projected object handles input so moving over the reading never
    blocks a swipe or grabs focus away from the object. */
const ObjectProbe = forwardRef<HTMLDivElement, ObjectProbeProps>(
  function ObjectProbe({ probe, style }, ref) {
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
          {probe.expanded && <p className="probe-fact">{probe.fact}</p>}
          <div className="probe-action">
            <span>
              {probe.input && probe.input !== "mouse"
                ? CONTROL[probe.input]
                : `CLICK ${probe.title.replace(/^(THE|YOUR) /, "")}`}
            </span>
            {probe.expanded
              ? probe.input === "touch"
                ? "CLOSE"
                : "LESS"
              : probe.anchor === "tv"
                ? "SOURCE"
                : "DETAILS"}
          </div>
        </HudWindow>
      </div>
    );
  },
);

export default ObjectProbe;
