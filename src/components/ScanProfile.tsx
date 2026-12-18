import type { ProfileState } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import { Meter } from "./ScanTag";
import ScanSlotValue from "./ScanSlotValue";

/** A pixel bust: the person it is building out of you. */
function Portrait() {
  return (
    <span className="hud-portrait" aria-hidden="true">
      <svg viewBox="0 0 12 13" shapeRendering="crispEdges">
        <rect x="4" y="2" width="4" height="4" />
        <rect x="3" y="3" width="6" height="2" />
        <rect x="5" y="6" width="2" height="1" />
        <rect x="2" y="7" width="8" height="6" />
        <rect x="1" y="9" width="10" height="4" />
      </svg>
    </span>
  );
}

/**
 * Top left: your file, as a character sheet it is filling in. Plain facts
 * in cream, the one number it acts on in red, how well it knows you in
 * cyan. Each line stays empty until a pop-up has announced it.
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
  return (
    <HudWindow
      name="YOUR FILE"
      end={`${profile.signals.toLocaleString("en-US")} NOTES`}
      label="Your file: who the feed thinks you are"
      className="hud-file"
    >
      <div className="hud-file-top">
        <Portrait />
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
      {easy?.open && (
        <div className="hud-stat">
          <span>EASY TO PUSH</span>
          <strong>{easy.value}</strong>
        </div>
      )}
      <div className="hud-know">
        <span className="hud-k">HOW WELL YOU ARE KNOWN</span>
        <b>{sure}%</b>
      </div>
      <Meter value={profile.confidence} blocks={20} />
    </HudWindow>
  );
}

export default ScanProfile;
