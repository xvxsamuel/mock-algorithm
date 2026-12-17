import type { SlotChart as SlotChartData } from "../hooks/useStory";
import PixelIcon from "./PixelIcon";
import "./SlotChart.css";

const pct = (value: number) =>
  `${Math.round(Math.min(Math.max(value, 0), 1) * 100)}%`;

/**
 * A small picture that replaces a sentence: a few bars, a run of columns
 * over time, a marker between two ends, two arms of a test, the rabbit
 * hole in miniature, coins for sold slots, or the last reels in a row.
 */
function SlotChart({ chart }: { chart: SlotChartData }) {
  switch (chart.kind) {
    case "bars":
      return (
        <ul className="slot-chart slot-bars" aria-hidden="true">
          {chart.rows.map((row, i) => (
            <li key={row.label} style={{ animationDelay: `${i * 90}ms` }}>
              {row.icon && <PixelIcon name={row.icon} size={10} />}
              <span>{row.label}</span>
              <i>
                <i style={{ width: pct(row.value) }} />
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
                style={{
                  height: `${Math.max(Math.round(value * 100), 6)}%`,
                  animationDelay: `${i * 40}ms`,
                }}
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
            <i style={{ left: pct(chart.value) }} />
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
                left: pct(chart.start),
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
    case "versus":
      return (
        <ul className="slot-chart slot-versus" aria-hidden="true">
          {chart.rows.map((row, i) => (
            <li
              key={row.label}
              className={row.win ? "is-win" : undefined}
              style={{ animationDelay: `${i * 220}ms` }}
            >
              <span>{row.label}</span>
              <i>
                <i style={{ width: pct(row.value) }} />
              </i>
              <em>{row.text}</em>
            </li>
          ))}
        </ul>
      );
    case "steps":
      return (
        <ol className="slot-chart slot-steps" aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => {
            const classes = [`is-${i}`];
            if (i <= chart.level) classes.push("is-held");
            if (chart.testing === i) classes.push("is-testing");
            if (chart.stalled === i) classes.push("is-refused");
            return (
              <li
                key={i}
                className={classes.join(" ")}
                style={{ animationDelay: `${i * 120}ms` }}
              >
                {chart.testing === i && (
                  <b style={{ height: pct(chart.lean) }} />
                )}
              </li>
            );
          })}
        </ol>
      );
    case "coins":
      return (
        <ol className="slot-chart slot-coins" aria-hidden="true">
          {Array.from({ length: Math.min(chart.sold, 12) }, (_, i) => (
            <li
              key={i}
              className={i < chart.held ? "is-held" : undefined}
              style={{ animationDelay: `${i * 110}ms` }}
            >
              €
            </li>
          ))}
        </ol>
      );
    case "cells":
      return (
        <ol className="slot-chart slot-cells" aria-hidden="true">
          {chart.cells.map((on, i) => (
            <li
              key={i}
              className={on ? "is-on" : undefined}
              style={{ animationDelay: `${i * 70}ms` }}
            />
          ))}
        </ol>
      );
  }
}

export default SlotChart;
