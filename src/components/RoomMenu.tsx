import { useEffect, useId, useRef, useState } from "react";
import { DEMO } from "../algorithm/story";
import "./RoomMenu.css";

type RoomMenuProps = {
  /** From 0 to 1, as the slider shows it. */
  volume: number;
  onVolume: (volume: number) => void;
  /** Whether the shorter demo run is selected. */
  demo: boolean;
  onDemo: (demo: boolean) => void;
  /** Leave the room for the title screen; the session starts over. */
  onTitle: () => void;
  /** Told when the menu opens and closes, so the room can wait meanwhile. */
  onOpen: (open: boolean) => void;
};

type View = "closed" | "main" | "settings";

/**
 * The one button in the corner of the room, and the panel it opens: back to
 * the title, or the settings (volume, demo mode).
 */
function RoomMenu({
  volume,
  onVolume,
  demo,
  onDemo,
  onTitle,
  onOpen,
}: RoomMenuProps) {
  const [view, setView] = useState<View>("closed");
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const volumeId = useId();
  const open = view !== "closed";

  function show(next: View) {
    if ((next === "closed") !== (view === "closed")) onOpen(next !== "closed");
    setView(next);
  }

  // Each time it opens or changes page, the first thing on it has focus;
  // closed, the focus goes back to the button.
  useEffect(() => {
    if (view === "closed") return;
    panel.current?.querySelector<HTMLElement>("button, input")?.focus();
  }, [view]);

  // A press anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    function away(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (panel.current?.contains(event.target)) return;
      if (toggle.current?.contains(event.target)) return;
      setView("closed");
      onOpen(false);
    }
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, onOpen]);

  function close() {
    show("closed");
    toggle.current?.focus();
  }

  return (
    <div
      className="room-menu"
      // Keys pressed in here are for the menu: arrows move the slider, not
      // the feed behind it.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        if (view === "settings") show("main");
        else close();
      }}
    >
      {open && (
        <div
          className="room-menu-panel hud-win"
          ref={panel}
          role="dialog"
          aria-label={view === "settings" ? "Settings" : "Menu"}
        >
          <div className="room-menu-brand">
            <img
              src={`${import.meta.env.BASE_URL}eye.svg`}
              width={32}
              height={22}
              alt=""
            />
            {view === "main" ? "IT’S FOR YOU" : "SETTINGS"}
          </div>
          {view === "main" ? (
            <ul className="room-menu-list">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    show("closed");
                    onTitle();
                  }}
                >
                  RETURN TO TITLE
                </button>
              </li>
              <li>
                <button type="button" onClick={() => show("settings")}>
                  SETTINGS
                </button>
              </li>
            </ul>
          ) : (
            <div className="room-menu-settings">
              <div className="room-menu-row">
                <label htmlFor={volumeId}>VOLUME</label>
                <output htmlFor={volumeId}>{Math.round(volume * 100)}%</output>
                <input
                  id={volumeId}
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(volume * 100)}
                  onChange={(event) =>
                    onVolume(Number(event.currentTarget.value) / 100)
                  }
                  style={{ ["--fill" as string]: `${volume * 100}%` }}
                />
              </div>
              <div className="room-menu-row">
                <span id={`${volumeId}-demo`}>
                  DEMO MODE <small>{DEMO.targetMs / 60_000} MIN</small>
                </span>
                <button
                  type="button"
                  role="switch"
                  className="room-menu-switch"
                  aria-checked={demo}
                  aria-labelledby={`${volumeId}-demo`}
                  aria-describedby={`${volumeId}-demo-note`}
                  onClick={() => {
                    show("closed");
                    onDemo(!demo);
                  }}
                >
                  {demo ? "ON" : "OFF"}
                </button>
                <small className="room-menu-note" id={`${volumeId}-demo-note`}>
                  Switching starts over from the title.
                </small>
              </div>
              <button
                type="button"
                className="room-menu-back"
                onClick={() => show("main")}
              >
                BACK
              </button>
            </div>
          )}
        </div>
      )}
      <button
        type="button"
        className="room-menu-toggle"
        ref={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : show("main"))}
      >
        <span className="room-menu-bars" aria-hidden="true" />
        MENU
      </button>
    </div>
  );
}

export default RoomMenu;
