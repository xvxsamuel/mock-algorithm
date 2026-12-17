import type { RailState } from "../hooks/useStory";
import HudWindow from "./HudWindow";
import PixelIcon from "./PixelIcon";
import { Meter } from "./ScanTag";

/**
 * Up next: the video it drew for you, like a card pulled from a deck,
 * with what kind of pick it is, how many it passed over, and what it
 * was chosen for. The title leads; only the kind of pick can be red.
 */
function UpNext({ rail }: { rail: RailState }) {
  const total = rail.parts.reduce((sum, part) => sum + part.value, 0) || 1;
  const picked = rail.items.find((item) => item.picked) ?? rail.items[0];
  const others = Math.max(rail.candidates - 1, rail.items.length - 1);
  const parts = [...rail.parts].sort((a, b) => b.value - a.value).slice(0, 3);
  return (
    <HudWindow
      name="UP NEXT"
      label="How the next video was picked"
      className="hud-upnext"
    >
      <div className="hud-pick">
        <span className={`hud-card${rail.red ? " is-red" : ""}`}>
          {picked && <PixelIcon name={picked.icon} size={24} />}
        </span>
        <div>
          <span className={`hud-chip${rail.red ? " is-red" : ""}`}>
            {rail.reason}
          </span>
          <strong className="hud-title">{rail.title}</strong>
          {others > 0 && (
            <span className="hud-sub">
              Picked over {others.toLocaleString("en-US")}{" "}
              {others === 1 ? "other" : "others"}
            </span>
          )}
        </div>
      </div>
      {parts.length > 0 && (
        <div className="hud-why">
          <span className="hud-k">CHOSEN FOR</span>
          <ul>
            {parts.map((part, i) => (
              <li key={part.key} className={i === 0 ? "is-top" : undefined}>
                <span>{part.label}</span>
                <Meter value={part.value / total} blocks={10} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </HudWindow>
  );
}

export default UpNext;
