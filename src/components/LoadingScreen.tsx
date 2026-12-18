import { useEffect, useRef, useState } from "react";
import wordmark from "../assets/wordmark.png";
import BrightnessCalibration from "./BrightnessCalibration";
import RoomSettings, { type RoomSettingsProps } from "./RoomSettings";
import "./LoadingScreen.css";

const BLOCKS = 12;
const LOGO_TIMEOUT_MS = 1500;

type LoadingScreenProps = Omit<RoomSettingsProps, "inGame" | "onBack"> & {
  calibrating: boolean;
  progress: number;
  loaded: boolean;
  started: boolean;
  onLogoReady: () => void;
  onStart: () => void;
};

function LoadingScreen({
  calibrating,
  progress,
  loaded,
  started,
  onLogoReady,
  onStart,
  ...settings
}: LoadingScreenProps) {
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

  const [options, setOptions] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (calibrating || !loaded || started) return;
    if (options)
      controls.current?.querySelector("input")?.focus({ preventScroll: true });
    else play.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (options) {
        if (event.key === "Escape") setOptions(false);
        return;
      }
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
  }, [calibrating, options, loaded, started]);
  const percent = Math.round(progress * 100);
  const filled = Math.min(BLOCKS - 1, Math.floor(progress * BLOCKS));

  return (
    <div
      className={`loading${started ? " is-ready" : ""}${loaded ? " is-loaded" : ""}`}
      inert={started}
      aria-busy={!loaded && !calibrating}
    >
      {calibrating && (
        <BrightnessCalibration
          progress={loaded ? 100 : percent}
          onConfirm={settings.onBrightness}
        />
      )}
      <div className="loading-mast" inert={calibrating}>
        <img
          ref={eyeRef}
          className="loading-eye"
          src={`${import.meta.env.BASE_URL}eye.svg`}
          width={96}
          height={66}
          decoding="sync"
          fetchPriority="high"
          alt=""
        />
        <h1 className="loading-title">
          <img src={wordmark} width={282} height={46} alt="It's For You" />
        </h1>
        <div className="loading-actions" ref={controls}>
          {!loaded ? (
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
            <RoomSettings {...settings} onBack={() => setOptions(false)} />
          ) : (
            <nav aria-label="Main menu">
              <button
                type="button"
                className="loading-start"
                ref={play}
                onClick={onStart}
              >
                PLAY
              </button>
              <button type="button" ref={more} onClick={() => setOptions(true)}>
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
