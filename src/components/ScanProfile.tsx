import { NOT_KNOWN, type ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import { Meter } from "./ScanTag";
import ScanSlotValue from "./ScanSlotValue";

/** The pixel bust, 12 by 13. */
const BUST = [
  [4, 2, 4, 4],
  [3, 3, 6, 2],
  [5, 6, 2, 1],
  [2, 7, 8, 6],
  [1, 9, 10, 4],
] as const;

/**
 * The person it is building out of you: an outline at first, filled in
 * from the feet up the better it knows you.
 */
function Portrait({ known }: { known: number }) {
  const rects = BUST.map(([x, y, width, height]) => (
    <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} />
  ));
  return (
    <span className="hud-portrait" aria-hidden="true">
      <svg viewBox="0 0 12 13" shapeRendering="crispEdges">
        {rects}
      </svg>
      <svg
        className="is-known"
        viewBox="0 0 12 13"
        shapeRendering="crispEdges"
        style={{ clipPath: `inset(${Math.round((1 - known) * 100)}% 0 0 0)` }}
      >
        {rects}
      </svg>
    </span>
  );
}

/**
 * Your file. Folded, it is the figure it is building out of you and what it
 * has worked out so far, with no labels: a new fact lights up as it lands.
 * Point at it and it opens into the full sheet.
 */
function ScanProfile({ profile }: { profile: ProfileState }) {
  const slot = (key: string) => profile.slots.find((s) => s.key === key);
  const rows = [
    ["AGE", slot("age")],
    ["LIKES", slot("topic")],
    ["STEP", slot("step")],
    ["MOOD", slot("mood")],
    ["SIDE", slot("side")],
  ] as const;
  const easy = slot("persuadable");
  const sure = Math.round(profile.confidence * 100);
  // Folded, it only shows what it has actually worked out.
  const known = rows.flatMap(([label, line]) =>
    line?.open && line.value !== NOT_KNOWN ? [{ label, line }] : [],
  );
  return (
    <HudWindow
      name="PROFILE"
      end={`SCORE ${sure}/100`}
      expands
      label="Your file: who the feed thinks you are"
      className="hud-file"
    >
      <div className="hud-file-top">
        <Portrait known={profile.confidence} />
        <ul className="hud-chips">
          {known.map(({ label, line }) => (
            <li
              key={label}
              className={line.fresh ? "is-fresh" : undefined}
              title={label}
            >
              <ScanSlotValue slot={line} />
            </li>
          ))}
          {known.length === 0 && <li className="is-empty">NOTHING YET</li>}
        </ul>
        <dl className="hud-rows">
          {rows.map(([label, line]) =>
            line ? (
              <div key={label} className={line.fresh ? "is-fresh" : undefined}>
                <dt>{label}</dt>
                <dd>
                  <ScanSlotValue slot={line} />
                </dd>
              </div>
            ) : null,
          )}
        </dl>
      </div>
      <div className="hud-more">
        {easy?.open && (
          <div className="hud-stat">
            <span>INFLUENCE SCORE</span>
            <strong>{easy.value}</strong>
          </div>
        )}
        <div className="hud-know">
          <span className="hud-k">
            {profile.signals.toLocaleString("en-US")} DATA POINTS
          </span>
        </div>
        <Meter value={profile.confidence} blocks={20} />
      </div>
    </HudWindow>
  );
}

export default ScanProfile;
