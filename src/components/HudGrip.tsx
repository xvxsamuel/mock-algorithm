import type { HudState } from "../hooks/useStory";
import "./Hud.css";

/** The right HUD panel: how hard it holds you, and where it pushes you. */
function HudGrip({ hud }: { hud: HudState }) {
  const { grip, push } = hud;
  const low = grip.value < 0.25;
  return (
    <section className="hud hud-grip" aria-label="How hard it holds you">
      <header className="hud-head">
        <span className="hud-red">GRIP</span>
        <span className="hud-time">{hud.time}</span>
      </header>
      <p className={grip.red ? "hud-word is-red" : "hud-word"}>
        <span className={low ? "is-blink" : ""}>{grip.word}</span>
      </p>
      <div className="hud-bar" aria-hidden="true">
        <i
          className={low ? "is-red" : ""}
          style={{ width: `${Math.round(grip.value * 100)}%` }}
        />
        <b />
      </div>
      {push && (
        <div className="hud-push">
          <span className="hud-red">PUSH · {push.door}</span>
          <span className="hud-start">✓ {push.start}</span>
          <span className="hud-dim">↓</span>
          <span className={push.level === 0 ? "hud-now is-calm" : "hud-now"}>
            {push.now}
          </span>
          <div className="hud-steps">
            <span aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <i
                  key={i}
                  className={
                    i > push.level ? "" : i === 0 ? "is-calm" : "is-red"
                  }
                />
              ))}
            </span>
            <span className={push.level >= 4 ? "hud-red" : "hud-dim"}>
              {push.note}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

export default HudGrip;
