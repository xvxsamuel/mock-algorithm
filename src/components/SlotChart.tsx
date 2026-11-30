import type { SlotChart as SlotChartData } from "../hooks/useStory";
import PixelIcon from "./PixelIcon";

/**
 * The small picture under a line of the YOU profile, so it reads at a
 * glance: a few bars, a run of columns over time, or a marker on a line
 * between two ends.
 */
function SlotChart({ chart }: { chart: SlotChartData }) {
  switch (chart.kind) {
    case "bars":
      return (
        <ul className="slot-chart slot-bars" aria-hidden="true">
          {chart.rows.map((row) => (
            <li key={row.label}>
              {row.icon && <PixelIcon name={row.icon} size={10} />}
              <span>{row.label}</span>
              <i>
                <i style={{ width: `${Math.round(row.value * 100)}%` }} />
              </i>
            </li>
          ))}
        </ul>
      );
    case "spark":
      return (
        <div className="slot-chart slot-spark" aria-hidden="true">
          <span className="slot-cols">
            {chart.values.map((value, i) => (
              <i
                key={i}
                style={{ height: `${Math.max(Math.round(value * 100), 6)}%` }}
              />
            ))}
          </span>
          <span className="slot-ends">
            <small>EARLIER</small>
            <small>NOW</small>
          </span>
        </div>
      );
    case "scale":
      return (
        <div className="slot-chart slot-scale" aria-hidden="true">
          <span className="slot-line">
            <i style={{ left: `${Math.round(chart.value * 100)}%` }} />
          </span>
          <span className="slot-ends">
            <small>{chart.from}</small>
            <small>{chart.to}</small>
          </span>
        </div>
      );
    case "band":
      return (
        <div className="slot-chart slot-scale" aria-hidden="true">
          <span className="slot-line">
            <b
              style={{
                left: `${Math.round(chart.start * 100)}%`,
                width: `${Math.max(Math.round((chart.end - chart.start) * 100), 3)}%`,
              }}
            />
          </span>
          <span className="slot-ends">
            <small>{chart.from}</small>
            <small>{chart.to}</small>
          </span>
        </div>
      );
  }
}

export default SlotChart;
