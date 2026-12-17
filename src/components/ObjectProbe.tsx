import { forwardRef, type CSSProperties } from "react";
import type { ProbeData } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import { Meter } from "./ScanTag";
import SlotChart from "./SlotChart";

type ObjectProbeProps = {
  probe: ProbeData;
  style?: CSSProperties;
};

/**
 * Hover a room object: what it stands for, its one live number, a small
 * picture of it, and one fact from the real world.
 */
const ObjectProbe = forwardRef<HTMLDivElement, ObjectProbeProps>(
  function ObjectProbe({ probe, style }, ref) {
    return (
      <div
        ref={ref}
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
          <strong className="probe-value">{probe.value}</strong>
          {probe.meter !== undefined && (
            <Meter value={probe.meter} blocks={14} red={probe.hot} />
          )}
          {probe.chart && (
            <div className="probe-chart">
              <SlotChart chart={probe.chart} />
            </div>
          )}
          <p className="probe-fact">{probe.fact}</p>
        </HudWindow>
      </div>
    );
  },
);

export default ObjectProbe;
