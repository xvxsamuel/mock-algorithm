import { forwardRef, type CSSProperties } from "react";
import type { ScanTag as ScanTagData } from "../hooks/useStory";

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
  style?: CSSProperties;
  className?: string;
};

/**
 * The scan tag's box: what the algorithm is doing (the verb chip), when
 * (top right), what it measured (label over value, then a meter or rows),
 * and why (the last line). The line to what it points at is drawn by the
 * layer around it.
 */
const ScanTag = forwardRef<HTMLDivElement, ScanTagProps>(function ScanTag(
  { tag, style, className },
  ref,
) {
  const red = tag.tone === "red";
  const classes = ["scan-tag", red ? "is-red" : "is-cyan"];
  if (tag.big) classes.push("is-big");
  if (className) classes.push(className);
  return (
    <div
      ref={ref}
      className={classes.join(" ")}
      style={style}
      role="status"
      aria-label={`${tag.verb}: ${tag.label} ${tag.value}`}
    >
      <header>
        <span className="scan-verb">{tag.verb}</span>
        {tag.when && <span className="scan-when">{tag.when}</span>}
      </header>
      <span className="scan-label">{tag.label}</span>
      <strong className="scan-value">{tag.value}</strong>
      {tag.meter !== undefined && <Meter value={tag.meter} red={red} />}
      {tag.rows && tag.rows.length > 0 && (
        <dl className="scan-rows">
          {tag.rows.map((row) => (
            <div key={row.label} className={row.red ? "is-red" : undefined}>
              <dt>{row.label}</dt>
              <dd>
                {row.meter !== undefined ? (
                  <Meter value={row.meter} blocks={10} red={row.red} />
                ) : (
                  row.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {tag.why && (
        <p className="scan-why">
          <b>WHY</b>
          <span>{tag.why}</span>
        </p>
      )}
    </div>
  );
});

export default ScanTag;
