import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import type { Run } from "../algorithm/story";
import type { Library } from "../data/library";
import { PORTRAITS, type Portrait } from "../data/portraits";
import { MOMENTS, replay, type Moment } from "../hooks/screenshots";
import { usePopup } from "../hooks/usePopup";
import "./ScreenshotMenu.css";

type Props = {
  ready: boolean;
  run: Run;
  library: Library;
  frozen: boolean;
  onFreeze: (freeze: boolean) => void;
  onReset: () => void;
  onJump: (
    state: ReturnType<typeof replay> | null,
    tv: boolean,
    face: Portrait | null,
  ) => void;
};

/** Loaded only at ?shots. Leave the room and its WebGL context mounted. */
export default function ScreenshotMenu({
  ready,
  run,
  library,
  frozen,
  onFreeze,
  onReset,
  onJump,
}: Props) {
  const [hidden, setHidden] = useState(false);
  const [, setPopup] = usePopup();

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.repeat ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      if (event.key.toLowerCase() === "h") setHidden((old) => !old);
      if (event.key.toLowerCase() === "f" && ready) onFreeze(!frozen);
      if (frozen && (event.key === "ArrowLeft" || event.key === "ArrowRight"))
        onFreeze(false);
    }
    function touch(event: TouchEvent) {
      if (event.touches.length === 2) setHidden((old) => !old);
    }
    window.addEventListener("keydown", key);
    window.addEventListener("touchstart", touch);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("touchstart", touch);
    };
  }, [ready, frozen, onFreeze]);

  function jump(shot: Moment | Portrait) {
    // Let the normal restart clear per-reel feedback, dialogs and card timers.
    flushSync(() => {
      onFreeze(false);
      onReset();
    });
    if (shot === "start") return;
    const state = typeof shot === "string" ? replay(shot, run, library) : null;
    flushSync(() =>
      onJump(
        state,
        shot === "tv" || shot === "report",
        typeof shot === "string" ? null : shot,
      ),
    );
    const feed = document.querySelector(".phone-feed");
    if (state && feed) feed.scrollTop = state.activeIndex * feed.clientHeight;
    if (shot === "report")
      document
        .querySelector('[data-mark="tv"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    if (shot === "end" || shot === "sources") {
      const recap = document.querySelector(".recap-scroll");
      if (!recap) return;
      recap.scrollTop = recap.scrollHeight;
      // Commit the last card and its glow before the dialog locks scrolling.
      flushSync(() => recap.dispatchEvent(new Event("scroll")));
      if (shot === "sources") setPopup("sources");
    }
  }

  return (
    <aside
      className="shot-menu"
      hidden={hidden}
      data-frozen={frozen}
      aria-label="Screenshot menu"
      onKeyDown={(event) => {
        if (["Enter", " ", "ArrowUp", "ArrowDown"].includes(event.key))
          event.stopPropagation();
      }}
    >
      <header>
        SCREENSHOTS <small>DEV</small>
      </header>
      <fieldset disabled={!ready}>
        <legend>Moments</legend>
        {Object.entries(MOMENTS).map(([id, label]) => (
          <button key={id} onClick={() => jump(id as Moment)}>
            {label}
          </button>
        ))}
      </fieldset>
      <fieldset disabled={!ready}>
        <legend>Reflections</legend>
        {Object.values(PORTRAITS).map((face) => (
          <button key={face.id} onClick={() => jump(face)}>
            {face.name}
          </button>
        ))}
      </fieldset>
      <footer>
        <button
          disabled={!ready}
          aria-pressed={frozen}
          onClick={() => onFreeze(!frozen)}
        >
          {frozen ? "Resume" : "Freeze"} [F]
        </button>
        <button onClick={() => setHidden(true)}>Hide [H]</button>
      </footer>
      <small>H or a two-finger tap brings this back</small>
    </aside>
  );
}
