import { topicLabel, type HudState } from "../hooks/useStory";
import "./Hud.css";

const SIZE = 248;
const MID = SIZE / 2;
const RADIUS = 78;

function point(i: number, count: number, r: number): [number, number] {
  const turn = (-90 + (360 / count) * i) * (Math.PI / 180);
  return [MID + r * Math.cos(turn), MID + r * Math.sin(turn)];
}

function ring(count: number, r: (i: number) => number): string {
  return Array.from({ length: count }, (_, i) =>
    point(i, count, r(i))
      .map((n) => n.toFixed(1))
      .join(","),
  ).join(" ");
}

function Pips({ count, red }: { count: number; red: boolean }) {
  return (
    <span className="hud-pips" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <i key={i} className={i < count ? (red ? "is-red" : "is-on") : ""} />
      ))}
    </span>
  );
}

/** The left HUD panel: what it has mapped about you. */
function HudYou({ hud }: { hud: HudState }) {
  const count = hud.radar.length;
  const sure = hud.confidence >= 1;
  const percent = Math.round(hud.confidence * 100);
  const pushAt = hud.radar.findIndex((entry) => entry.name === hud.pushTopic);
  return (
    <section
      className={hud.guesses ? "hud hud-you has-guesses" : "hud hud-you"}
      aria-label="What it knows about you"
    >
      <header className="hud-head">
        <h2 className={hud.tracking ? "is-tracking" : ""}>
          {hud.tracking ? "TRACKING ON" : "YOU"}
        </h2>
        <span className="hud-dim">{hud.signals} SIGNALS</span>
      </header>
      <div className={sure ? "hud-learn is-sure" : "hud-learn"}>
        <p>
          <span className="hud-dim">
            {sure ? "PROFILE LOCKED" : "LEARNING YOU"}
          </span>
          <span>{percent}% SURE</span>
        </p>
        <div className="hud-bar" aria-hidden="true">
          <i style={{ width: `${percent}%` }} />
        </div>
      </div>
      {hud.radarShown && (
        <svg
          className="hud-radar"
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label="Interest radar"
        >
          <polygon
            className="hud-radar-ring"
            points={ring(count, () => RADIUS)}
          />
          <polygon
            className="hud-radar-ring is-inner"
            points={ring(count, () => RADIUS / 2)}
          />
          <polygon
            className="hud-radar-shape"
            points={ring(
              count,
              (i) => RADIUS * Math.max(hud.radar[i].value, 0.05),
            )}
          />
          {pushAt >= 0 &&
            (() => {
              const [x, y] = point(
                pushAt,
                count,
                RADIUS * Math.max(hud.radar[pushAt].value, 0.05),
              );
              return (
                <rect
                  className="hud-radar-push"
                  x={x - 6}
                  y={y - 6}
                  width={12}
                  height={12}
                />
              );
            })()}
          {hud.radar.map((entry, i) => {
            const [x, y] = point(i, count, RADIUS + 18);
            const anchor =
              Math.abs(x - MID) < 4 ? "middle" : x > MID ? "start" : "end";
            const hit = hud.hit?.name === entry.name;
            return (
              <text
                key={entry.name}
                x={x}
                y={y + 4}
                textAnchor={anchor}
                className={
                  entry.name === hud.pushTopic
                    ? "is-push"
                    : hit
                      ? "is-hit"
                      : undefined
                }
              >
                {topicLabel(entry.name)}
                {hit && hud.hit !== null
                  ? ` ${hud.hit.delta > 0 ? "+" : ""}${hud.hit.delta}`
                  : ""}
              </text>
            );
          })}
        </svg>
      )}
      {hud.guesses && (
        <dl className="hud-guesses">
          {hud.guesses.map((guess) => (
            <div key={guess.label}>
              <dt>{guess.label}</dt>
              <dd className={guess.red ? "is-red" : ""}>
                <Pips count={guess.pips} red={guess.red} />
                {guess.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export default HudYou;
