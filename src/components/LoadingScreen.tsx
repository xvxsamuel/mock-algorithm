import { useEffect, useRef, useState } from "react";
import { usePopup, usePopupSurface } from "../hooks/usePopup";
import eye from "../assets/title-eye.png";
import wordmark from "../assets/wordmark.png";
import straightWordmark from "../assets/wordmark-straight.png";
import BrightnessCalibration from "./BrightnessCalibration";
import RoomSettings, { type RoomSettingsProps } from "./RoomSettings";
import "./LoadingScreen.css";

const BLOCKS = 12;
const LOGO_TIMEOUT_MS = 1500;

type LoadingScreenProps = Omit<RoomSettingsProps, "inGame" | "onBack"> & {
  calibrating: boolean;
  progress: number;
  menuReady: boolean;
  started: boolean;
  onLogoReady: () => void;
  onStart: () => void;
};

function LoadingScreen({
  calibrating,
  progress,
  menuReady,
  started,
  onLogoReady,
  onStart,
  ...settings
}: LoadingScreenProps) {
  const [titleArt, setTitleArt] = useState(wordmark);
  const eyeRef = useRef<HTMLImageElement>(null);
  const onLogoReadyRef = useRef(onLogoReady);
  useEffect(() => {
    onLogoReadyRef.current = onLogoReady;
  });

  useEffect(() => {
    const img = eyeRef.current;
    if (img === null) {
      onLogoReadyRef.current?.();
      return;
    }

    let cancelled = false;
    let settled = false;
    const finish = () => {
      if (cancelled || settled) return;
      settled = true;
      window.clearTimeout(timer);
      onLogoReadyRef.current?.();
    };
    const decodeAndFinish = () => {
      if (typeof img.decode === "function") {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };

    const timer = window.setTimeout(finish, LOGO_TIMEOUT_MS);

    if (img.complete) {
      if (img.naturalWidth > 0) {
        decodeAndFinish();
      } else {
        finish();
      }
    } else {
      img.addEventListener("load", decodeAndFinish, { once: true });
      img.addEventListener("error", finish, { once: true });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      img.removeEventListener("load", decodeAndFinish);
      img.removeEventListener("error", finish);
    };
  }, []);

  const [popup, setPopup] = usePopup();
  const options = popup === "options";
  const play = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const controls = usePopupSurface({
    active: options,
    onDismiss: () => setPopup(null),
    returnTo: more,
  });
  useEffect(() => {
    if (!calibrating && menuReady && !started)
      play.current?.focus({ preventScroll: true });
  }, [calibrating, menuReady, started]);

  useEffect(() => {
    if (calibrating || !menuReady || started || options) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        (document.activeElement === more.current
          ? play
          : more
        ).current?.focus();
      } else if (
        (event.key === "Enter" || event.key === " ") &&
        document.activeElement !== more.current
      ) {
        event.preventDefault();
        play.current?.click();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [calibrating, options, menuReady, started]);
  const percent = Math.round(progress * 100);
  const filled = Math.min(BLOCKS - 1, Math.floor(progress * BLOCKS));

  return (
    <div
      className={`loading${started ? " is-ready" : ""}${progress === 1 ? " is-loaded" : ""}${menuReady ? " has-menu" : ""}`}
      inert={started}
      aria-busy={!menuReady && !calibrating}
    >
      {calibrating && (
        <BrightnessCalibration
          progress={menuReady ? 100 : percent}
          onConfirm={settings.onBrightness}
        />
      )}
      <div className="loading-mast" inert={calibrating}>
        <div className="loading-emblem">
          <img
            ref={eyeRef}
            className="loading-eye"
            src={eye}
            width={40}
            height={27}
            decoding="sync"
            fetchPriority="high"
            alt=""
          />
          <h1 className="loading-title">
            <img
              src={titleArt}
              onError={() => setTitleArt(straightWordmark)}
              width={112}
              height={97}
              alt="It's For You"
            />
          </h1>
        </div>
        <div className="loading-actions">
          {!menuReady ? (
            <div className="loading-progress">
              <div
                className="loading-bar"
                role="progressbar"
                aria-label="Loading scene"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <span className="loading-fill" aria-hidden="true">
                  {Array.from({ length: BLOCKS }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < filled ? "loading-block is-filled" : "loading-block"
                      }
                    />
                  ))}
                </span>
              </div>
              <p className="loading-text">{`Loading ${percent}%`}</p>
            </div>
          ) : options ? (
            <div {...controls} className="loading-options" aria-label="Options">
              <RoomSettings {...settings} onBack={() => setPopup(null)} />
            </div>
          ) : (
            <nav
              aria-label="Main menu"
              onPointerMove={(event) => {
                if (
                  event.target instanceof HTMLButtonElement &&
                  event.target !== document.activeElement
                )
                  event.target.focus({ preventScroll: true });
              }}
            >
              <button type="button" ref={play} onClick={onStart}>
                PLAY
              </button>
              <button
                type="button"
                ref={more}
                aria-haspopup="dialog"
                onClick={() => setPopup("options")}
              >
                OPTIONS
              </button>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
export default LoadingScreen;
