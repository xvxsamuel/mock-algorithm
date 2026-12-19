import { forwardRef, type MouseEventHandler } from "react";
import type { ScanTag as ScanTagData } from "../hooks/useStory";
import InterestText from "./InterestText";
import PixelIcon from "./PixelIcon";
import SlotChart from "./SlotChart";

/** A row of square blocks, filled `value` of the way (0 to 1). */
export function Meter({
  value,
  blocks = 12,
  red = false,
}: {
  value: number;
  blocks?: number;
  red?: boolean;
}) {
  const on = Math.round(Math.min(Math.max(value, 0), 1) * blocks);
  return (
    <span className={red ? "scan-meter is-red" : "scan-meter"} aria-hidden>
      {Array.from({ length: blocks }, (_, i) => (
        <i key={i} className={i < on ? "is-on" : undefined} />
      ))}
    </span>
  );
}

type ScanTagProps = {
  tag: ScanTagData;
  onReport?: MouseEventHandler<HTMLButtonElement>;
  className?: string;
};

/**
 * A board the room holds out to you: a picture of what it is about, a few
 * big words, the evidence as a chart, and at most one short sentence.
 */
const ScanTag = forwardRef<HTMLDivElement, ScanTagProps>(function ScanTag(
  { tag, className, onReport },
  ref,
) {
  const red = tag.tone === "red";
  const classes = ["scan-tag", "hud-win", red ? "is-hot" : "is-learned"];
  if (className) classes.push(className);
  return (
    <div
      ref={ref}
      className={classes.join(" ")}
      role="status"
      aria-label={`${tag.name}: ${tag.value}`}
    >
      <p className="hud-stamp">
        <span>{tag.name}</span>
        {tag.endPlate && <small>{tag.endPlate}</small>}
      </p>
      <div className="scan-head">
        {tag.icon && (
          <span className="scan-icon">
            <PixelIcon name={tag.icon} size={32} />
          </span>
        )}
        <strong className="scan-value">
          <InterestText>{tag.value}</InterestText>
        </strong>
      </div>
      {tag.meter !== undefined && <Meter value={tag.meter} red={red} />}
      {tag.chart && <SlotChart chart={tag.chart} />}
      {tag.rows && tag.rows.length > 0 && (
        <dl className="scan-rows">
          {tag.rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {tag.line && (
        <p className="scan-line-text">
          <InterestText>{tag.line}</InterestText>
        </p>
      )}
      {onReport && (
        <button className="probe-action" type="button" onClick={onReport}>
          Read TV report
        </button>
      )}
    </div>
  );
});

export default ScanTag;
