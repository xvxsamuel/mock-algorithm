import { useEffect, useRef } from "react";
import { usePopup, usePopupSurface } from "../hooks/usePopup";
import RoomSettings, { type RoomSettingsProps } from "./RoomSettings";
import eye from "../assets/title-eye.png";
import "./RoomMenu.css";

type RoomMenuProps = Omit<RoomSettingsProps, "onBack" | "inGame"> & {
  /** Leave the room for the title screen; the session starts over. */
  onTitle: () => void;
};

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
}: RoomMenuProps) {
  const [view, setPopup] = usePopup();
  const toggle = useRef<HTMLButtonElement>(null);
  const open = view === "menu" || view === "settings";
  const close = () => setPopup(null);
  const panel = usePopupSurface({
    active: open && view,
    onDismiss: close,
    onEscape: () => setPopup(view === "settings" ? "menu" : null),
    returnTo: toggle,
  });

  // Losing focus and hiding a tab can both fire. Open once and wait for
  // an explicit Resume, even if the browser restores focus on its own.
  useEffect(() => {
    if (open || view === "sources") return;
    const pause = () => {
      setPopup("menu");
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
  }, [open, view, setPopup]);

  return (
    <div className="room-menu">
      {open && (
        <div
          {...panel}
          className="room-menu-panel hud-win"
          aria-label={view === "settings" ? "Settings" : "Paused"}
        >
          <div className="hud-stamp">
            <span>
              <img src={eye} width={32} height={22} alt="" />
              {view === "menu" ? "PAUSED" : "SETTINGS"}
            </span>
          </div>
          <div className="room-menu-content">
            {view === "menu" ? (
              <ul className="room-menu-list">
                <li>
                  <button type="button" onClick={close}>
                    RESUME
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setPopup("settings")}>
                    SETTINGS
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      close();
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
                  close();
                  onDemo(enabled);
                }}
                onBack={() => setPopup("menu")}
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
        onClick={() => (open ? close() : setPopup("menu"))}
      >
        <span className="room-menu-bars" aria-hidden="true" />
      </button>
    </div>
  );
}

export default RoomMenu;
