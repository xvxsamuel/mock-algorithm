import type { RailState } from "../hooks/useStory";
import PixelIcon from "./PixelIcon";
import { Meter } from "./ScanTag";

/**
 * Top right of the phone: how the next video was chosen. A few candidates
 * each get a score and one is picked; the bars under them show what the
 * winning score was made of.
 */
function UpNext({ rail }: { rail: RailState }) {
  const total = rail.parts.reduce((sum, part) => sum + part.value, 0) || 1;
  const classes = ["scan-panel", "scan-rail"];
  if (rail.red) classes.push("is-red");
  return (
    <section
      className={classes.join(" ")}
      aria-label="How the next video was picked"
    >
      <header className="scan-head">
        <h2>UP NEXT</h2>
        <span className="scan-reason">{rail.reason}</span>
      </header>

      <ol className="scan-cands">
        {rail.items.map((item) => (
          <li
            key={item.key}
            className={[
              item.picked ? "is-picked" : "",
              item.red ? "is-red" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <PixelIcon name={item.icon} size={16} />
            <span className="scan-cand-name">
              {item.label}
              {item.badge && <em>{item.badge}</em>}
            </span>
            <Meter value={item.score} blocks={8} red={item.red} />
          </li>
        ))}
      </ol>

      {rail.parts.length > 0 && (
        <div className="scan-mix">
          <span className="scan-k">WHY THIS ONE</span>
          <ul className="scan-mix-rows">
            {[...rail.parts]
              .sort((a, b) => b.value - a.value)
              .map((part) => {
                const share = part.value / total;
                return (
                  <li key={part.key} className={`is-${part.key}`}>
                    <span>{part.label}</span>
                    <b>{Math.round(share * 100)}%</b>
                    <i aria-hidden="true">
                      <i style={{ width: `${Math.max(share * 100, 3)}%` }} />
                    </i>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
    </section>
  );
}

export default UpNext;
