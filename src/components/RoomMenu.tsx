import { useEffect, useRef, useState } from "react";
import RoomSettings, { type RoomSettingsProps } from "./RoomSettings";
import eye from "../assets/title-eye.png";
import "./RoomMenu.css";

type RoomMenuProps = Omit<RoomSettingsProps, "onBack" | "inGame"> & {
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
  brightness,
  onBrightness,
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

  // Losing focus and hiding a tab can both fire. Open once and wait for
  // an explicit Resume, even if the browser restores focus on its own.
  useEffect(() => {
    if (open) return;
    const pause = () => {
      onOpen(true);
      setView("main");
    };
    const visibility = () => {
      if (document.hidden) pause();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.repeat)
        pause();
    };
    window.addEventListener("blur", pause);
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("keydown", key);
    visibility();
    return () => {
      window.removeEventListener("blur", pause);
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("keydown", key);
    };
  }, [open, onOpen]);

  function close() {
    show("closed");
    toggle.current?.focus();
  }

  return (
    <div
      className="room-menu"
      role={open ? "dialog" : undefined}
      aria-modal={open || undefined}
      aria-label={
        open ? (view === "settings" ? "Settings" : "Paused") : undefined
      }
      // Keys pressed in here are for the menu: arrows move the slider, not
      // the feed behind it.
      onKeyDown={(event) => {
        if (!open && event.key !== "Escape") return;
        event.stopPropagation();
        if (event.key !== "Escape" || event.repeat) return;
        event.preventDefault();
        if (!open) show("main");
        else if (view === "settings") show("main");
        else close();
      }}
    >
      {open && (
        <div className="room-menu-panel hud-win" ref={panel}>
          <div className="hud-stamp">
            <span>
              <img src={eye} width={32} height={22} alt="" />
              {view === "main" ? "PAUSED" : "SETTINGS"}
            </span>
          </div>
          <div className="room-menu-content">
            {view === "main" ? (
              <ul className="room-menu-list">
                <li>
                  <button type="button" onClick={close}>
                    RESUME
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => show("settings")}>
                    SETTINGS
                  </button>
                </li>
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
              </ul>
            ) : (
              <RoomSettings
                brightness={brightness}
                onBrightness={onBrightness}
                volume={volume}
                onVolume={onVolume}
                demo={demo}
                onDemo={(enabled) => {
                  show("closed");
                  onDemo(enabled);
                }}
                onBack={() => show("main")}
                inGame
              />
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        className="room-menu-toggle"
        ref={toggle}
        aria-label={open ? "Resume" : "Pause"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : show("main"))}
      >
        <span className="room-menu-bars" aria-hidden="true" />
      </button>
    </div>
  );
}

export default RoomMenu;
