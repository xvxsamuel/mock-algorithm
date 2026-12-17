import { useEffect, useRef } from "react";
import "./LoadingScreen.css";

const BLOCKS = 12;
const LOGO_TIMEOUT_MS = 1500;

type LoadingScreenProps = {
  /** Real loading progress, from 0 to 1. */
  progress: number;
  /** True once WebGL shaders and hut meshes finished compiling. */
  loaded: boolean;
  /** True once the visitor clicked the start button (dismisses screen & unlocks audio). */
  started: boolean;
  onLogoReady?: () => void;
  onStart: () => void;
};

/**
 * Full-screen entry: shows real WebGL load progress, one line on what to
 * do, and the start button, whose click unlocks Web Audio and unmuted
 * <video> playback.
 */
function LoadingScreen({
  progress,
  loaded,
  started,
  onLogoReady,
  onStart,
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

  // Allow Enter or Space to pick up the phone once loaded
  useEffect(() => {
    if (!loaded || started) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onStart();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loaded, started, onStart]);

  const clamped = loaded ? 1 : Math.min(Math.max(progress, 0), 1);
  const percent = Math.round(clamped * 100);
  const filled = loaded
    ? BLOCKS
    : Math.min(BLOCKS - 1, Math.floor(clamped * BLOCKS + 1e-6));

  return (
    <div
      className={started ? "loading is-ready" : "loading"}
      role="status"
      aria-live="polite"
      aria-busy={!loaded}
    >
      <img
        ref={eyeRef}
        className="loading-eye"
        src={`${import.meta.env.BASE_URL}eye.svg`}
        width={96}
        height={96}
        decoding="sync"
        fetchPriority="high"
        alt=""
      />
      <p className="loading-title">{"It's For You"}</p>
      <p className="loading-frame">
        Scroll like you normally would. The room around the phone shows what the
        feed learns about you and how that is used on you.
      </p>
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
      {loaded ? (
        <button
          type="button"
          className="loading-start"
          onClick={onStart}
          autoFocus
        >
          PICK UP THE PHONE
        </button>
      ) : (
        <p className="loading-text">{`Loading ${percent}%`}</p>
      )}
    </div>
  );
}

export default LoadingScreen;
